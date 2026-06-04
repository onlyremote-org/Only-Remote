import { aiClient } from '@/lib/ai/client'
import OpenAI from 'openai'
import { getActiveModels } from '@/lib/ai/models-resolver'

export interface ATSQuestion {
    id: string
    label: string
    type: string // 'short_text', 'long_text', 'multi_select', 'boolean', etc.
    required: boolean
    options?: string[] // If it's a dropdown/select
}

/**
 * Uses AI to answer custom ATS questions based on the user's profile and resume.
 * 
 * @param questions The list of questions extracted from the ATS form
 * @param profile The user's auto-apply profile (contains preferences, EEO, etc.)
 * @param structuredResume The user's parsed resume
 * @returns A map of { question_id: "Answer" }
 */
export async function solveCustomQuestions(
    questions: ATSQuestion[],
    profile: any,
    structuredResume: any
): Promise<Record<string, string>> {
    if (!questions || questions.length === 0) return {}

    // 1. Build a text representation of the candidate
    const skills = structuredResume.skills?.join(', ') || 'None specified'
    const experience = structuredResume.professional_experience
        ?.map((e: any) => `${e.title} at ${e.company} (${e.description || ''})`)
        .join('\n') || 'None specified'
    
    // Convert options to a readable string for the prompt
    const questionsText = questions.map((q, idx) => {
        let text = `[ID: ${q.id}] Question: "${q.label}" (Type: ${q.type})`
        if (q.options && q.options.length > 0) {
            text += `\n  Allowed Options: ${q.options.join(' | ')}`
        }
        return text
    }).join('\n\n')

    const prompt = `You are an expert AI assistant filling out a job application on behalf of a candidate.
You have been given a list of custom questions from the application form.
Answer each question accurately and professionally based ONLY on the candidate's profile and resume.

CANDIDATE PROFILE:
Name: ${profile.full_name}
Email: ${profile.email}
Phone: ${profile.phone || 'N/A'}
LinkedIn: ${profile.linkedin_url || 'N/A'}
Portfolio/GitHub: ${profile.portfolio_url || profile.github_url || 'N/A'}
Work Authorization: ${profile.work_authorization || 'N/A'}
Years of Experience: ${profile.years_of_experience || 'N/A'}
Location: ${profile.city || ''}, ${profile.state || ''} ${profile.country || ''}

CANDIDATE SKILLS:
${skills}

CANDIDATE EXPERIENCE:
${experience}

QUESTIONS TO ANSWER:
${questionsText}

RULES:
1. **Boolean / Yes-No**: For questions asking a yes/no question, answer ONLY "Yes" or "No" (or match the exact allowed option). If work authorization is asked, use the profile data.
2. **Select / Dropdown**: For questions with 'Allowed Options', your answer MUST exactly match ONE of those options.
3. **Multi-select**: If the question type implies multiple answers (e.g., "Select all that apply"), you may return a JSON array of exact matching options instead of a string.
4. **Years of Experience**: If a question asks for years of experience with a specific tool, calculate based on the candidate's experience dates. If the skill is listed but no dates are available, answer "2" or "3". If they don't have the skill, answer "0".
5. **Open-ended / Paragraph**: If it asks "Why do you want to work here?" or similar, write a short, professional 2-3 sentence response based on their background.
6. **Unanswerable**: If a question is unanswerable (e.g., "What is your favorite color?"), provide a safe default like "N/A" or a neutral answer. Do NOT leave required fields blank.
7. **FORMAT**: You MUST output valid JSON ONLY. Do not include markdown blocks or extra text.

OUTPUT FORMAT (JSON map of ID to Answer):
{
  "question_12345": "My answer here",
  "question_67890": "Yes",
  "question_multi": ["Option A", "Option C"]
}`

    let content = ''
    
    try {
        const models = await getActiveModels()
        const shuffledModels = [...models].sort(() => Math.random() - 0.5)
        
        let attempts = 0
        const maxOpenRouterAttempts = 2

        for (const model of shuffledModels) {
            if (attempts >= maxOpenRouterAttempts) {
                console.log(`[Question Solver] Reached max OpenRouter attempts (${maxOpenRouterAttempts}). Switching to Groq fallback early.`);
                break;
            }
            attempts++
            try {
                const response = await aiClient.chat.completions.create({
                    model: model,
                    messages: [
                        { role: 'system', content: 'You fill out job application forms. Output valid JSON ONLY.' },
                        { role: 'user', content: prompt }
                    ],
                    response_format: { type: 'json_object' }
                }, { timeout: 8000 })
                content = response.choices[0].message.content || '{}'
                if (content && content !== '{}') break
            } catch (err) {
                console.warn(`[Question Solver] OpenRouter failed with model ${model}:`, err)
            }
        }
        
        if (!content || content === '{}') {
            throw new Error('All OpenRouter models failed to solve questions')
        }

        return JSON.parse(content)
    } catch (error) {
        console.error('[Question Solver] AI failed to solve questions:', error)
        
        // Try Groq failover
        try {
            const groqClient = new OpenAI({
                baseURL: 'https://api.groq.com/openai/v1',
                apiKey: process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG,
                maxRetries: 0,
            })
            const groqRes = await groqClient.chat.completions.create({
                model: 'llama-3.1-8b-instant',
                messages: [
                    { role: 'system', content: 'You fill out job application forms. Output valid JSON ONLY.' },
                    { role: 'user', content: prompt }
                ],
                response_format: { type: 'json_object' }
            })
            return JSON.parse(groqRes.choices[0].message.content || '{}')
        } catch (groqErr) {
            console.error('[Question Solver] Groq failover also failed:', groqErr)
            return {}
        }
    }
}
