import { aiClient } from './client'
import { getActiveModels } from './models-resolver'

export interface JobMatchResult {
    score: number       // 0-100
    reason: string      // Brief explanation of why this score
}

export interface JobForScoring {
    title: string
    company: string
    description: string
    tags?: string[]
    location?: string
    salary?: string | null
}

interface StructuredResume {
    professional_experience?: Array<{ title?: string; company?: string; description?: string }>
    education?: Array<{ degree?: string; institution?: string; field?: string }>
    skills?: string[]
    projects?: Array<{ name?: string; description?: string }>
    certifications?: string[]
}

/**
 * Score how well a single job matches a user's resume and preferences.
 * Returns a score (0-100) and a brief reason.
 */
export async function scoreJobMatch(
    job: JobForScoring,
    structuredResume: StructuredResume,
    userPreferences: string[]
): Promise<JobMatchResult> {
    try {
        const skills = structuredResume.skills?.join(', ') || 'Not specified'
        const experience = structuredResume.professional_experience
            ?.map(e => `${e.title || 'Role'} at ${e.company || 'Company'}`)
            .join('; ') || 'Not specified'
        const education = structuredResume.education
            ?.map(e => `${e.degree || 'Degree'} in ${e.field || 'Field'} from ${e.institution || 'Institution'}`)
            .join('; ') || 'Not specified'
        const preferredRoles = userPreferences.length > 0 ? userPreferences.join(', ') : 'Any remote role'

        const prompt = `You are a job matching expert. Score how well this candidate matches this job.

CANDIDATE PROFILE:
- Skills: ${skills}
- Experience: ${experience}
- Education: ${education}
- Preferred Roles: ${preferredRoles}

JOB LISTING:
- Title: ${job.title}
- Company: ${job.company}
- Tags: ${job.tags?.join(', ') || 'None'}
- Description: ${(job.description || '').slice(0, 2000)}

Score 0-100 based on:
- Skill overlap (40% weight)
- Experience relevance (30% weight)
- Role/title alignment with preferences (20% weight)
- Education fit (10% weight)

Output JSON ONLY:
{ "score": <number 0-100>, "reason": "<1-2 sentence explanation>" }`

        return await callAIForMatch(prompt)
    } catch (error) {
        console.error('[Job Matcher] Error scoring job:', error)
        return { score: 0, reason: 'Scoring failed due to an error.' }
    }
}

/**
 * Batch-score multiple jobs in a single AI call for efficiency.
 * Up to 10 jobs per batch.
 */
export async function batchScoreJobs(
    jobs: JobForScoring[],
    structuredResume: StructuredResume,
    userPreferences: string[]
): Promise<Map<number, JobMatchResult>> {
    const results = new Map<number, JobMatchResult>()

    // Process in chunks of 5 to avoid prompt size limits
    const chunkSize = 5
    for (let i = 0; i < jobs.length; i += chunkSize) {
        const chunk = jobs.slice(i, i + chunkSize)

        try {
            const skills = structuredResume.skills?.join(', ') || 'Not specified'
            const experience = structuredResume.professional_experience
                ?.map(e => `${e.title || 'Role'} at ${e.company || 'Company'}`)
                .join('; ') || 'Not specified'
            const preferredRoles = userPreferences.length > 0 ? userPreferences.join(', ') : 'Any remote role'

            const jobDescriptions = chunk.map((job, idx) =>
                `[JOB ${i + idx}] Title: "${job.title}" | Company: "${job.company}" | Tags: ${job.tags?.join(', ') || 'None'} | Description: "${(job.description || '').slice(0, 500)}"`
            ).join('\n')

            const prompt = `You are a job matching expert. Score how well this candidate matches each job.

CANDIDATE:
- Skills: ${skills}
- Experience: ${experience}
- Preferred Roles: ${preferredRoles}

JOBS:
${jobDescriptions}

For each job, score 0-100 based on skill overlap, experience relevance, and role alignment.

Output JSON ONLY as an array:
[
  { "index": <job index>, "score": <0-100>, "reason": "<1 sentence>" },
  ...
]`

            await delay(1000)
            const response = await callAIForBatchMatch(prompt)

            for (const item of response) {
                results.set(item.index, { score: item.score, reason: item.reason })
            }
        } catch (error) {
            console.error(`[Job Matcher] Batch error for chunk starting at ${i}:`, error)
            // Set failed jobs to score 0
            for (let j = 0; j < chunk.length; j++) {
                if (!results.has(i + j)) {
                    results.set(i + j, { score: 0, reason: 'Batch scoring failed.' })
                }
            }
        }
    }

    return results
}

// ─── Internal AI Call Helpers ────────────────────────────────────

import OpenAI from 'openai'

async function tryGroqDirect(prompt: string, isBatch: boolean): Promise<any> {
    const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG;
    if (!groqKey) throw new Error("No Groq API Key available for failover.");

    const groqClient = new OpenAI({
        baseURL: 'https://api.groq.com/openai/v1',
        apiKey: groqKey,
    });

    const models = ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];

    for (const model of models) {
        try {
            console.log(`[Groq Fallback] Attempting ${isBatch ? 'batch ' : ''}match with ${model}`);
            const completion = await groqClient.chat.completions.create({
                model: model,
                messages: [
                    { role: 'system', content: 'You are a job matching AI. Always respond with valid JSON only.' },
                    { role: 'user', content: prompt },
                ],
                response_format: { type: 'json_object' },
            });

            const content = completion.choices[0].message.content;
            if (!content) continue;

            return JSON.parse(content);
        } catch (error) {
            console.warn(`Groq fallback model ${model} failed:`, error);
        }
    }
    throw new Error("All Groq fallbacks failed.");
}

async function delay(ms: number) {
    return new Promise(resolve => setTimeout(resolve, ms))
}

async function callAIForMatch(prompt: string): Promise<JobMatchResult> {
    let lastError = null
    let attempts = 0
    const maxOpenRouterAttempts = 2
    const models = await getActiveModels()

    for (const model of models) {
        if (attempts >= maxOpenRouterAttempts) {
            console.log(`[Job Matcher] Reached max OpenRouter attempts (${maxOpenRouterAttempts}). Switching to Groq fallback early to save UX.`)
            break
        }
        attempts++
        try {
            const completion = await aiClient.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: 'You are a job matching AI. Always respond with valid JSON only.' },
                    { role: 'user', content: prompt },
                ],
                response_format: { type: 'json_object' },
            }, { timeout: 8000 })

            const content = completion.choices[0].message.content || ''
            if (!content) continue

            const parsed = JSON.parse(content)
            return {
                score: Math.min(100, Math.max(0, parsed.score || 0)),
                reason: parsed.reason || 'No reason provided.',
            }
            } catch (error) {
                console.warn(`[Job Matcher] Model ${model} failed:`, error)
                lastError = error
            }
        }

    // Try Groq failover
    try {
        const parsed = await tryGroqDirect(prompt, false);
        return {
            score: Math.min(100, Math.max(0, parsed.score || 0)),
            reason: parsed.reason || 'No reason provided.',
        }
    } catch (groqError) {
        throw lastError || new Error('All models failed for job matching')
    }
}

async function callAIForBatchMatch(prompt: string): Promise<Array<{ index: number; score: number; reason: string }>> {
    let lastError = null
    let attempts = 0
    const maxOpenRouterAttempts = 2
    const models = await getActiveModels()

    for (const model of models) {
        if (attempts >= maxOpenRouterAttempts) {
            console.log(`[Job Matcher] Reached max OpenRouter batch attempts (${maxOpenRouterAttempts}). Switching to Groq fallback early to save UX.`)
            break
        }
        attempts++
        try {
            const completion = await aiClient.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: 'You are a job matching AI. Always respond with valid JSON only.' },
                    { role: 'user', content: prompt },
                ],
                response_format: { type: 'json_object' },
            }, { timeout: 8000 })

            const content = completion.choices[0].message.content || ''
            if (!content) continue

            // DEBUG: Log AI response to a file
            try {
                require('fs').appendFileSync('./ai-debug.txt', `\n--- BATCH ---\n${content}\n`)
            } catch (e) {}

            const parsed = JSON.parse(content)
            // Handle both { results: [...] } and direct [...] formats
            let items = Array.isArray(parsed) ? parsed : (parsed.results || parsed.jobs || parsed.matches || [])
            if (items.length === 0 && parsed.index !== undefined) {
                items = [parsed]
            }

            if (items.length === 0) {
                throw new Error('AI returned valid JSON but no job scores could be parsed.')
            }

            return items.map((item: any) => ({
                index: item.index ?? 0,
                score: Math.min(100, Math.max(0, item.score || 0)),
                reason: item.reason || 'No reason provided.',
            }))
            } catch (error) {
                console.warn(`[Job Matcher] Batch model ${model} failed:`, error)
                lastError = error
            }
        }

    // Try Groq failover
    try {
        const parsed = await tryGroqDirect(prompt, true);
        let items = Array.isArray(parsed) ? parsed : (parsed.results || parsed.jobs || parsed.matches || [])
        if (items.length === 0 && parsed.index !== undefined) {
            items = [parsed]
        }

        if (items.length === 0) throw new Error('Groq returned no results.');

        return items.map((item: any) => ({
            index: item.index ?? 0,
            score: Math.min(100, Math.max(0, item.score || 0)),
            reason: item.reason || 'No reason provided.',
        }))
    } catch (groqError) {
        throw lastError || new Error('All models failed for batch job matching')
    }
}
