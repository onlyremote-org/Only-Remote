import { aiClient } from './client'
import { getActiveModels } from './models-resolver'
import OpenAI from 'openai'

async function tryGroqFallback(prompt: string): Promise<ResumeAnalysis> {
    const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG
    if (!groqKey) throw new Error('No Groq key available')
    const groq = new OpenAI({ apiKey: groqKey, baseURL: 'https://api.groq.com/openai/v1', maxRetries: 0 })
    const completion = await groq.chat.completions.create({
        model: 'llama-3.3-70b-versatile',
        messages: [
            { role: 'system', content: 'You are a helpful AI assistant that analyzes resumes and outputs JSON.' },
            { role: 'user', content: prompt }
        ],
        response_format: { type: 'json_object' }
    })
    return JSON.parse(completion.choices[0].message.content || '{}') as ResumeAnalysis
}

export interface ResumeAnalysis {
    summary: string
    strengths: string[]
    weaknesses: string[]
    jobMatchScore: number
    recommendations: string[]
}

export async function analyzeResume(resumeText: string, jobDescription?: string): Promise<ResumeAnalysis | null> {
    try {
        const prompt = `
You are an expert technical recruiter and career coach. Analyze the following resume text and provide constructive feedback.
${jobDescription ? `Also compare it against this job description: "${jobDescription}"` : ''}

Resume Text:
"${resumeText.slice(0, 4000)}" // Truncate to avoid token limits if necessary

Provide the output in the following JSON format ONLY:
{
    "summary": "A brief professional summary of the candidate.",
    "strengths": ["List of 3-5 key strengths"],
    "weaknesses": ["List of 3-5 areas for improvement"],
    "jobMatchScore": 0-100 (integer, estimate based on generic remote roles if no JD provided),
    "recommendations": ["List of 3-5 actionable steps to improve the resume"]
}
`

        const activeModels = await getActiveModels()
        // Load Balancer: Shuffle and limit to 2 OpenRouter attempts
        const shuffledModels = [...activeModels].sort(() => Math.random() - 0.5)
        const models = shuffledModels.slice(0, 2)

        let content = ''
        let lastError = null

        for (const model of models) {
            try {
                console.log(`Attempting to analyze resume with model: ${model}`)
                const completion = await aiClient.chat.completions.create({
                    model: model,
                    messages: [
                        { role: 'system', content: 'You are a helpful AI assistant that analyzes resumes and outputs JSON.' },
                        { role: 'user', content: prompt },
                    ],
                    response_format: { type: 'json_object' },
                }, { timeout: 8000 })

                content = completion.choices[0].message.content || ''
                if (content) break // Success
            } catch (error) {
                console.warn(`Failed with model ${model}:`, error)
                lastError = error
                // Continue to next model
            }
        }

        if (!content) {
            console.log('[Resume Analysis] OpenRouter failed. Falling back to Groq...')
            return await tryGroqFallback(prompt)
        }

        const result = JSON.parse(content) as ResumeAnalysis
        return result
    } catch (error) {
        console.error('Error analyzing resume:', error)
        throw error // Propagate error for UI handling
    }
}
