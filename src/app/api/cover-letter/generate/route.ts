import { NextResponse } from 'next/server'
import OpenAI from 'openai'
import * as Sentry from '@sentry/nextjs'

export const maxDuration = 60

export async function POST(req: Request) {
    try {
        const { jobTitle, companyName, jobDescription, userName } = await req.json()

        // Check authentication and limits first
        const { createClient } = await import('@/lib/supabase/server')
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()

        let userResumeContext = ''
        if (user) {
            const { checkUsageLimit } = await import('@/lib/limits')
            
            // Parallel Fetch: Get limits AND latest resume simultaneously
            const [limitResult, resumeResult] = await Promise.all([
                checkUsageLimit(user.id, 'cover_letter'),
                supabase
                    .from('resumes')
                    .select('structured_resume')
                    .eq('user_id', user.id)
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .single()
            ])

            if (!limitResult.allowed) {
                return NextResponse.json(
                    { success: false, error: `Limit reached: Upgrade to Pro for unlimited cover letters.` },
                    { status: 403 }
                )
            }

            if (resumeResult.data?.structured_resume) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const r = resumeResult.data.structured_resume as any
                userResumeContext = `
                    CANDIDATE BACKGROND:
                    Work Experience: ${JSON.stringify(r.professional_experience)}
                    Education: ${JSON.stringify(r.education)}
                    Skills: ${JSON.stringify(r.skills)}
                    Projects: ${JSON.stringify(r.projects)}
                    `
            }
        }

        if (!jobTitle || !companyName) {
            return NextResponse.json(
                { success: false, error: 'Missing required fields' },
                { status: 400 }
            )
        }

        const apiKey = process.env.COVER_LETTER_API_KEY || process.env.OPENROUTER_API_KEY

        if (!apiKey) {
            return NextResponse.json(
                { success: false, error: 'Server configuration error: Missing API Key' },
                { status: 500 }
            )
        }

        const openai = new OpenAI({
            baseURL: 'https://openrouter.ai/api/v1',
            apiKey: apiKey,
            defaultHeaders: {
                'HTTP-Referer': 'https://onlyremote.jobs', // Optional
                'X-Title': 'Only Remote', // Optional
            },
        })

        const prompt = `
        Write a professional and persuasive cover letter for the following job application:
        
        CANDIDATE NAME: ${userName || '[Your Name]'}
        ${userResumeContext ? userResumeContext : ''}
        
        JOB DETAILS:
        Job Title: ${jobTitle}
        Company: ${companyName}
        Job Description Snippet: "${jobDescription || ''}"
        
        The cover letter should:
        1. Be addressed to the Hiring Manager.
        2. Express enthusiasm for the role and company.
        3. Highlight relevant skills based on the job title and description.
           ${userResumeContext ? '- CRITICAL: You MUST explicitly mention 2-3 specific experiences or skills from the CANDIDATE BACKGROUND that match the JOB DETAILS. Connect the dots for the hiring manager.' : ''}
        4. Be concise (under 400 words).
        5. Use a professional tone.
        6. Include placeholders like [Your Phone Number] or [Your Email] only if necessary, but try to keep it ready to send.
        
        Output ONLY the body of the letter. Do not include "Subject:" line or markdown formatting like **bold**.
        `

        // Use environment variable if it exists (e.g., "model1:free,model2:free")
        const envModels = process.env.OPENROUTER_MODELS?.split(',').map(m => m.trim())
        
        const models = (envModels && envModels.length > 0) ? envModels : [
            'google/gemma-3-27b:free',                    // Successor to Gemma 2. Newest & Smartest.
            'meta-llama/llama-3.3-70b-instruct:free',     // Most popular, best for "human" writing.
            'nousresearch/hermes-3-405b-instruct:free',   // Massive model for high-quality logic.
            'google/gemma-3-12b:free',                    // Fast & efficient backup.
            'meta-llama/llama-3.2-3b-instruct:free',      // Lightweight "emergency" fallback.
        ]

        // Load Balancer: Shuffle the list to spread rate limit usage across models
        const shuffledModels = [...models].sort(() => Math.random() - 0.5);

        let content = ''
        let lastError = null

        for (const model of shuffledModels) {
            try {
                console.log(`Attempting to generate cover letter with model: ${model}`)
                const completion = await openai.chat.completions.create({
                    model: model,
                    messages: [
                        { role: 'system', content: 'You are an expert career coach and professional copywriter.' },
                        { role: 'user', content: prompt },
                    ],
                }, { timeout: 15000 }) // 15s timeout - better to fail fast than make user wait 60s for a hung model

                content = completion.choices[0]?.message?.content || ''
                if (content) break // Success
            } catch (error) {
                console.warn(`Failed with model ${model}:`, error)
                
                // Only alert Sentry if it's a structural error (like 400 Invalid ID)
                // We ignore 429 (Rate Limits) to avoid spamming your dashboard.
                const isInvalidModel = String(error).includes('400') || String(error).includes('not a valid model');
                if (isInvalidModel) {
                    Sentry.captureException(error, {
                        extra: { model, context: 'Cover Letter Generation' }
                    });
                }
                
                lastError = error
                // Continue to next model
            }
        }

        if (!content) {
            console.log('All OpenRouter models failed. Switching to Failover Engine (Groq)...')
            try {
                content = await tryGroqDirectCoverLetter(prompt);
            } catch (groqError) {
                console.error('Groq Failover also failed:', groqError)
                Sentry.captureException(groqError, { extra: { context: 'Cover Letter Groq Failover' } });
                throw lastError || new Error(`Cover letter generation failed across all providers. Last error: ${groqError instanceof Error ? groqError.message : String(groqError)}`)
            }
        }

        // Increment usage if successful
        // Increment usage if successful
        if (content && user) {
            const { incrementUsage } = await import('@/lib/limits')
            await incrementUsage(user.id, 'cover_letter')
        }

        return NextResponse.json({ success: true, coverLetter: content })
    } catch (error) {
        console.error('Cover letter generation error:', error)
        return NextResponse.json(
            {
                success: false,
                error: error instanceof Error ? error.message : 'Failed to generate cover letter',
                details: String(error)
            },
            { status: 500 }
        )
    }
}

async function tryGroqDirectCoverLetter(prompt: string): Promise<string> {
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
            console.log(`Attempting Groq fallback with model: ${model}`);
            const completion = await groqClient.chat.completions.create({
                model: model,
                messages: [
                    { role: 'system', content: 'You are an expert career coach and professional copywriter.' },
                    { role: 'user', content: prompt },
                ],
            });

            const content = completion.choices[0]?.message?.content || '';
            if (content) {
                console.log(`Groq Fallback Success with ${model}`);
                return content;
            }
        } catch (error) {
            console.warn(`Groq model ${model} failed:`, error);
            lastError = error;
        }
    }

    throw lastError || new Error("All Groq fallback models failed.");
}
