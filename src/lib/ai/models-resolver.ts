import { createAdminClient } from '@/lib/supabase/admin'
import { getModelStats, rankModelsByStats } from './model-stats'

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
const CACHE_TTL = 2 * 60 * 1000 // 2 minutes cache so live ranking updates apply quickly

/**
 * Returns OpenRouter models ranked by real performance score (highest first).
 * No model (including openrouter/free) is hardcoded to #1 — if it gets rate-limited
 * or fails repeatedly, healthier/faster models automatically rise above it.
 */
export async function getActiveModels(): Promise<string[]> {
  const now = Date.now()
  if (cachedModels && now < cacheExpiry) {
    return cachedModels
  }

  let models = FALLBACK_MODELS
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
      models = data.value as string[]
    }
  } catch (err) {
    console.error('[Models Resolver] Unexpected error reading openrouter_models from DB:', err)
  }

  const stats = await getModelStats()
  const ranked = rankModelsByStats('openrouter', models, stats)
  cachedModels = ranked
  cacheExpiry = now + CACHE_TTL
  return ranked
}

/**
 * Returns Groq models ranked by real performance score (highest first).
 */
export async function getActiveGroqModels(): Promise<string[]> {
  const now = Date.now()
  if (cachedGroqModels && now < groqCacheExpiry) {
    return cachedGroqModels
  }

  let models = FALLBACK_GROQ_MODELS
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
      models = data.value as string[]
    }
  } catch (err) {
    console.error('[Models Resolver] Unexpected error reading groq_models from DB:', err)
  }

  const stats = await getModelStats()
  const ranked = rankModelsByStats('groq', models, stats)
  cachedGroqModels = ranked
  groqCacheExpiry = now + CACHE_TTL
  return ranked
}
