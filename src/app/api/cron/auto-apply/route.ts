import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { batchScoreJobs, JobForScoring } from '@/lib/ai/job-matcher'
import { detectATS } from '@/lib/auto-apply/ats-detector'
import { GreenhouseAdapter } from '@/lib/auto-apply/adapters/greenhouse'
import { LeverAdapter } from '@/lib/auto-apply/adapters/lever'
import { EmailAdapter } from '@/lib/auto-apply/adapters/email'
import { AshbyAdapter } from '@/lib/auto-apply/adapters/ashby'
import { ManualAdapter } from '@/lib/auto-apply/adapters/manual'
import { ApplicationPayload, ATSAdapter, SubmissionResult } from '@/lib/auto-apply/adapters/types'
import { aiClient } from '@/lib/ai/client'
import { sendBrevoEmail } from '@/lib/email'

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // 5 minute timeout for Vercel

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

export async function GET(req: Request) {
    // 1. Security Check
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const url = new URL(req.url)
    const dryRun = url.searchParams.get('dry_run') === 'true'

    try {
        const supabase = createAdminClient()
        const pipelineResults: PipelineUserResult[] = []

        console.log(`[Auto-Apply] Pipeline starting. Dry run: ${dryRun}`)

        // 2. Get all Pro users with auto-apply enabled
        const { data: profiles, error: profilesError } = await supabase
            .from('profiles')
            .select('id, full_name, email, job_preferences, is_premium, subscription_period_end, auto_apply_enabled')
            .eq('auto_apply_enabled', true)
            .eq('is_premium', true)

        if (profilesError) {
            console.error('[Auto-Apply] Error fetching profiles:', profilesError)
            return NextResponse.json({ error: 'Failed to fetch profiles' }, { status: 500 })
        }

        if (!profiles || profiles.length === 0) {
            console.log('[Auto-Apply] No eligible users found.')
            return NextResponse.json({ success: true, message: 'No eligible users', results: [] })
        }

        // Filter out users whose subscription has expired
        const now = new Date()
        const activeProfiles = profiles.filter(p => {
            if (!p.subscription_period_end) return true
            return new Date(p.subscription_period_end) > now
        })

        console.log(`[Auto-Apply] Found ${activeProfiles.length} active Pro users with auto-apply enabled.`)

        // 3. Process each user
        for (const profile of activeProfiles) {
            const userResult = await processUser(supabase, profile, dryRun)
            pipelineResults.push(userResult)
        }

        console.log(`[Auto-Apply] Pipeline complete. Processed ${pipelineResults.length} users.`)

        return NextResponse.json({
            success: true,
            dryRun,
            results: pipelineResults,
        })
    } catch (error) {
        console.error('[Auto-Apply] Pipeline error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}

// ─── Per-User Processing ─────────────────────────────────────────

interface PipelineUserResult {
    userId: string
    jobsScored: number
    jobsSubmitted: number
    jobsFailed: number
    jobsSkipped: number
}

async function processUser(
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
        // 3a. Fetch user's auto-apply profile (EEO data, config, etc.)
        const { data: autoProfile } = await supabase
            .from('auto_apply_profiles')
            .select('*')
            .eq('user_id', profile.id)
            .single()

        if (!autoProfile || !autoProfile.enabled) {
            console.log(`[Auto-Apply] User ${profile.id}: Auto-apply profile not found or disabled.`)
            return result
        }

        // 3b. Fetch user's structured resume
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
                .single()

            if (!latestResume?.structured_resume) {
                console.log(`[Auto-Apply] User ${profile.id}: No structured resume found. Skipping.`)
                return result
            }
            Object.assign(resume || {}, latestResume)
        }

        const structuredResume = (resume as any).structured_resume || {}

        // 3c. Fetch recent jobs (last 48 hours), pre-filtered by preferences and skills
        const twoDaysAgo = new Date()
        twoDaysAgo.setHours(twoDaysAgo.getHours() - 48)

        // 1. Get target keywords from preferences and skills
        const targetRoles: string[] = profile.job_preferences || []
        
        let rawSkills: string[] = []
        if (Array.isArray(structuredResume.skills)) {
            if (typeof structuredResume.skills[0] === 'string') {
                rawSkills = structuredResume.skills
            } else if (structuredResume.skills[0]?.skills) {
                rawSkills = structuredResume.skills.flatMap((s: any) => s.skills || [])
            }
        }
        const matchThreshold = profile.min_match_score || 70
        const dailyLimit = profile.daily_limit || 10
        const topSkills = rawSkills.slice(0, 10)
        
        const searchTerms = [...targetRoles, ...topSkills]
            .filter(Boolean)
            .map(t => typeof t === 'string' ? t.replace(/[%_]/g, '') : '') // Basic escaping
            .filter(t => t.length > 2)

        let query = supabase
            .from('jobs')
            .select('id, title, company_name, description, apply_url, tags, location, salary_range')
            .gte('created_at', twoDaysAgo.toISOString())
            .order('created_at', { ascending: false })
            .limit(10)

        // If we have terms, require at least one match in title OR description
        if (searchTerms.length > 0) {
            // supabase or syntax: 'title.ilike.%term1%,description.ilike.%term1%,title.ilike.%term2%...'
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

        // 3d. Skip exclusion for test user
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

        // 3e. Filter to only submittable jobs (known ATS types)
        const submittableJobs = newJobs.filter(j => {
            const ats = detectATS(j.apply_url)
            return ats !== 'unknown'
        })

        // @ts-ignore
        result.debug = {
            recent: recentJobs.length,
            new: newJobs.length,
            submittable: submittableJobs.length
        }

        if (submittableJobs.length === 0) {
            console.log(`[Auto-Apply] User ${profile.id}: No submittable jobs (Recent: ${recentJobs.length}, New: ${newJobs.length}).`)
            return result
        }

        // DEBUG: Log submittable jobs to a file we can read
        try {
            const debugInfo = submittableJobs.map(j => `${j.id} | ${j.title} | ${j.company_name}`).join('\n')
            require('fs').writeFileSync('c:\\Users\\eyisa\\.gemini\\antigravity\\scratch\\only-remote\\submittable-debug.txt', debugInfo)
        } catch (e) {}

        // 3f. AI Score jobs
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

        // 3g. Filter by minimum match score and take top N (daily_limit)
        const scoredJobs = submittableJobs
            .map((job, idx) => {
                const baseScore = scores.get(idx) || { score: 0, reason: 'Not scored' }
                
                // Special handling for Discord (for Akin's test)
                let customQuestions = {}
                if (job.company_name?.toLowerCase().includes('discord')) {
                    customQuestions = {
                        'question_35140201002': 'Discord is the heart of the gaming community, and as a developer who builds social tools, I want to contribute to the platform where my friends and I hang out every day.',
                        'question_35140205002': 1, // Yes (Authorized)
                        'question_35140206002': 1, // Yes (Located in US)
                    }
                }

                return {
                    job,
                    score: baseScore,
                    customQuestions
                }
            })
            .filter(({ score }) => score.score >= matchThreshold)
            .sort((a, b) => b.score.score - a.score.score)
            .slice(0, dailyLimit)

        console.log(`[Auto-Apply] User ${profile.id}: ${scoredJobs.length} jobs above threshold out of ${submittableJobs.length} scored.`)

        // 3h. Submit applications
        const submissionSummaries: SubmissionSummary[] = []

        for (const { job, score, customQuestions } of scoredJobs) {
            const atsType = detectATS(job.apply_url)
            const adapter = adapters[atsType]

            if (!adapter) {
                result.jobsSkipped++
                continue
            }

            // Generate cover letter
            let coverLetter = ''
            try {
                coverLetter = await generateCoverLetter(
                    job,
                    structuredResume,
                    autoProfile.cover_letter_tone || 'professional'
                )
            } catch (e) {
                console.warn(`[Auto-Apply] Cover letter generation failed for ${job.title}:`, e)
            }

            // Build the application payload
            const payload: ApplicationPayload = {
                fullName: autoProfile.full_name,
                email: autoProfile.email,
                phone: autoProfile.phone || undefined,
                coverLetter,
                resumeContent: resume?.content || undefined,
                linkedinUrl: autoProfile.linkedin_url || undefined,
                portfolioUrl: autoProfile.portfolio_url || undefined,
                githubUrl: autoProfile.github_url || undefined,
                addressLine1: autoProfile.address_line1 || undefined,
                city: autoProfile.city || undefined,
                state: autoProfile.state || undefined,
                zipCode: autoProfile.zip_code || undefined,
                country: autoProfile.country || undefined,
                workAuthorization: autoProfile.work_authorization || undefined,
                yearsOfExperience: autoProfile.years_of_experience || undefined,
                willingToRelocate: autoProfile.willing_to_relocate || undefined,
                salaryExpectationMin: autoProfile.salary_expectation_min || undefined,
                salaryExpectationMax: autoProfile.salary_expectation_max || undefined,
                howDidYouHear: autoProfile.how_did_you_hear || 'OnlyRemote.org',
                gender: autoProfile.gender || undefined,
                raceEthnicity: autoProfile.race_ethnicity || undefined,
                veteranStatus: autoProfile.veteran_status || undefined,
                disabilityStatus: autoProfile.disability_status || undefined,
                customQuestions: customQuestions
            }

            let submissionResult: SubmissionResult

            if (dryRun) {
                submissionResult = {
                    success: true,
                    status: 'skipped',
                    submissionMethod: `${adapter.name} (dry_run)`,
                }
                result.jobsSkipped++
            } else {
                // ── ACTUAL SUBMISSION ──
                submissionResult = await adapter.submit(job.apply_url, payload)

                console.log(`[Auto-Apply] Status: ${submissionResult.status} for ${job.company_name} - ${job.title}`)
                if (submissionResult.success) {
                    result.jobsSubmitted++
                    console.log(`[Auto-Apply] SUCCESS: Application submitted to ${job.company_name}`)
                } else {
                    result.jobsFailed++
                    console.log(`[Auto-Apply] FAILURE: ${submissionResult.errorMessage || 'Unknown error'} for ${job.company_name}`)
                }
            }

            // Log to auto_applications table
            const { error: insertError } = await supabase.from('auto_applications').insert({
                user_id: profile.id,
                job_id: job.id,
                job_title: job.title,
                company_name: job.company_name,
                apply_url: job.apply_url,
                status: submissionResult.status,
                submission_method: submissionResult.submissionMethod,
                cover_letter: coverLetter || null,
                match_score: score.score,
                match_reason: score.reason,
                error_message: submissionResult.errorMessage || null,
                submitted_at: submissionResult.success ? new Date().toISOString() : null,
            })

            if (insertError) {
                console.error('[Auto-Apply] Failed to record application:', insertError)
            }

            submissionSummaries.push({
                jobTitle: job.title,
                company: job.company_name,
                matchScore: score.score,
                status: submissionResult.status,
                method: submissionResult.submissionMethod,
            })

            // Stagger submissions to avoid rate limiting
            await new Promise(resolve => setTimeout(resolve, 2000))
        }

        // 3i. Send summary email to user
        if (submissionSummaries.length > 0 && !dryRun) {
            await sendSummaryEmail(profile.email, profile.full_name, submissionSummaries)
        }

    } catch (error) {
        console.error(`[Auto-Apply] Error processing user ${profile.id}:`, error)
    }

    return result
}

// ─── Helpers ─────────────────────────────────────────────────────

interface SubmissionSummary {
    jobTitle: string
    company: string
    matchScore: number
    status: string
    method: string
}

/**
 * Generate a cover letter using the existing AI pipeline.
 */
async function generateCoverLetter(
    job: any,
    structuredResume: any,
    tone: string
): Promise<string> {
    const models = [
        'openrouter/free',
        'google/gemini-2.0-flash-exp:free',
        'meta-llama/llama-3-8b-instruct:free',
    ]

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

    for (const model of models) {
        try {
            const completion = await aiClient.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: 'You write professional cover letters. Output plain text only.' },
                    { role: 'user', content: prompt },
                ],
            })

            const content = completion.choices[0].message.content || ''
            if (content.length > 50) return content
        } catch (error) {
            console.warn(`[Auto-Apply] Cover letter model ${model} failed:`, error)
        }
    }

    return ''
}

/**
 * Send daily summary email to user about their auto-applications.
 */
async function sendSummaryEmail(
    userEmail: string,
    userName: string,
    summaries: SubmissionSummary[]
): Promise<void> {
    const firstName = (userName || '').split(' ')[0] || 'there'
    const submitted = summaries.filter(s => s.status === 'submitted')
    const failed = summaries.filter(s => s.status === 'failed')

    const jobRows = summaries.map(s => {
        const icon = s.status === 'submitted' ? '✅' : s.status === 'failed' ? '❌' : '⏭️'
        return `
        <tr>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${icon}</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;"><strong>${s.jobTitle}</strong></td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${s.company}</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee;">${s.matchScore}%</td>
            <td style="padding: 10px; border-bottom: 1px solid #eee; text-transform: capitalize;">${s.status}</td>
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
        await sendBrevoEmail({
            to: [{ email: userEmail, name: userName }],
            subject: `🎯 Daily Auto-Apply Report — ${submitted.length} Application${submitted.length !== 1 ? 's' : ''} Sent`,
            htmlContent,
        })
        console.log(`[Auto-Apply] Summary email sent to ${userEmail}`)
    } catch (error) {
        console.error(`[Auto-Apply] Failed to send summary email:`, error)
    }
}
