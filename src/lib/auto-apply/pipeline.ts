import { createAdminClient } from '@/lib/supabase/admin'
import { batchScoreJobs, JobForScoring } from '@/lib/ai/job-matcher'
import { solveCustomQuestions } from '@/lib/auto-apply/question-solver'
import { detectATS, isAutoSubmittable } from '@/lib/auto-apply/ats-detector'
import { GreenhouseAdapter } from '@/lib/auto-apply/adapters/greenhouse'
import { LeverAdapter } from '@/lib/auto-apply/adapters/lever'
import { EmailAdapter } from '@/lib/auto-apply/adapters/email'
import { AshbyAdapter } from '@/lib/auto-apply/adapters/ashby'
import { ManualAdapter } from '@/lib/auto-apply/adapters/manual'
import { ApplicationPayload, ATSAdapter, SubmissionResult } from '@/lib/auto-apply/adapters/types'
import { aiClient } from '@/lib/ai/client'
import OpenAI from 'openai'
import { sendBrevoEmail } from '@/lib/email'
import { getActiveModels } from '@/lib/ai/models-resolver'

// ─── Adapter Registry ────────────────────────────────────────────
const adapters: Record<string, ATSAdapter> = {
    greenhouse: new GreenhouseAdapter(),
    lever: new LeverAdapter(),
    email: new EmailAdapter(),
    ashby: new AshbyAdapter(),
    
    // Manual-only platforms
    workday: new ManualAdapter('Workday'),
    smartrecruiters: new ManualAdapter('SmartRecruiters'),
    workable: new ManualAdapter('Workable'),
    jazzhr: new ManualAdapter('JazzHR'),
    teamtailor: new ManualAdapter('Teamtailor'),
    breezy: new ManualAdapter('Breezy'),
    bamboohr: new ManualAdapter('BambooHR'),
    comeet: new ManualAdapter('Comeet'),
    freshteam: new ManualAdapter('FreshTeam'),
    join: new ManualAdapter('Join'),
    jobright: new ManualAdapter('JobRight'),
}

export interface PipelineUserResult {
    userId: string
    jobsScored: number
    jobsSubmitted: number
    jobsFailed: number
    jobsSkipped: number
    debug?: any
}

export interface SubmissionSummary {
    jobTitle: string
    company: string
    matchScore: number
    status: string
    method: string
    directLink?: string
}

/**
 * Core function to process auto-apply for a single user.
 */
export async function processUser(
    supabase: ReturnType<typeof createAdminClient>,
    profile: any,
    dryRun: boolean
): Promise<PipelineUserResult> {
    const result: PipelineUserResult = {
        userId: profile.id,
        jobsScored: 0,
        jobsSubmitted: 0,
        jobsFailed: 0,
        jobsSkipped: 0,
    }

    try {
        // 1. Fetch user's auto-apply profile (EEO data, config, etc.)
        const { data: autoProfile } = await supabase
            .from('auto_apply_profiles')
            .select('*')
            .eq('user_id', profile.id)
            .single()

        if (!autoProfile || !autoProfile.enabled) {
            console.log(`[Auto-Apply] User ${profile.id}: Auto-apply profile not found or disabled.`)
            return result
        }

        // 2. Fetch user's structured resume
        const { data: resume } = await supabase
            .from('resumes')
            .select('structured_resume, content')
            .eq('user_id', profile.id)
            .eq('id', autoProfile.active_resume_id || '')
            .single()

        if (!resume?.structured_resume) {
            // Try latest resume if active_resume_id is not set
            const { data: latestResume } = await supabase
                .from('resumes')
                .select('structured_resume, content')
                .eq('user_id', profile.id)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle()

            if (!latestResume?.structured_resume) {
                console.log(`[Auto-Apply] User ${profile.id}: No structured resume found. Skipping.`)
                return result
            }
            Object.assign(resume || {}, latestResume)
        }

        const structuredResume = (resume as any).structured_resume || {}

        // 3. Fetch recent jobs (last 48 hours), pre-filtered by preferences and skills
        const twoDaysAgo = new Date()
        twoDaysAgo.setHours(twoDaysAgo.getHours() - 48)

        // Target keywords from preferences
        const targetRoles: string[] = profile.job_preferences || []
        
        let rawSkills: string[] = []
        if (Array.isArray(structuredResume.skills)) {
            if (typeof structuredResume.skills[0] === 'string') {
                rawSkills = structuredResume.skills
            } else if (structuredResume.skills[0]?.skills) {
                rawSkills = structuredResume.skills.flatMap((s: any) => s.skills || [])
            }
        }
        const matchThreshold = autoProfile.min_match_score ?? profile.min_match_score ?? 70
        const dailyLimit = autoProfile.daily_limit ?? profile.daily_limit ?? 10
        const topSkills = rawSkills.slice(0, 10)
        
        const searchTerms = [...targetRoles, ...topSkills]
            .filter(Boolean)
            .map(t => typeof t === 'string' ? t.replace(/[%_]/g, '') : '') // Basic escaping
            .filter(t => t.length > 2)
            .slice(0, 15) // Prevent massive URI length errors in PostgREST

        let query = supabase
            .from('jobs')
            .select('id, title, company_name, description, apply_url, tags, location, salary_range')
            .gte('created_at', twoDaysAgo.toISOString())
            .order('created_at', { ascending: false })
            .limit(50) // Score up to 50 jobs to find the best 10

        // If we have terms, require at least one match in title OR description
        if (searchTerms.length > 0) {
            const orConditions = searchTerms.flatMap(term => [
                `title.ilike.%${term}%`,
                `description.ilike.%${term}%`
            ]).join(',')
            query = query.or(orConditions)
        }

        const { data: recentJobs, error: jobsError } = await query

        if (jobsError || !recentJobs || recentJobs.length === 0) {
            console.log(`[Auto-Apply] User ${profile.id}: No recent jobs found.`)
            return result
        }

        // 4. Filter out already applied jobs
        const { data: existingApps } = await supabase
            .from('auto_applications')
            .select('job_id')
            .eq('user_id', profile.id)

        const appliedJobIds = new Set((existingApps || []).map(a => a.job_id))
        const newJobs = recentJobs.filter(j => !appliedJobIds.has(j.id))

        if (newJobs.length === 0) {
            console.log(`[Auto-Apply] User ${profile.id}: All recent jobs already applied to.`)
            return result
        }

        // 5. Filter to ONLY auto-submittable jobs (Greenhouse, Lever, Ashby, Email)
        const submittableJobs = newJobs.filter(j => {
            const ats = detectATS(j.apply_url)
            return isAutoSubmittable(ats)
        })

        result.debug = {
            recent: recentJobs.length,
            new: newJobs.length,
            submittable: submittableJobs.length
        }

        if (submittableJobs.length === 0) {
            console.log(`[Auto-Apply] User ${profile.id}: No submittable jobs (Recent: ${recentJobs.length}, New: ${newJobs.length}).`)
            return result
        }

        // 6. AI Score jobs
        const jobsForScoring: JobForScoring[] = submittableJobs.map(j => ({
            title: j.title,
            company: j.company_name,
            description: j.description || '',
            tags: j.tags || [],
            location: j.location,
            salary: j.salary_range,
        }))

        const scores = await batchScoreJobs(
            jobsForScoring,
            structuredResume,
            profile.job_preferences || []
        )
        result.jobsScored = scores.size

        // 7. Filter by minimum match score and take top N (daily_limit)
        const scoredJobs = submittableJobs
            .map((job, idx) => {
                const baseScore = scores.get(idx) || { score: 0, reason: 'Not scored' }
                
                return {
                    job,
                    score: baseScore,
                    customQuestions: {} as Record<string, any>
                }
            })
            .filter(({ score }) => score.score >= matchThreshold)
            .sort((a, b) => b.score.score - a.score.score)
            .slice(0, dailyLimit)

        console.log(`[Auto-Apply] User ${profile.id}: ${scoredJobs.length} jobs above threshold out of ${submittableJobs.length} scored.`)

        // 8. Queue applications for UI automation
        for (let { job, score } of scoredJobs) {
            const atsType = detectATS(job.apply_url)
            const adapter = adapters[atsType]

            if (!adapter) {
                result.jobsSkipped++
                continue
            }

            // Log to auto_applications table as pending
            const { error: insertError } = await supabase.from('auto_applications').insert({
                user_id: profile.id,
                job_id: job.id,
                job_title: job.title,
                company_name: job.company_name,
                apply_url: job.apply_url,
                status: 'pending',
                submission_method: `Playwright (${adapter.name})`,
                match_score: score.score,
                match_reason: score.reason,
            })

            if (insertError) {
                console.error('[Auto-Apply] Failed to queue application:', insertError)
                result.jobsFailed++
            } else {
                result.jobsSubmitted++ // We count queued as submitted for the initial pipeline run
                console.log(`[Auto-Apply] QUEUED for automation: ${job.company_name} - ${job.title}`)
            }
        }

        // Note: Summary emails are now sent by the Playwright Executor script 
        // after the actual UI submissions are completed.

    } catch (error) {
        console.error(`[Auto-Apply] Error processing user ${profile.id}:`, error)
    }

    return result
}

/**
 * Generate a cover letter using the AI pipeline.
 */
export async function generateCoverLetter(
    job: any,
    structuredResume: any,
    tone: string
): Promise<string> {
    const models = await getActiveModels()

    const skills = structuredResume.skills?.join(', ') || ''
    const experience = structuredResume.professional_experience
        ?.map((e: any) => `${e.title} at ${e.company}`)
        .join('; ') || ''

    const prompt = `Write a concise, ${tone} cover letter for this job application.

Job: "${job.title}" at "${job.company_name}"
Description: "${(job.description || '').slice(0, 1500)}"

Candidate Skills: ${skills}
Candidate Experience: ${experience}

Rules:
- 3-4 paragraphs max
- No placeholder brackets like [Company Name]
- Use actual job and candidate details
- Do not include header/footer (just the letter body)
- Output plain text, no markdown`

    const shuffledModels = [...models].sort(() => Math.random() - 0.5);

    let attempts = 0;
    const maxOpenRouterAttempts = 2;

    for (const model of shuffledModels) {
        if (attempts >= maxOpenRouterAttempts) {
            console.log(`[Auto-Apply] Reached max OpenRouter attempts (${maxOpenRouterAttempts}). Switching to Groq fallback early.`);
            break;
        }
        attempts++;
        try {
            const completion = await aiClient.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: 'You write professional cover letters. Output plain text only.' },
                    { role: 'user', content: prompt },
                ],
            }, { timeout: 8000 })

            const content = completion.choices[0].message.content || ''
            if (content.length > 50) return content
        } catch (error) {
            console.warn(`[Auto-Apply] Cover letter model ${model} failed:`, error)
        }
    }

    // Try Groq failover for cover letter
    try {
        const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG;
        if (!groqKey) throw new Error("No Groq API Key.");

        const groqClient = new OpenAI({
            baseURL: 'https://api.groq.com/openai/v1',
            apiKey: groqKey,
            maxRetries: 0,
        });

        const groqModels = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
        for (const model of groqModels) {
            try {
                console.log(`[Groq Fallback] Generating cover letter with ${model}`);
                const completion = await groqClient.chat.completions.create({
                    model: model,
                    messages: [
                        { role: 'system', content: 'You write professional cover letters. Output plain text only.' },
                        { role: 'user', content: prompt },
                    ],
                });
                const content = completion.choices[0].message.content || '';
                if (content.length > 50) return content;
            } catch (e) {
                console.warn(`Groq fallback cover letter failed with ${model}:`, e);
            }
        }
    } catch (e) {}

    return ''
}

/**
 * Send daily summary email to user about their auto-applications.
 */
export async function sendSummaryEmail(
    userEmail: string,
    userName: string,
    summaries: SubmissionSummary[]
): Promise<void> {
    const firstName = (userName || '').split(' ')[0] || 'there'
    const submitted = summaries.filter(s => s.status === 'submitted')
    const failed = summaries.filter(s => s.status === 'failed')

    const jobRows = summaries.map(s => {
        const icon = s.status === 'submitted' ? '✅' : s.status === 'failed' ? '❌' : '⏭️'
        const titleLink = s.status === 'manual_required' && s.directLink 
            ? `<a href="${s.directLink}" target="_blank" style="color: #6366f1; text-decoration: underline;">${s.jobTitle} (Apply Here)</a>`
            : `<strong>${s.jobTitle}</strong>`
        
        return `
        <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${icon}</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${titleLink}</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${s.company}</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${s.matchScore}%</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee; text-transform: capitalize;">${s.status.replace('_', ' ')}</td>
        </tr>`
    }).join('')

    const htmlContent = `
<!DOCTYPE html>
<html>
<body style="font-family: 'Segoe UI', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto;">
    <div style="background: linear-gradient(135deg, #6366f1, #8b5cf6); padding: 24px; border-radius: 12px 12px 0 0;">
        <h1 style="color: white; margin: 0; font-size: 22px;">🎯 Daily Auto-Apply Report</h1>
        <p style="color: rgba(255,255,255,0.8); margin: 8px 0 0 0;">Hi ${firstName}, here's what your auto-apply bot did today.</p>
    </div>
    
    <div style="padding: 24px; background: #fafafa; border: 1px solid #eee; border-top: none;">
        <div style="display: flex; gap: 16px; margin-bottom: 20px;">
            <div style="padding: 12px 16px; background: #ecfdf5; border-radius: 8px; flex: 1;">
                <div style="font-size: 24px; font-weight: bold; color: #059669;">${submitted.length}</div>
                <div style="font-size: 12px; color: #6b7280;">Applied</div>
            </div>
            <div style="padding: 12px 16px; background: ${failed.length > 0 ? '#fef2f2' : '#f0fdf4'}; border-radius: 8px; flex: 1;">
                <div style="font-size: 24px; font-weight: bold; color: ${failed.length > 0 ? '#dc2626' : '#059669'};">${failed.length}</div>
                <div style="font-size: 12px; color: #6b7280;">Failed</div>
            </div>
        </div>

        <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <thead>
                <tr style="background: #f3f4f6;">
                    <th style="padding: 10px; text-align: left;"></th>
                    <th style="padding: 10px; text-align: left;">Job</th>
                    <th style="padding: 10px; text-align: left;">Company</th>
                    <th style="padding: 10px; text-align: left;">Match</th>
                    <th style="padding: 10px; text-align: left;">Status</th>
                </tr>
            </thead>
            <tbody>
                ${jobRows}
            </tbody>
        </table>
        
        <div style="margin-top: 20px; text-align: center;">
            <a href="https://onlyremote.org/dashboard/auto-apply/history" 
               style="display: inline-block; padding: 10px 24px; background: #6366f1; color: white; text-decoration: none; border-radius: 8px; font-weight: 500;">
                View Full Report →
            </a>
        </div>
    </div>
    
    <div style="text-align: center; padding: 16px; color: #9ca3af; font-size: 12px;">
        <p>Sent by <a href="https://onlyremote.org" style="color: #6366f1;">OnlyRemote.org</a> Auto-Apply</p>
        <p>You can disable auto-apply in your <a href="https://onlyremote.org/dashboard/auto-apply" style="color: #6366f1;">dashboard settings</a>.</p>
    </div>
</body>
</html>`

    try {
        const emailResult = await sendBrevoEmail({
            to: [{ email: userEmail, name: userName }],
            subject: `🎯 Daily Auto-Apply Report — ${submitted.length} Application${submitted.length !== 1 ? 's' : ''} Sent`,
            htmlContent,
        })
        
        if (emailResult.success) {
            console.log(`[Auto-Apply] Summary email sent to ${userEmail}`)
        } else {
            console.warn(`[Auto-Apply] Summary email failed:`, emailResult.error)
        }
    } catch (error) {
        console.error(`[Auto-Apply] Failed to send summary email:`, error)
    }
}
