import { NextResponse } from 'next/server'
import OpenAI from 'openai'
import { aiClient } from '@/lib/ai/client'
import { createAdminClient } from '@/lib/supabase/admin'
import {
    FALLBACK_MODELS,
    FALLBACK_GROQ_MODELS,
    OPENROUTER_AUTO_FREE_MODEL,
} from '@/lib/ai/models-resolver'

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

async function testModel(client: OpenAI, model: string, timeoutMs = 8000): Promise<boolean> {
    const completion = await client.chat.completions.create(
        {
            model,
            messages: [
                { role: 'system', content: 'Respond with JSON.' },
                { role: 'user', content: 'Respond with exactly: { "status": "ok" }' },
            ],
            max_tokens: 150,
            response_format: { type: 'json_object' },
        },
        { timeout: timeoutMs }
    )

    const content = completion.choices[0]?.message?.content || ''
    const parsed = JSON.parse(content.trim())
    return parsed.status === 'ok'
}

// CRON JOB: Run daily to query OpenRouter & Groq official JSON /models APIs,
// verify working models, and store them in Supabase system_settings.
export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const supabase = createAdminClient()
    const summary: Record<string, any> = {}

    // ---------------------------------------------------------
    // 1. OPENROUTER FREE MODELS (always pin openrouter/free first)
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
                const isFreePricing = m.pricing && m.pricing.prompt === '0' && m.pricing.completion === '0'
                const isText = m.architecture && m.architecture.modality === 'text->text'
                return (isFreeId || isFreePricing) && isText && m.id !== OPENROUTER_AUTO_FREE_MODEL
            })
            .map((m: any) => m.id as string)

        // Prioritize openrouter/free first, then our known fallbacks, then newly discovered free models
        const candidates = Array.from(
            new Set([
                OPENROUTER_AUTO_FREE_MODEL,
                ...FALLBACK_MODELS.filter((m) => m !== OPENROUTER_AUTO_FREE_MODEL),
                ...freeModels,
            ])
        ).slice(0, 8)

        const workingModels: string[] = []
        for (const model of candidates) {
            try {
                const ok = await testModel(aiClient, model)
                if (ok) {
                    console.log(`[Cron: Update Models] OpenRouter OK: ${model}`)
                    workingModels.push(model)
                }
            } catch (err: any) {
                console.warn(`[Cron: Update Models] OpenRouter FAIL (${model}):`, err?.message || err)
            }
            await new Promise((resolve) => setTimeout(resolve, 500))
        }

        // Always keep openrouter/free at index 0 as the primary auto-router
        const finalOpenRouterModels = [
            OPENROUTER_AUTO_FREE_MODEL,
            ...workingModels.filter((m) => m !== OPENROUTER_AUTO_FREE_MODEL),
        ]

        const { error } = await supabase
            .from('system_settings')
            .upsert(
                {
                    key: 'openrouter_models',
                    value: finalOpenRouterModels,
                    updated_at: new Date().toISOString(),
                },
                { onConflict: 'key' }
            )

        if (error) throw new Error(`DB save failed for openrouter_models: ${error.message}`)

        summary.openrouter = {
            success: true,
            tested: candidates.length,
            verified_count: workingModels.length,
            models: finalOpenRouterModels,
        }
    } catch (err: any) {
        console.error('[Cron: Update Models] OpenRouter audit error:', err?.message || err)
        summary.openrouter = { success: false, error: err?.message || String(err) }
    }

    // ---------------------------------------------------------
    // 2. GROQ MODELS (via official /openai/v1/models JSON API)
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

            const groqCandidates = Array.from(
                new Set([...FALLBACK_GROQ_MODELS, ...discoveredGroq])
            ).slice(0, 8)

            const groqClient = new OpenAI({
                baseURL: 'https://api.groq.com/openai/v1',
                apiKey: groqKey,
                maxRetries: 0,
            })

            const workingGroqModels: string[] = []
            for (const model of groqCandidates) {
                try {
                    const ok = await testModel(groqClient, model)
                    if (ok) {
                        console.log(`[Cron: Update Models] Groq OK: ${model}`)
                        workingGroqModels.push(model)
                    }
                } catch (err: any) {
                    console.warn(`[Cron: Update Models] Groq FAIL (${model}):`, err?.message || err)
                }
                await new Promise((resolve) => setTimeout(resolve, 400))
            }

            if (workingGroqModels.length > 0) {
                const { error } = await supabase
                    .from('system_settings')
                    .upsert(
                        {
                            key: 'groq_models',
                            value: workingGroqModels,
                            updated_at: new Date().toISOString(),
                        },
                        { onConflict: 'key' }
                    )

                if (error) throw new Error(`DB save failed for groq_models: ${error.message}`)

                summary.groq = {
                    success: true,
                    tested: groqCandidates.length,
                    models: workingGroqModels,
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

    const overallSuccess = Boolean(summary.openrouter?.success || summary.groq?.success)
    return NextResponse.json(
        { success: overallSuccess, ...summary },
        { status: overallSuccess ? 200 : 500 }
    )
}
