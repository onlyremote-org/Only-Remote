import { aiClient } from './client'
import OpenAI from 'openai'

const openai = aiClient

export async function scanResume(resumeText: string, jobDescription: string) {
    try {
        const completion = await openai.chat.completions.create({
            model: 'openai/gpt-4o-mini',
            messages: [
                {
                    role: 'system',
                    content:
                        'You are an expert ATS (Applicant Tracking System) scanner. Analyze the resume against the job description. Provide a match score (0-100), key missing keywords, and specific improvement suggestions. Return JSON only.',
                },
                {
                    role: 'user',
                    content: `Resume: ${resumeText}\n\nJob Description: ${jobDescription}`,
                },
            ],
            response_format: { type: 'json_object' },
        }, { timeout: 8000 })

        const result = JSON.parse(completion.choices[0].message.content || '{}')
        return result
    } catch (error) {
        console.error('AI Scan Error, trying Groq fallback...', error)
        try {
            const groqKey = process.env.GROQ_AI_BACKUP || process.env.GROQ_API_BLOG
            if (!groqKey) throw new Error('No Groq key available')
            const groqClient = new OpenAI({
                baseURL: 'https://api.groq.com/openai/v1',
                apiKey: groqKey,
                maxRetries: 0,
            })
            const completion = await groqClient.chat.completions.create({
                model: 'llama-3.3-70b-versatile',
                messages: [
                    {
                        role: 'system',
                        content:
                            'You are an expert ATS (Applicant Tracking System) scanner. Analyze the resume against the job description. Provide a match score (0-100), key missing keywords, and specific improvement suggestions. Return JSON only.',
                    },
                    {
                        role: 'user',
                        content: `Resume: ${resumeText}\n\nJob Description: ${jobDescription}`,
                    },
                ],
                response_format: { type: 'json_object' },
            })
            const result = JSON.parse(completion.choices[0].message.content || '{}')
            return result
        } catch (groqError) {
            console.error('AI Scan Groq Fallback also failed:', groqError)
            return null
        }
    }
}
