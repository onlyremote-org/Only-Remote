import { aiClient } from './client'
import { ResumeAnalysisResponse } from './types'
import * as Sentry from '@sentry/nextjs'
import OpenAI from 'openai'
import { getActiveModels, getActiveGroqModels, LOCAL_OLLAMA_BASE_URL, FALLBACK_OLLAMA_MODELS } from './models-resolver'
import { classifyAIError, prewarmOllama, recordModelOutcomes, type RecordOutcomeInput } from './model-stats'

export async function analyzeResumeForAts(resumeText: string): Promise<ResumeAnalysisResponse | null> {
  // Safety First: Redact PII before sending to AI
  const redactedText = redactPII(resumeText)

  // Use comma-separated list from env if available
  const envModels = process.env.OPENROUTER_RESUME_MODELS?.split(',').map(m => m.trim())
  const activeModels = await getActiveModels()

  const models = (envModels && envModels.length > 0) ? envModels : activeModels

  const prompt = `
You are an expert, merciless ATS (Applicant Tracking System) resume auditor and career coach.
Analyze the following resume text and provide a detailed report in JSON format.

RESUME TEXT START:
${redactedText.slice(0, 15000)} 
RESUME TEXT END

Your Goals:
1. Maximize the resume's ATS parseability (logical structure, keywords).
2. Maximize human readability (impact, brevity, active voice).

Analyze on these specific dimensions:
1. Impact & Quantification: Identify vague bullet points that lack numbers, metrics, or strong action verbs.
2. Technical Terminology: Identify missing hard skills, misused buzzwords, or weak keyword density for the implied role.
3. Logical Structure (Content-only): Check for essential sections (Experience, Skills) and clear contact info. Do NOT judge visual margins or fonts as you cannot see the design.

Output ONLY valid JSON matching this schema:
{
  "overall_score": 0,
  "executive_summary": "string (2 sentences)",
  "sections": {
    "impact": { "score": 0.0, "issues": [{ "original_text": "string", "issue": "string", "improvement": "string" }] },
    "terminology": { "score": 0.0, "issues": [{ "original_text": "string", "issue": "string", "improvement": "string" }] },
    "structure": { "score": 0.0, "issues": [{ "location_hint": "string", "issue": "string", "improvement": "string" }] }
  },
  "global_recommendations": ["string"],
  "extracted_skills": ["string"],
  "structured_resume": {
    "professional_experience": [
      { "company": "string", "role": "string", "start_date": "string", "end_date": "string", "description": "string (summarize key achievements)" }
    ],
    "education": [
      { "institution": "string", "degree": "string", "field": "string", "start_date": "string", "end_date": "string" }
    ],
    "projects": [
      { "name": "string", "description": "string", "technologies": ["string"] }
    ],
    "skills": [
      { "category": "string (e.g. Languages, Frameworks)", "skills": ["string"] }
    ]
  }
}

Scoring Rules:
- 0-100 integer scale.
- Be harsh. A score of 100 means the resume is perfect.

INSTRUCTIONS FOR 'structured_resume':
- Extract facts objectively. Do not embellish.
- Normalize dates to 'YYYY-MM' or 'YYYY'. Use 'Present' for current jobs.
- If a section is missing, return an empty array.

CRITICAL INSTRUCTIONS FOR 'original_text':
- Quote resume text EXACTLY for highlighting.

CRITICAL INSTRUCTIONS FOR 'improvement':
- Use active voice and metrics.
`

  const TOTAL_BUDGET_MS = 42_000
  const deadline = Date.now() + TOTAL_BUDGET_MS
  const remainingMs = () => Math.max(0, deadline - Date.now())
  const outcomes: RecordOutcomeInput[] = []

  // 1. PRIMARY: Groq (fast, sub-second JSON output for snappy UX, ranked by score)
  console.log('[Resume Analysis] Trying Primary Engine (Groq)...')
  try {
    const groqResult = await tryGroqDirect(prompt, remainingMs, outcomes)
    if (groqResult) {
      void recordModelOutcomes(outcomes)
      return groqResult
    }
  } catch (groqError) {
    console.warn('[Resume Analysis] Groq failed, pre-warming Ollama and falling back to OpenRouter:', groqError)
    // Smart pre-warm: load gemma4:12b in RAM in the background while OpenRouter runs
    prewarmOllama(LOCAL_OLLAMA_BASE_URL, process.env.OLLAMA_API, FALLBACK_OLLAMA_MODELS[0])
  }

  // 2. SECONDARY: OpenRouter (ranked by score, fast 3.5s per-attempt timeout)
  if (process.env.OPENROUTER_API_KEY && remainingMs() >= 2000) {
    const prioritizedModels = [...models]
    let attempts = 0
    const maxOpenRouterAttempts = 2

    for (const model of prioritizedModels) {
      if (attempts >= maxOpenRouterAttempts || remainingMs() < 2000) {
        console.log(`[Resume Analysis] Stopping OpenRouter attempts (${attempts}, remaining=${remainingMs()}ms).`)
        break
      }
      attempts++
      const t0 = Date.now()
      try {
        const timeoutMs = Math.min(3500, remainingMs())
        console.log(`Attempting OpenRouter analysis with model: ${model}`)

        const completion = await aiClient.chat.completions.create({
          model: model,
          messages: [
            { role: 'system', content: 'You are a strict ATS resume analyzer. Output valid JSON only. Do not output markdown blocks.' },
            { role: 'user', content: prompt },
          ],
          max_tokens: 3000,
          response_format: { type: 'json_object' },
        }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) })

        const content = completion.choices[0]?.message?.content
        if (!content) {
          throw new Error(`Model ${model} returned null content`)
        }

        let jsonString = content.replace(/```json\n?|```/g, '').trim()
        const firstOpen = jsonString.indexOf('{')
        const lastClose = jsonString.lastIndexOf('}')

        if (firstOpen !== -1 && lastClose !== -1 && lastClose > firstOpen) {
          jsonString = jsonString.substring(firstOpen, lastClose + 1)
        } else if (jsonString.length > 0 && (firstOpen === -1 || lastClose === -1)) {
          console.error(`No JSON structure found in response from ${model}:`, jsonString)
          throw new Error(`AI response from ${model} did not contain valid JSON structure.`)
        }

        if (jsonString.length === 0) {
          throw new Error(`Model ${model} returned empty response after cleanup.`)
        }

        let result: ResumeAnalysisResponse
        try {
          result = JSON.parse(jsonString) as ResumeAnalysisResponse
        } catch (parseError) {
          console.error(`JSON Parse Error (${model}). Raw string:`, jsonString)
          throw new Error(`Failed to parse AI response from ${model}: ${parseError instanceof Error ? parseError.message : 'Unknown parsing error'}`)
        }

        if (typeof result.overall_score !== 'number') result.overall_score = 0
        result.overall_score = Math.max(0, Math.min(100, result.overall_score))
        if (!result.extracted_skills) result.extracted_skills = []

        outcomes.push({ provider: 'openrouter', model, ok: true, latencyMs: Date.now() - t0 })
        void recordModelOutcomes(outcomes)
        return result
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : String(error)
        outcomes.push({ provider: 'openrouter', model, ok: false, latencyMs: Date.now() - t0, errorKind: classifyAIError(error), errorMessage: errMsg })
        console.error(`Error with OpenRouter model ${model}:`, error)
        const isInvalidModel = errMsg.includes('400') || errMsg.includes('not a valid model')
        if (isInvalidModel) {
          Sentry.captureException(error, {
            extra: { model, context: 'Resume Analysis' }
          })
        }
      }
    }
  } else if (!process.env.OPENROUTER_API_KEY) {
    console.warn('[Resume Analysis] No OPENROUTER_API_KEY set; skipping to Local Ollama fallback.')
  }

  // 3. TERTIARY: Private Local Ollama API (already pre-warmed if Groq failed!)
  if (remainingMs() >= 3000) {
    console.log('[Resume Analysis] Switching to 3rd Failover Engine (Local Ollama)...')
    try {
      const ollamaResult = await tryOllamaDirect(prompt, remainingMs, outcomes)
      void recordModelOutcomes(outcomes)
      return ollamaResult
    } catch (ollamaError) {
      void recordModelOutcomes(outcomes)
      console.error('Local Ollama Failover also failed:', ollamaError)
      Sentry.captureException(ollamaError, { extra: { context: 'Resume Analysis Ollama Failover' } })
      throw new Error(`Analysis failed across all providers. Last error: ${ollamaError instanceof Error ? ollamaError.message : String(ollamaError)}`)
    }
  }

  void recordModelOutcomes(outcomes)
  throw new Error('Analysis timed out across all providers. Please try again.')
}

async function tryOllamaDirect(prompt: string, remainingMs: () => number, outcomes: RecordOutcomeInput[]): Promise<ResumeAnalysisResponse | null> {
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
        try {
            const timeoutMs = Math.min(24_000, remainingMs())
            console.log(`Attempting Local Ollama fallback analysis with model: ${model}`);
            const completion = await ollamaClient.chat.completions.create({
                model,
                messages: [
                    { role: 'system', content: 'You are a strict ATS resume analyzer. Output valid JSON only. Do not output markdown blocks.' },
                    { role: 'user', content: prompt },
                ],
                reasoning_effort: 'none',
                max_tokens: 4500,
                response_format: { type: 'json_object' },
            } as any, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });

            const content = completion.choices[0]?.message?.content;
            if (!content) {
                outcomes.push({ provider: 'ollama', model, ok: false, latencyMs: Date.now() - t0, errorKind: 'refusal', errorMessage: 'Empty content' })
                continue;
            }

            let jsonString = content.replace(/```json\n?|```/g, '').trim();
            const firstOpen = jsonString.indexOf('{');
            const lastClose = jsonString.lastIndexOf('}');
            if (firstOpen !== -1 && lastClose !== -1 && lastClose > firstOpen) {
                jsonString = jsonString.substring(firstOpen, lastClose + 1);
            }

            const result = JSON.parse(jsonString) as ResumeAnalysisResponse;
            if (typeof result.overall_score !== 'number') result.overall_score = 0;
            result.overall_score = Math.max(0, Math.min(100, result.overall_score));
            if (!result.extracted_skills) result.extracted_skills = [];

            outcomes.push({ provider: 'ollama', model, ok: true, latencyMs: Date.now() - t0 })
            console.log(`Local Ollama Fallback Analysis Success with ${model}`);
            return result;
        } catch (error) {
            outcomes.push({ provider: 'ollama', model, ok: false, latencyMs: Date.now() - t0, errorKind: classifyAIError(error), errorMessage: error instanceof Error ? error.message : String(error) })
            console.warn(`Local Ollama model ${model} failed during analysis:`, error);
            lastError = error;
        }
    }

    throw lastError || new Error("All Local Ollama fallback models failed during analysis.");
}

async function tryGroqDirect(prompt: string, remainingMs: () => number, outcomes: RecordOutcomeInput[]): Promise<ResumeAnalysisResponse | null> {
    const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG;
    if (!groqKey) {
        throw new Error("No Groq API Key available.");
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
        try {
            const timeoutMs = Math.min(7_000, remainingMs())
            console.log(`Attempting Groq analysis with model: ${model}`);
            const completion = await groqClient.chat.completions.create({
                model: model,
                messages: [
                    { role: 'system', content: 'You are a strict ATS resume analyzer. Output valid JSON only. Do not output markdown blocks.' },
                    { role: 'user', content: prompt },
                ],
                max_tokens: 3000,
                response_format: { type: 'json_object' },
            }, { timeout: timeoutMs, signal: AbortSignal.timeout(timeoutMs) });

            const content = completion.choices[0].message.content;
            if (!content) {
                outcomes.push({ provider: 'groq', model, ok: false, latencyMs: Date.now() - t0, errorKind: 'refusal', errorMessage: 'Empty content' })
                continue;
            }

            let jsonString = content.replace(/```json\n?|```/g, '').trim();
            const firstOpen = jsonString.indexOf('{');
            const lastClose = jsonString.lastIndexOf('}');
            if (firstOpen !== -1 && lastClose !== -1 && lastClose > firstOpen) {
                jsonString = jsonString.substring(firstOpen, lastClose + 1);
            }

            const result = JSON.parse(jsonString) as ResumeAnalysisResponse;
            if (typeof result.overall_score !== 'number') result.overall_score = 0;
            result.overall_score = Math.max(0, Math.min(100, result.overall_score));
            if (!result.extracted_skills) result.extracted_skills = [];

            outcomes.push({ provider: 'groq', model, ok: true, latencyMs: Date.now() - t0 })
            console.log(`Groq Analysis Success with ${model}`);
            return result;

        } catch (error) {
            outcomes.push({ provider: 'groq', model, ok: false, latencyMs: Date.now() - t0, errorKind: classifyAIError(error), errorMessage: error instanceof Error ? error.message : String(error) })
            console.warn(`Groq model ${model} failed during analysis:`, error);
            lastError = error;
        }
    }

    throw lastError || new Error("All Groq fallback models failed during analysis.");
}

function redactPII(text: string): string {
  // Redact Emails
  const emailRegex = /\b[\w\.-]+@[\w\.-]+\.\w{2,}\b/gi
  let redacted = text.replace(emailRegex, '[REDACTED_EMAIL]')

  // Redact Phone Numbers (Simple broad match for common formats)
  // Matches (123) 456-7890, 123-456-7890, 123 456 7890, +1 123 456 7890
  const phoneRegex = /\b(?:\+?\d{1,3}[-. ]?)?\(?\d{3}\)?[-. ]?\d{3}[-. ]?\d{4}\b/g
  redacted = redacted.replace(phoneRegex, '[REDACTED_PHONE]')

  return redacted
}
