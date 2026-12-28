import { NextResponse } from 'next/server'
import OpenAI from 'openai'
import * as Sentry from '@sentry/nextjs'
import { getActiveModels, getActiveGroqModels, LOCAL_OLLAMA_BASE_URL, FALLBACK_OLLAMA_MODELS } from '@/lib/ai/models-resolver'
import { classifyAIError, prewarmOllama, recordModelOutcomes, type RecordOutcomeInput } from '@/lib/ai/model-stats'

export const maxDuration = 60

export async function POST(req: Request) {
    const startedAt = Date.now()
    const TOTAL_BUDGET_MS = 42_000 // Hard deadline well under Vercel's 60s maxDuration so we always return JSON
    const deadline = startedAt + TOTAL_BUDGET_MS
    const remainingMs = () => Math.max(0, deadline - Date.now())
    const trace: Array<{ provider: string; model: string; status: 'pending' | 'ok' | 'fail'; ms: number; error?: string }> = []
    let hardTimer: ReturnType<typeof setTimeout> | undefined

    try {
        const hardTimeoutPromise = new Promise<NextResponse>((resolve) => {
            hardTimer = setTimeout(() => {
                resolve(NextResponse.json(
                    {
                        success: false,
                        error: 'Generation timed out. Please try again in a moment.',
                        hard_timeout: true,
                        duration_ms: Date.now() - startedAt,
                        trace,
                    },
                    { status: 504 }
                ))
            }, TOTAL_BUDGET_MS)
        })

        const work = (async (): Promise<NextResponse> => {
            const { jobTitle, companyName, jobDescription, userName } = await req.json()
            trace.push({ provider: 'step', model: 'parse-body', status: 'ok', ms: Date.now() - startedAt })

        // Check authentication and limits first
        const { createClient } = await import('@/lib/supabase/server')
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        trace.push({ provider: 'supabase', model: 'auth.getUser', status: 'ok', ms: Date.now() - startedAt })

        if (!user) {
            return NextResponse.json(
                { success: false, error: 'Unauthorized' },
                { status: 401 }
            )
        }

        let userResumeContext = ''
        if (user) {
            const { checkUsageLimit } = await import('@/lib/limits')
            
            // Parallel Fetch: Get limits AND latest resume simultaneously
            const [limitResult, resumeResult] = await Promise.all([
                checkUsageLimit(user.id, 'cover_letter'),
                supabase
                    .from('resumes')
                    .select('structured_resume')
                    .eq('user_id', user.id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single()
            ])

            if (!limitResult.allowed) {
                return NextResponse.json(
                    { success: false, error: `Limit reached: Upgrade to Pro for unlimited cover letters.` },
                    { status: 403 }
                )
            }

            if (resumeResult.data?.structured_resume) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const r = resumeResult.data.structured_resume as any
                userResumeContext = `
                    CANDIDATE BACKGROND:
                    Work Experience: ${JSON.stringify(r.professional_experience)}
                    Education: ${JSON.stringify(r.education)}
                    Skills: ${JSON.stringify(r.skills)}
                    Projects: ${JSON.stringify(r.projects)}
                    `
            }
        }

        if (!jobTitle || !companyName) {
            return NextResponse.json(
                { success: false, error: 'Missing required fields' },
                { status: 400 }
            )
        }

        const apiKey = process.env.COVER_LETTER_API_KEY || process.env.OPENROUTER_API_KEY

        const prompt = `
        Write a professional and persuasive cover letter for the following job application:
        
        CANDIDATE NAME: ${userName || '[Your Name]'}
        ${userResumeContext ? userResumeContext : ''}
        
        JOB DETAILS:
        Job Title: ${jobTitle}
        Company: ${companyName}
        Job Description Snippet: "${jobDescription || ''}"
        
        The cover letter should:
        1. Be addressed to the Hiring Manager.
        2. Express enthusiasm for the role and company.
        3. Highlight relevant skills based on the job title and description.
           ${userResumeContext ? '- CRITICAL: You MUST explicitly mention 2-3 specific experiences or skills from the CANDIDATE BACKGROUND that match the JOB DETAILS. Connect the dots for the hiring manager.' : ''}
        4. Be concise (under 400 words).
        5. Use a professional tone.
        6. Include placeholders like [Your Phone Number] or [Your Email] only if necessary, but try to keep it ready to send.
        
        Output ONLY the body of the letter. Do not include "Subject:" line or markdown formatting like **bold**.
        `

        let content = ''
        let usedProvider = ''
        let usedModel = ''
        let lastError: unknown = null
        const outcomes: RecordOutcomeInput[] = []

        // 1. PRIMARY: Groq (sub-second generation for snappy user UX, ranked by score)
        try {
            const groqRes = await tryGroqDirectCoverLetter(prompt, remainingMs, trace, outcomes)
            content = groqRes.content
            usedProvider = 'groq'
            usedModel = groqRes.model
        } catch (groqError) {
            console.warn('[Cover Letter] Groq failed, pre-warming Ollama and falling back to OpenRouter:', groqError)
            lastError = groqError
            // Smart pre-warm: load gemma4:12b in RAM in the background while OpenRouter runs
            prewarmOllama(LOCAL_OLLAMA_BASE_URL, process.env.OLLAMA_API, FALLBACK_OLLAMA_MODELS[0])
        }

        // 2. SECONDARY: OpenRouter (ranked by score, NO hardcoded #1, fast 3.5s per-attempt timeout)
        if (!content && apiKey && remainingMs() >= 2000) {
            const openai = new OpenAI({
                baseURL: 'https://openrouter.ai/api/v1',
                apiKey: apiKey,
                maxRetries: 0,
                defaultHeaders: {
                    'HTTP-Referer': 'https://onlyremote.jobs',
                    'X-Title': 'Only Remote',
                },
            })

            const prioritizedModels = await getActiveModels()

            let attempts = 0
            const maxOpenRouterAttempts = 2

            for (const model of prioritizedModels) {
                if (attempts >= maxOpenRouterAttempts || remainingMs() < 2000) {
                    console.log(`[Cover Letter] Stopping OpenRouter attempts (${attempts}, remaining=${remainingMs()}ms).`)
                    break
                }
                attempts++
                const t0 = Date.now()
                const entry: { provider: string; model: string; status: 'pending' | 'ok' | 'fail'; ms: number; error?: string } = { provider: 'openrouter', model, status: 'pending', ms: 0 }
                trace.push(entry)
                try {
                    const timeoutMs = Math.min(3500, remainingMs())
                    console.log(`Attempting OpenRouter fallback with model: ${model}`)
                    const completion = await openai.chat.completions.create({
                        model: model,
                        messages: [
                            { role: 'system', content: 'You are an expert career coach and professional copywriter.' },
                            { role: 'user', content: prompt },
                        ],
                    }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) })

                    content = completion.choices[0]?.message?.content || ''
                    entry.ms = Date.now() - t0
                    if (content) {
                        usedProvider = 'openrouter'
                        usedModel = model
                        entry.status = 'ok'
                        outcomes.push({ provider: 'openrouter', model, ok: true, latencyMs: entry.ms })
                        break
                    }
                    entry.status = 'fail'
                    entry.error = 'Empty content'
                    outcomes.push({ provider: 'openrouter', model, ok: false, latencyMs: entry.ms, errorKind: 'refusal', errorMessage: 'Empty content' })
                } catch (error) {
                    const errMsg = error instanceof Error ? error.message : String(error)
                    entry.status = 'fail'
                    entry.ms = Date.now() - t0
                    entry.error = errMsg.slice(0, 140)
                    outcomes.push({ provider: 'openrouter', model, ok: false, latencyMs: entry.ms, errorKind: classifyAIError(error), errorMessage: errMsg })
                    console.warn(`Failed with OpenRouter model ${model}:`, error)

                    const isInvalidModel = errMsg.includes('400') || errMsg.includes('not a valid model')
                    if (isInvalidModel) {
                        Sentry.captureException(error, {
                            extra: { model, context: 'Cover Letter Generation' }
                        })
                    }

                    lastError = error
                }
            }
        } else if (!content && !apiKey) {
            console.warn('[Cover Letter] No OpenRouter API key set; skipping to Local Ollama fallback.')
        }

        // 3. TERTIARY: Private Local Ollama API (already pre-warmed if Groq failed!)
        if (!content && remainingMs() >= 3000) {
            console.log('Groq and OpenRouter failed. Switching to 3rd Failover Engine (Local Ollama)...')
            try {
                const ollamaRes = await tryOllamaDirectCoverLetter(prompt, remainingMs, trace, outcomes)
                content = ollamaRes.content
                usedProvider = 'ollama'
                usedModel = ollamaRes.model
            } catch (ollamaError) {
                console.error('Local Ollama Failover also failed:', ollamaError)
                void recordModelOutcomes(outcomes)
                Sentry.captureException(ollamaError, { extra: { context: 'Cover Letter Ollama Failover', trace } })
                return NextResponse.json(
                    {
                        success: false,
                        error: 'All AI providers failed or timed out. Please try again in a moment.',
                        duration_ms: Date.now() - startedAt,
                        trace,
                    },
                    { status: 502 }
                )
            }
        }

        // Persist performance metrics fire-and-forget (adds 0ms to user response)
        void recordModelOutcomes(outcomes)

        if (!content) {
            return NextResponse.json(
                {
                    success: false,
                    error: 'All AI providers failed or timed out. Please try again.',
                    duration_ms: Date.now() - startedAt,
                    trace,
                },
                { status: 502 }
            )
        }

        // Increment usage if successful
        if (content && user) {
            const { incrementUsage } = await import('@/lib/limits')
            await incrementUsage(user.id, 'cover_letter')
        }

        return NextResponse.json({
            success: true,
            coverLetter: content,
            provider: usedProvider,
            model: usedModel,
            duration_ms: Date.now() - startedAt,
            trace,
        })
        })()

        return await Promise.race([work, hardTimeoutPromise])
    } catch (error) {
        console.error('Cover letter generation error:', error)
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to generate cover letter',
                details: String(error),
                duration_ms: Date.now() - startedAt,
                trace,
            },
            { status: 500 }
        )
    } finally {
        if (hardTimer) clearTimeout(hardTimer)
    }
}

async function tryGroqDirectCoverLetter(
    prompt: string,
    remainingMs: () => number,
    trace: Array<{ provider: string; model: string; status: 'pending' | 'ok' | 'fail'; ms: number; error?: string }>,
    outcomes: RecordOutcomeInput[]
): Promise<{ content: string; model: string }> {
    const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG;
    if (!groqKey) {
        throw new Error("No Groq API Key available for failover.");
    }

    const groqClient = new OpenAI({
        baseURL: 'https://api.groq.com/openai/v1',
        apiKey: groqKey,
        maxRetries: 0,
    });

    const models = (await getActiveGroqModels()).slice(0, 2);

    let lastError = null;
    for (const model of models) {
        if (remainingMs() < 2000) break;
        const t0 = Date.now()
        const entry: { provider: string; model: string; status: 'pending' | 'ok' | 'fail'; ms: number; error?: string } = { provider: 'groq', model, status: 'pending', ms: 0 }
        trace.push(entry)
        try {
            const timeoutMs = Math.min(5_000, remainingMs())
            console.log(`Attempting Groq fallback with model: ${model}`);
            const completion = await groqClient.chat.completions.create({
                model: model,
                messages: [
                    { role: 'system', content: 'You are an expert career coach and professional copywriter.' },
                    { role: 'user', content: prompt },
                ],
            }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });

            const content = completion.choices[0]?.message?.content?.trim() || '';
            entry.ms = Date.now() - t0
            if (content.length >= 100) {
                console.log(`Groq Fallback Success with ${model}`);
                entry.status = 'ok'
                outcomes.push({ provider: 'groq', model, ok: true, latencyMs: entry.ms })
                return { content, model };
            }
            entry.status = 'fail'
            entry.error = `Short/refusal (${content.length} chars)`
            outcomes.push({ provider: 'groq', model, ok: false, latencyMs: entry.ms, errorKind: 'refusal', errorMessage: entry.error })
        } catch (error) {
            const errMsg = error instanceof Error ? error.message : String(error)
            entry.status = 'fail'
            entry.ms = Date.now() - t0
            entry.error = errMsg.slice(0, 140)
            outcomes.push({ provider: 'groq', model, ok: false, latencyMs: entry.ms, errorKind: classifyAIError(error), errorMessage: errMsg })
            console.warn(`Groq model ${model} failed:`, error);
            lastError = error;
        }
    }

    throw lastError || new Error("All Groq fallback models failed.");
}

async function tryOllamaDirectCoverLetter(
    prompt: string,
    remainingMs: () => number,
    trace: Array<{ provider: string; model: string; status: 'pending' | 'ok' | 'fail'; ms: number; error?: string }>,
    outcomes: RecordOutcomeInput[]
): Promise<{ content: string; model: string }> {
    const ollamaKey = process.env.OLLAMA_API;
    if (!LOCAL_OLLAMA_BASE_URL || !ollamaKey) {
        throw new Error("OLLAMA_BASE_URL or OLLAMA_API not configured for 3rd failover.");
    }

    const ollamaClient = new OpenAI({
        baseURL: LOCAL_OLLAMA_BASE_URL,
        apiKey: 'ollama',
        maxRetries: 0,
        defaultHeaders: {
            'x-api-key': ollamaKey,
        },
    });

    let lastError = null;
    for (const model of FALLBACK_OLLAMA_MODELS) {
        if (remainingMs() < 3000) break;
        const t0 = Date.now()
        const entry: { provider: string; model: string; status: 'pending' | 'ok' | 'fail'; ms: number; error?: string } = { provider: 'ollama', model, status: 'pending', ms: 0 }
        trace.push(entry)
        try {
            const timeoutMs = Math.min(24_000, remainingMs())
            console.log(`Attempting Local Ollama fallback with model: ${model}`);
            const completion = await ollamaClient.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: 'You are an expert career coach and professional copywriter.' },
                    { role: 'user', content: prompt },
                ],
                reasoning_effort: 'none',
                max_tokens: 2500,
            } as any, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });

            const content = completion.choices[0]?.message?.content?.trim() || '';
            entry.ms = Date.now() - t0
            if (content) {
                console.log(`Local Ollama Fallback Success with ${model}`);
                entry.status = 'ok'
                outcomes.push({ provider: 'ollama', model, ok: true, latencyMs: entry.ms })
                return { content, model };
            }
            entry.status = 'fail'
            entry.error = 'Empty content'
            outcomes.push({ provider: 'ollama', model, ok: false, latencyMs: entry.ms, errorKind: 'refusal', errorMessage: 'Empty content' })
        } catch (error) {
            const errMsg = error instanceof Error ? error.message : String(error)
            entry.status = 'fail'
            entry.ms = Date.now() - t0
            entry.error = errMsg.slice(0, 140)
            outcomes.push({ provider: 'ollama', model, ok: false, latencyMs: entry.ms, errorKind: classifyAIError(error), errorMessage: errMsg })
            console.warn(`Local Ollama model ${model} failed:`, error);
            lastError = error;
        }
    }

    throw lastError || new Error("All Local Ollama fallback models failed.");
}
