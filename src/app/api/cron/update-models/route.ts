import { NextResponse } from 'next/server'
import { aiClient } from '@/lib/ai/client'
import { createAdminClient } from '@/lib/supabase/admin'
import { FALLBACK_MODELS } from '@/lib/ai/models-resolver'

// CRON JOB: Run this daily to inspect OpenRouter free models, test them, and update system_settings
export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        console.log('[Cron: Update Models] Starting OpenRouter free models audit...')
        
        // 1. Fetch all models from OpenRouter
        const response = await fetch('https://openrouter.ai/api/v1/models', {
            headers: {
                'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
                'X-Title': 'Only Remote',
            },
            next: { revalidate: 0 },
        })

        if (!response.ok) {
            throw new Error(`Failed to fetch models from OpenRouter: ${response.statusText}`)
        }

        const json = await response.json()
        if (!json.data || !Array.isArray(json.data)) {
            throw new Error('Invalid response structure from OpenRouter models API')
        }

        // 2. Filter for free text-modality models
        const freeModels = json.data
            .filter((m: any) => {
                const isFreeId = m.id.endsWith(':free')
                const isFreePricing = m.pricing && m.pricing.prompt === '0' && m.pricing.completion === '0'
                const isText = m.architecture && m.architecture.modality === 'text->text'
                return (isFreeId || isFreePricing) && isText
            })
            .map((m: any) => m.id)

        console.log('[Cron: Update Models] Discovered free models:', freeModels)

        // 3. Compile candidates to test (prioritize hardcoded ones first, then new ones, max 8 to prevent rate limits)
        const candidates = Array.from(new Set([...FALLBACK_MODELS, ...freeModels])).slice(0, 8)
        console.log('[Cron: Update Models] Selecting candidates to test:', candidates)

        const workingModels: string[] = []

        // 4. Test each candidate sequentially with a small delay to avoid 429 rate limits
        for (const model of candidates) {
            try {
                console.log(`[Cron: Update Models] Testing model: ${model}`)
                
                const completion = await aiClient.chat.completions.create({
                    model: model,
                    messages: [
                        { role: 'system', content: 'Respond with JSON.' },
                        { role: 'user', content: 'Respond with exactly: { "status": "ok" }' }
                    ],
                    max_tokens: 50,
                    response_format: { type: 'json_object' }
                }, { timeout: 6000 })

                const content = completion.choices[0]?.message?.content || ''
                const parsed = JSON.parse(content.trim())
                
                if (parsed.status === 'ok') {
                    console.log(`[Cron: Update Models] Model ${model} is ONLINE & functional.`)
                    workingModels.push(model)
                } else {
                    console.warn(`[Cron: Update Models] Model ${model} returned unexpected payload:`, content)
                }
            } catch (err: any) {
                console.warn(`[Cron: Update Models] Model ${model} failed test:`, err.message || err)
            }
            
            // 500ms delay between tests
            await new Promise(resolve => setTimeout(resolve, 500))
        }

        console.log('[Cron: Update Models] Working models verified:', workingModels)

        if (workingModels.length === 0) {
            console.warn('[Cron: Update Models] No models passed the checks. Preserving existing database list to avoid outage.')
            return NextResponse.json({ 
                success: false, 
                message: 'No working models found. Database was not updated.',
                tested: candidates
            }, { status: 422 })
        }

        // 5. Save the verified list of working models to system_settings
        const supabase = createAdminClient()
        const { error } = await supabase
            .from('system_settings')
            .upsert({
                key: 'openrouter_models',
                value: workingModels,
                updated_at: new Date().toISOString()
            }, { onConflict: 'key' })

        if (error) {
            throw new Error(`Database error saving models list: ${error.message}`)
        }

        return NextResponse.json({
            success: true,
            message: `Successfully verified and updated ${workingModels.length} models.`,
            models: workingModels
        })

    } catch (error: any) {
        console.error('[Cron: Update Models] Internal Error:', error.message || error)
        return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 })
    }
}
