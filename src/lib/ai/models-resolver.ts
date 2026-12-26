import { createAdminClient } from '@/lib/supabase/admin'

export const OPENROUTER_AUTO_FREE_MODEL = 'openrouter/free'

export const FALLBACK_MODELS = [
  OPENROUTER_AUTO_FREE_MODEL,
  'nvidia/nemotron-3.5-lightning:free',
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'z-ai/glm-5.3:free',
]

export const FALLBACK_GROQ_MODELS = [
  'openai/gpt-oss-120b',
  'qwen/qwen3.8-27b',
]

export const LOCAL_OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || ''
export const FALLBACK_OLLAMA_MODELS = [
  'gemma4:12b',
  'qwen3.5:4b',
]

let cachedModels: string[] | null = null
let cacheExpiry = 0
let cachedGroqModels: string[] | null = null
let groqCacheExpiry = 0
const CACHE_TTL = 10 * 60 * 1000 // 10 minutes cache to avoid DB hits on rapid requests

function ensureOpenRouterFreeFirst(models: string[]): string[] {
  const unique = Array.from(new Set(models.filter(Boolean)))
  return [
    OPENROUTER_AUTO_FREE_MODEL,
    ...unique.filter((m) => m !== OPENROUTER_AUTO_FREE_MODEL),
  ]
}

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
      console.warn('[Models Resolver] Error reading openrouter_models:', error.message)
    } else if (data && Array.isArray(data.value) && data.value.length > 0) {
      cachedModels = ensureOpenRouterFreeFirst(data.value as string[])
      cacheExpiry = now + CACHE_TTL
      return cachedModels
    }
  } catch (err) {
    console.error('[Models Resolver] Unexpected error reading openrouter_models from DB:', err)
  }

  // Fallback if DB fetch fails or has no value
  return FALLBACK_MODELS
}

export async function getActiveGroqModels(): Promise<string[]> {
  const now = Date.now()
  if (cachedGroqModels && now < groqCacheExpiry) {
    return cachedGroqModels
  }

  try {
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', 'groq_models')
      .single()

    if (error) {
      console.warn('[Models Resolver] Error reading groq_models:', error.message)
    } else if (data && Array.isArray(data.value) && data.value.length > 0) {
      cachedGroqModels = Array.from(new Set((data.value as string[]).filter(Boolean)))
      groqCacheExpiry = now + CACHE_TTL
      return cachedGroqModels
    }
  } catch (err) {
    console.error('[Models Resolver] Unexpected error reading groq_models from DB:', err)
  }

  return FALLBACK_GROQ_MODELS
}
