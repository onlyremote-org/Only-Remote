import { createAdminClient } from '@/lib/supabase/admin'

export type AIProvider = 'openrouter' | 'groq' | 'ollama'
export type AIErrorKind = 'rate_limit' | 'timeout' | 'refusal' | 'invalid_json' | 'other'

export interface ModelStatEntry {
  provider: AIProvider
  model: string
  success_count: number
  failure_count: number
  consecutive_failures: number
  rate_limit_count: number
  timeout_count: number
  refusal_count: number
  invalid_json_count: number
  avg_latency_ms: number
  last_latency_ms: number
  last_status: 'ok' | 'fail'
  last_error?: string
  last_used_at: string
  score: number
}

export type ModelStatsMap = Record<string, ModelStatEntry>

const STATS_KEY = 'ai_model_stats'
const STATS_CACHE_TTL = 2 * 60 * 1000 // 2 minutes in-memory cache

let cachedStats: ModelStatsMap | null = null
let statsCacheExpiry = 0

function statKey(provider: AIProvider, model: string): string {
  return `${provider}:${model}`
}

export function classifyAIError(err: unknown): AIErrorKind {
  const msg = (err instanceof Error ? err.message : String(err || '')).toLowerCase()
  if (msg.includes('429') || msg.includes('rate limit') || msg.includes('quota')) return 'rate_limit'
  if (msg.includes('abort') || msg.includes('timeout') || msg.includes('timed out')) return 'timeout'
  if (msg.includes('refusal') || msg.includes('insufficient content') || msg.includes('short/')) return 'refusal'
  if (msg.includes('json')) return 'invalid_json'
  return 'other'
}

/**
 * Compute a 0–100 ranking score from reliability, speed, and recent failure streak.
 * Brand-new models start neutral (~45) so they get tested instead of buried at 0.
 */
export function computeModelScore(entry: Omit<ModelStatEntry, 'score'>): number {
  const total = entry.success_count + entry.failure_count
  // Laplace-smoothed success rate (60 pts max)
  const smoothedSuccess = (entry.success_count + 1) / (total + 2)
  let score = smoothedSuccess * 60

  // Speed component (25 pts max): <=500ms -> 25 pts, >=10000ms -> 0 pts
  if (entry.avg_latency_ms > 0) {
    const clamped = Math.max(500, Math.min(10_000, entry.avg_latency_ms))
    const speedRatio = 1 - (clamped - 500) / (10_000 - 500)
    score += speedRatio * 25
  } else {
    score += 12.5
  }

  // Freshness / stability bonus (15 pts max, reduced by failure streak)
  score += Math.max(0, 15 - entry.consecutive_failures * 5)

  // Heavy penalty after 3+ consecutive failures so broken models sink immediately
  if (entry.consecutive_failures >= 3) {
    score -= 30
  }

  return Math.round(Math.max(0, Math.min(100, score)) * 10) / 10
}

export async function getModelStats(): Promise<ModelStatsMap> {
  const now = Date.now()
  if (cachedStats && now < statsCacheExpiry) {
    return cachedStats
  }

  try {
    const supabase = createAdminClient()
    const { data, error } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', STATS_KEY)
      .single()

    if (!error && data?.value && typeof data.value === 'object' && !Array.isArray(data.value)) {
      cachedStats = data.value as ModelStatsMap
      statsCacheExpiry = now + STATS_CACHE_TTL
      return cachedStats
    }
  } catch (err) {
    console.warn('[Model Stats] Error reading ai_model_stats:', err)
  }

  return {}
}

/**
 * Sort models highest-score first using persisted performance stats.
 */
export function rankModelsByStats(
  provider: AIProvider,
  models: string[],
  stats: ModelStatsMap
): string[] {
  const unique = Array.from(new Set(models.filter(Boolean)))
  return unique.sort((a, b) => {
    const entryA = stats[statKey(provider, a)]
    const entryB = stats[statKey(provider, b)]
    const scoreA = entryA ? entryA.score : 45
    const scoreB = entryB ? entryB.score : 45
    return scoreB - scoreA
  })
}

export interface RecordOutcomeInput {
  provider: AIProvider
  model: string
  ok: boolean
  latencyMs: number
  errorKind?: AIErrorKind
  errorMessage?: string
}

/**
 * Record one or more model outcomes into Supabase system_settings (key = 'ai_model_stats').
 * Safe to call fire-and-forget so it adds 0ms to user-facing responses.
 */
export async function recordModelOutcomes(outcomes: RecordOutcomeInput[]): Promise<void> {
  if (outcomes.length === 0) return

  try {
    const supabase = createAdminClient()
    const { data } = await supabase
      .from('system_settings')
      .select('value')
      .eq('key', STATS_KEY)
      .single()

    const current: ModelStatsMap =
      data?.value && typeof data.value === 'object' && !Array.isArray(data.value)
        ? { ...(data.value as ModelStatsMap) }
        : {}

    const nowIso = new Date().toISOString()

    for (const o of outcomes) {
      const k = statKey(o.provider, o.model)
      const prev = current[k]
      const base: Omit<ModelStatEntry, 'score'> = prev
        ? {
            provider: o.provider,
            model: o.model,
            success_count: prev.success_count,
            failure_count: prev.failure_count,
            consecutive_failures: prev.consecutive_failures,
            rate_limit_count: prev.rate_limit_count || 0,
            timeout_count: prev.timeout_count || 0,
            refusal_count: prev.refusal_count || 0,
            invalid_json_count: prev.invalid_json_count || 0,
            avg_latency_ms: prev.avg_latency_ms || 0,
            last_latency_ms: o.latencyMs,
            last_status: o.ok ? 'ok' : 'fail',
            last_error: o.ok ? undefined : o.errorMessage?.slice(0, 140),
            last_used_at: nowIso,
          }
        : {
            provider: o.provider,
            model: o.model,
            success_count: 0,
            failure_count: 0,
            consecutive_failures: 0,
            rate_limit_count: 0,
            timeout_count: 0,
            refusal_count: 0,
            invalid_json_count: 0,
            avg_latency_ms: 0,
            last_latency_ms: o.latencyMs,
            last_status: o.ok ? 'ok' : 'fail',
            last_error: o.ok ? undefined : o.errorMessage?.slice(0, 140),
            last_used_at: nowIso,
          }

      if (o.ok) {
        base.success_count += 1
        base.consecutive_failures = 0
        // Exponential moving average favors recent speed
        base.avg_latency_ms =
          base.avg_latency_ms > 0
            ? Math.round(base.avg_latency_ms * 0.7 + o.latencyMs * 0.3)
            : Math.round(o.latencyMs)
      } else {
        base.failure_count += 1
        base.consecutive_failures += 1
        if (o.errorKind === 'rate_limit') base.rate_limit_count += 1
        if (o.errorKind === 'timeout') base.timeout_count += 1
        if (o.errorKind === 'refusal') base.refusal_count += 1
        if (o.errorKind === 'invalid_json') base.invalid_json_count += 1
      }

      current[k] = {
        ...base,
        score: computeModelScore(base),
      }
    }

    await supabase
      .from('system_settings')
      .upsert(
        {
          key: STATS_KEY,
          value: current,
          updated_at: nowIso,
        },
        { onConflict: 'key' }
      )

    cachedStats = current
    statsCacheExpiry = Date.now() + STATS_CACHE_TTL
  } catch (err) {
    console.warn('[Model Stats] Failed to persist ai_model_stats:', err)
  }
}

/**
 * Smart pre-warm: sends a tiny 1-token request to the private Local Ollama server
 * in the background while OpenRouter runs, so gemma4:12b is already loaded in RAM
 * if OpenRouter fails. Never throws and never blocks the caller.
 */
export function prewarmOllama(baseUrl: string, apiKey: string | undefined, model = 'gemma4:12b'): void {
  if (!baseUrl || !apiKey) return

  fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'hi' }],
      max_tokens: 1,
    }),
    signal: AbortSignal.timeout(15_000),
  }).catch(() => {
    // Best-effort background warm-up; ignore errors
  })
}
