import OpenAI from 'openai'

const apiKey = process.env.OPENROUTER_API_KEY

if (!apiKey) {
    console.warn('OPENROUTER_API_KEY is not set')
}

export const aiClient = new OpenAI({
    baseURL: 'https://openrouter.ai/api/v1',
    apiKey: apiKey || 'dummy-key-for-build',
    maxRetries: 0, // Disable automatic retries to failover fast to other models/Groq
    defaultHeaders: {
        'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
        'X-Title': 'Only Remote',
    },
})
