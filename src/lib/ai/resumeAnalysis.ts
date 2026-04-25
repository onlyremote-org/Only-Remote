import { aiClient } from './client'
import { ResumeAnalysisResponse } from './types'
import * as Sentry from '@sentry/nextjs'
import OpenAI from 'openai'

export async function analyzeResumeForAts(resumeText: string): Promise<ResumeAnalysisResponse | null> {
  // Safety First: Redact PII before sending to AI
  const redactedText = redactPII(resumeText)

  // Use comma-separated list from env if available
  const envModels = process.env.OPENROUTER_RESUME_MODELS?.split(',').map(m => m.trim())

  const models = (envModels && envModels.length > 0) ? envModels : [
    process.env.OPENROUTER_RESUME_MODEL || 'google/gemma-3-27b:free', // Successor to Gemma 2. Newest & Smartest.
    'meta-llama/llama-3.3-70b-instruct:free',     // Most popular, best for structure.
    'nousresearch/hermes-3-405b-instruct:free',   // High-quality frontier model.
    'google/gemma-3-12b:free',                    // Fast backup.
    'meta-llama/llama-3.2-3b-instruct:free',      // Final emergency fallback.
  ]

  // Load Balancer: Shuffle the list or pick a random starting point to spread rate limits
  const shuffledModels = [...models].sort(() => Math.random() - 0.5);

  let lastError: Error | null = null

  for (const model of shuffledModels) {
    try {
      console.log(`Attempting analysis with model: ${model}`)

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

      const completion = await aiClient.chat.completions.create({
        model: model,
        messages: [
          { role: 'system', content: 'You are a strict ATS resume analyzer. Output valid JSON only. Do not output markdown blocks.' },
          { role: 'user', content: prompt },
        ],
        max_tokens: 3000,
        response_format: { type: 'json_object' },
      }, { timeout: 25000 }) // 25s limit - don't let a hanging model kill the UX

      console.log(`OpenRouter Response (${model}):`, JSON.stringify(completion, null, 2))

      const content = completion.choices[0].message.content

      if (!content) {
        throw new Error(`Model ${model} returned null content`)
      }

      // Strip markdown code blocks if present
      let jsonString = content.replace(/```json\n?|```/g, '').trim()

      // Find the first '{' and last '}'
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

      // Validate score
      if (typeof result.overall_score !== 'number') result.overall_score = 0
      result.overall_score = Math.max(0, Math.min(100, result.overall_score))
      if (!result.extracted_skills) result.extracted_skills = []

      return result

    } catch (error) {
      console.error(`Error with model ${model}:`, error)
      
      // Notify Sentry if the model ID is invalid
      const isInvalidModel = String(error).includes('400') || String(error).includes('not a valid model');
      if (isInvalidModel) {
          Sentry.captureException(error, {
              extra: { model, context: 'Resume Analysis' }
          });
      }

      lastError = error instanceof Error ? error : new Error(String(error))
      // Continue to next model
    }
  }

  // If we get here, all OpenRouter models failed. Try Groq Failover.
  console.log('All OpenRouter models failed. Switching to Failover Engine (Groq)...')
  try {
      return await tryGroqDirect(prompt);
  } catch (groqError) {
      console.error('Groq Failover also failed:', groqError)
      Sentry.captureException(groqError, { extra: { context: 'Resume Analysis Groq Failover' } });
      throw new Error(`Analysis failed across all providers. Last error: ${groqError instanceof Error ? groqError.message : String(groqError)}`)
  }
}

async function tryGroqDirect(prompt: string): Promise<ResumeAnalysisResponse | null> {
    const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG;
    if (!groqKey) {
        throw new Error("No Groq API Key available for failover.");
    }

    const groqClient = new OpenAI({
        baseURL: 'https://api.groq.com/openai/v1',
        apiKey: groqKey,
    });

    const models = [
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'llama-3.3-70b-versatile',
        'groq/compound',
        'openai/gpt-oss-120b',
        'qwen/qwen3-32b',
        'llama-3.1-8b-instant'
    ];

    let lastError = null;
    for (const model of models) {
        try {
            console.log(`Attempting Groq fallback analysis with model: ${model}`);
            const completion = await groqClient.chat.completions.create({
                model: model,
                messages: [
                    { role: 'system', content: 'You are a strict ATS resume analyzer. Output valid JSON only. Do not output markdown blocks.' },
                    { role: 'user', content: prompt },
                ],
                max_tokens: 3000,
                response_format: { type: 'json_object' },
            });

            const content = completion.choices[0].message.content;
            if (!content) continue;

            // Strip markdown code blocks if present
            let jsonString = content.replace(/```json\n?|```/g, '').trim();

            // Find the first '{' and last '}'
            const firstOpen = jsonString.indexOf('{');
            const lastClose = jsonString.lastIndexOf('}');

            if (firstOpen !== -1 && lastClose !== -1 && lastClose > firstOpen) {
                jsonString = jsonString.substring(firstOpen, lastClose + 1);
            }

            const result = JSON.parse(jsonString) as ResumeAnalysisResponse;

            // Validate score
            if (typeof result.overall_score !== 'number') result.overall_score = 0;
            result.overall_score = Math.max(0, Math.min(100, result.overall_score));
            if (!result.extracted_skills) result.extracted_skills = [];

            console.log(`Groq Fallback Analysis Success with ${model}`);
            return result;

        } catch (error) {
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
