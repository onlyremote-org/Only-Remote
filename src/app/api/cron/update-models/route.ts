import { NextResponse } from 'next/server'
import OpenAI from 'openai'
import { aiClient } from '@/lib/ai/client'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    FALLBACK_MODELS,
    FALLBACK_GROQ_MODELS,
    OPENROUTER_AUTO_FREE_MODEL,
} from '@/lib/ai/models-resolver'
import {
    classifyAIError,
    getModelStats,
    rankModelsByStats,
    recordModelOutcomes,
    type RecordOutcomeInput,
} from '@/lib/ai/model-stats'

export const maxDuration = 60

const EXCLUDED_GROQ_PATTERNS = [
    'whisper',
    'tts',
    'playai',
    'orpheus',
    'guard',
    'embed',
    'compound',
    'distil',
    'allam',
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
]

async function testModel(
    client: OpenAI,
    model: string,
    timeoutMs = 8000
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const t0 = Date.now()
    try {
        const completion = await client.chat.completions.create(
            {
                model,
                messages: [
                    { role: 'system', content: 'Respond with JSON.' },
                    { role: 'user', content: 'Respond with exactly: { "status": "ok" }' },
                ],
                max_tokens: 300,
                response_format: { type: 'json_object' },
            },
            { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) }
        )

        const content = completion.choices[0]?.message?.content || ''
        const parsed = JSON.parse(content.trim())
        const ok = parsed.status === 'ok'
        return {
            ok,
            latencyMs: Date.now() - t0,
            error: ok ? undefined : `Unexpected payload: ${content.slice(0, 80)}`,
        }
    } catch (err: any) {
        return {
            ok: false,
            latencyMs: Date.now() - t0,
            error: err?.message || String(err),
        }
    }
}

// CRON JOB: Run daily to query OpenRouter & Groq official JSON /models APIs,
// benchmark & record performance stats, replace low-ranked/broken models,
// and store ranked lists in Supabase system_settings.
export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const supabase = createAdminClient()
    const stats = await getModelStats()
    const outcomes: RecordOutcomeInput[] = []
    const summary: Record<string, any> = {}

    // ---------------------------------------------------------
    // 1. OPENROUTER FREE MODELS (ranked by score — no hardcoded #1)
    // ---------------------------------------------------------
    try {
        console.log('[Cron: Update Models] Fetching OpenRouter /api/v1/models...')
        const response = await fetch('https://openrouter.ai/api/v1/models', {
            headers: {
                'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
                'X-Title': 'Only Remote',
            },
            next: { revalidate: 0 },
        })

        if (!response.ok) {
            throw new Error(`Failed to fetch OpenRouter models: ${response.status} ${response.statusText}`)
        }

        const json = await response.json()
        if (!json.data || !Array.isArray(json.data)) {
            throw new Error('Invalid response structure from OpenRouter models API')
        }

        const freeModels = json.data
            .filter((m: any) => {
                const isFreeId = typeof m.id === 'string' && m.id.endsWith(':free')
                const isToolcallOnly = typeof m.id === 'string' && m.id.toLowerCase().includes('toolcall')
                const isFreePricing = m.pricing && m.pricing.prompt === '0' && m.pricing.completion === '0'
                const isText = m.architecture && m.architecture.modality === 'text->text'
                return (isFreeId || isFreePricing) && isText && !isToolcallOnly && m.id !== OPENROUTER_AUTO_FREE_MODEL
            })
            .map((m: any) => m.id as string)

        // Separate healthy models from chronically failing ones (3+ consecutive failures)
        // so newly discovered free models get rotated in to replace broken ones.
        const allCandidates = Array.from(
            new Set([OPENROUTER_AUTO_FREE_MODEL, ...FALLBACK_MODELS, ...freeModels])
        )
        const healthyCandidates = allCandidates.filter(
            (m) => (stats[`openrouter:${m}`]?.consecutive_failures || 0) < 3
        )
        const deprioritizedCandidates = allCandidates.filter(
            (m) => (stats[`openrouter:${m}`]?.consecutive_failures || 0) >= 3
        )
        const rankedPool = rankModelsByStats('openrouter', healthyCandidates, stats)
        const candidates = [...rankedPool, ...deprioritizedCandidates].slice(0, 8)

        const workingModels: string[] = []
        for (const model of candidates) {
            const res = await testModel(aiClient, model, 6000)
            outcomes.push({
                provider: 'openrouter',
                model,
                ok: res.ok,
                latencyMs: res.latencyMs,
                errorKind: res.ok ? undefined : classifyAIError(res.error),
                errorMessage: res.error,
            })
            if (res.ok) {
                console.log(`[Cron: Update Models] OpenRouter OK (${res.latencyMs}ms): ${model}`)
                workingModels.push(model)
            } else {
                console.warn(`[Cron: Update Models] OpenRouter FAIL (${res.latencyMs}ms, ${model}):`, res.error)
            }
            await new Promise((resolve) => setTimeout(resolve, 400))
        }

        // Persist stats first (in memory copy) so we rank using today's fresh results
        if (workingModels.length > 0) {
            await recordModelOutcomes(outcomes)
            outcomes.length = 0
            const freshStats = await getModelStats()
            const rankedWorking = rankModelsByStats('openrouter', workingModels, freshStats)

            const { error } = await supabase
                .from('system_settings')
                .upsert(
                    {
                        key: 'openrouter_models',
                        value: rankedWorking,
                        updated_at: new Date().toISOString(),
                    },
                    { onConflict: 'key' }
                )

            if (error) throw new Error(`DB save failed for openrouter_models: ${error.message}`)

            summary.openrouter = {
                success: true,
                tested: candidates.length,
                verified_count: rankedWorking.length,
                replaced_low_ranked: deprioritizedCandidates.slice(0, 5),
                models: rankedWorking,
            }
        } else {
            console.warn('[Cron: Update Models] No OpenRouter models passed; keeping existing DB list.')
            summary.openrouter = {
                success: false,
                message: 'No working OpenRouter models verified. Existing DB list preserved.',
                tested: candidates,
            }
        }
    } catch (err: any) {
        console.error('[Cron: Update Models] OpenRouter audit error:', err?.message || err)
        summary.openrouter = { success: false, error: err?.message || String(err) }
    }

    // ---------------------------------------------------------
    // 2. GROQ MODELS (ranked by score, replaces low-ranked models)
    // ---------------------------------------------------------
    const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG
    if (!groqKey) {
        summary.groq = { success: false, error: 'Missing GROQ_AI_BACKUP / GROQ_API_BLOG key' }
    } else {
        try {
            console.log('[Cron: Update Models] Fetching Groq /openai/v1/models...')
            const groqRes = await fetch('https://api.groq.com/openai/v1/models', {
                headers: {
                    Authorization: `Bearer ${groqKey}`,
                },
                next: { revalidate: 0 },
            })

            if (!groqRes.ok) {
                throw new Error(`Failed to fetch Groq models: ${groqRes.status} ${groqRes.statusText}`)
            }

            const groqJson = await groqRes.json()
            if (!groqJson.data || !Array.isArray(groqJson.data)) {
                throw new Error('Invalid response structure from Groq models API')
            }

            const discoveredGroq = groqJson.data
                .filter((m: any) => {
                    if (!m.id || typeof m.id !== 'string') return false
                    if (m.active === false) return false
                    const lower = m.id.toLowerCase()
                    return !EXCLUDED_GROQ_PATTERNS.some((p) => lower.includes(p))
                })
                .map((m: any) => m.id as string)

            const allGroq = Array.from(new Set([...FALLBACK_GROQ_MODELS, ...discoveredGroq]))
            const healthyGroq = allGroq.filter(
                (m) => (stats[`groq:${m}`]?.consecutive_failures || 0) < 3
            )
            const deprioritizedGroq = allGroq.filter(
                (m) => (stats[`groq:${m}`]?.consecutive_failures || 0) >= 3
            )
            const groqCandidates = [
                ...rankModelsByStats('groq', healthyGroq, stats),
                ...deprioritizedGroq,
            ].slice(0, 8)

            const groqClient = new OpenAI({
                baseURL: 'https://api.groq.com/openai/v1',
                apiKey: groqKey,
                maxRetries: 0,
            })

            const workingGroqModels: string[] = []
            for (const model of groqCandidates) {
                const res = await testModel(groqClient, model, 8000)
                outcomes.push({
                    provider: 'groq',
                    model,
                    ok: res.ok,
                    latencyMs: res.latencyMs,
                    errorKind: res.ok ? undefined : classifyAIError(res.error),
                    errorMessage: res.error,
                })
                if (res.ok) {
                    console.log(`[Cron: Update Models] Groq OK (${res.latencyMs}ms): ${model}`)
                    workingGroqModels.push(model)
                } else {
                    console.warn(`[Cron: Update Models] Groq FAIL (${res.latencyMs}ms, ${model}):`, res.error)
                }
                await new Promise((resolve) => setTimeout(resolve, 400))
            }

            await recordModelOutcomes(outcomes)
            outcomes.length = 0

            if (workingGroqModels.length > 0) {
                const freshStats = await getModelStats()
                const rankedGroq = rankModelsByStats('groq', workingGroqModels, freshStats)

                const { error } = await supabase
                    .from('system_settings')
                    .upsert(
                        {
                            key: 'groq_models',
                            value: rankedGroq,
                            updated_at: new Date().toISOString(),
                        },
                        { onConflict: 'key' }
                    )

                if (error) throw new Error(`DB save failed for groq_models: ${error.message}`)

                summary.groq = {
                    success: true,
                    tested: groqCandidates.length,
                    replaced_low_ranked: deprioritizedGroq.slice(0, 5),
                    models: rankedGroq,
                }
            } else {
                console.warn('[Cron: Update Models] No Groq models passed tests; keeping existing DB list.')
                summary.groq = {
                    success: false,
                    message: 'No working Groq models verified. Existing DB list preserved.',
                    tested: groqCandidates,
                }
            }
        } catch (err: any) {
            console.error('[Cron: Update Models] Groq audit error:', err?.message || err)
            summary.groq = { success: false, error: err?.message || String(err) }
        }
    }

    if (outcomes.length > 0) {
        await recordModelOutcomes(outcomes)
    }

    const overallSuccess = Boolean(summary.openrouter?.success || summary.groq?.success)
    return NextResponse.json(
        { success: overallSuccess, ...summary },
        { status: overallSuccess ? 200 : 500 }
    )
}
