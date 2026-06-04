import { createAdminClient } from '@/lib/supabase/admin'

export const FALLBACK_MODELS = [
  'meta-llama/llama-3.3-70b-instruct:free',
  'google/gemma-4-31b-it:free',
  'nousresearch/hermes-3-llama-3.1-405b:free',
  'google/gemma-4-26b-a4b-it:free',
  'meta-llama/llama-3.2-3b-instruct:free',
]

let cachedModels: string[] | null = null
let cacheExpiry = 0
const CACHE_TTL = 10 * 60 * 1000 // 10 minutes cache to avoid DB hits on rapid requests

export async function getActiveModels(): Promise<string[]> {
  const now = Date.now()
  if (cachedModels && now < cacheExpiry) {
    return cachedModels
  }

  try {
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'openrouter_models')
      .single()

    if (error) {
      console.warn('[Models Resolver] Error reading system_settings:', error.message)
    } else if (data && Array.isArray(data.value) && data.value.length > 0) {
      cachedModels = data.value as string[]
      cacheExpiry = now + CACHE_TTL
      return cachedModels
    }
  } catch (err) {
    console.error('[Models Resolver] Unexpected error reading from DB:', err)
  }

  // Fallback if DB fetch fails or has no value
  return FALLBACK_MODELS
}
