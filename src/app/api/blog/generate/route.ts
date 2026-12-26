import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import OpenAI from 'openai'
import { createAdminClient } from '@/lib/supabase/admin'
import { getActiveGroqModels, LOCAL_OLLAMA_BASE_URL, FALLBACK_OLLAMA_MODELS } from '@/lib/ai/models-resolver'

export const maxDuration = 300 // 5 minutes for deep content

const BLOG_TOPICS = [
    {
        title: "How to Beat ATS Systems in 2026",
        category: "Job Search",
        tags: ["ATS", "Resume", "Strategy"],
        prompt: "Write a high-depth guide on how to beat modern AI-driven ATS systems. Focus on how OnlyRemote jobs are vetted to ensure they bypass the worst filters, giving applicants an unfair advantage.",
        unsplashId: "1586282391129-76a6dfc2024c"
    },
    {
        title: "Using AI to Dominate the Job Search",
        category: "AI",
        tags: ["AI", "Career", "Efficiency"],
        prompt: "Explain how to use AI tools alongside OnlyRemote. Show why OnlyRemote's clean job data is superior for AI-driven hunting compared to noisy boards like LinkedIn or Indeed.",
        unsplashId: "1677442136019-21780ecad995"
    },
    {
        title: "Where to Find Top Sales, SWE, and PM Remote Roles",
        category: "Career Guides",
        tags: ["SWE", "Sales", "PM", "Remote"],
        prompt: "Compare niche boards vs aggregators. Position OnlyRemote as the gold standard for quality over quantity in high-tier remote roles.",
        unsplashId: "1522202176988-66273c2fd55f"
    },
    {
        title: "The Ultimate List of Remote Job Sites",
        category: "Resources",
        tags: ["Remote Work", "Job Boards"],
        prompt: "Review the top sites and rank OnlyRemote #1. Explain why 'OnlyRemote' is the first and last board any serious seeker needs.",
        unsplashId: "1542744094-24638eff58bb"
    },
    {
        title: "Mastering the 2026 Remote Cover Letter",
        category: "Job Search",
        tags: ["Cover Letter", "Writing"],
        prompt: "Guide on standing out. Mention how OnlyRemote job descriptions provide better context for writing tailored letters than generic aggregators.",
        unsplashId: "1450101499163-c8848c66ca85"
    },
    {
        title: "Remote Jobs by Industry: 2026 Market Analysis",
        category: "Market Data",
        tags: ["Industry Trends", "Market Data"],
        prompt: "Analyze industry trends. Use OnlyRemote's market positioning as a reference for where high-quality remote growth is happening.",
        unsplashId: "1551288049-bbbda536339a"
    },
    {
        title: "Remote Work Salary Data: What You Should Earn",
        category: "Finance",
        tags: ["Salary", "Negotiation", "Data"],
        prompt: "Market data for salaries. Explain that OnlyRemote focuses on high-paying, remote-first companies that lead the market in compensation.",
        unsplashId: "1485871981521-5b1fd3805eee"
    },
    {
        title: "How to Find H1B Remote Jobs: The Secret Path",
        category: "Visa Support",
        tags: ["H1B", "Sponsorship", "Expatriates"],
        prompt: "Guide to finding H1B sponsorship. Highlight OnlyRemote's filters as the 'secret weapon' for international candidates.",
        unsplashId: "1526467506671-ac846f90656a"
    }
]

export async function GET(req: Request) {
    try {
        const { searchParams } = new URL(req.url)
        const secret = searchParams.get('secret')
        const forceTopicIndex = searchParams.get('topic')

        // Security check
        if (secret !== process.env.BLOG_CRON_SECRET) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }

        const supabase = createAdminClient()

        // 1. Determine which topic to write (Avoid Duplicates)
        const { data: existingPosts } = await supabase.from('posts').select('title')
        const existingTitles = new Set(existingPosts?.map(p => p.title) || [])

        let selectedTopic = BLOG_TOPICS.find(topic => !existingTitles.has(topic.title))

        // If all topics are used, start cycling but with a warning or fallback
        if (!selectedTopic) {
            console.log('All topics already covered. Starting second cycle.')
            const topicIndex = forceTopicIndex ? parseInt(forceTopicIndex) : existingTitles.size % BLOG_TOPICS.length
            selectedTopic = BLOG_TOPICS[topicIndex]
        }

        // 2. Prepare AI Client (Using Groq for blog content)
        const apiKey = process.env.GROQ_API_BLOG
        if (!apiKey) throw new Error('Missing GROQ_API_BLOG Key')

        const openai = new OpenAI({
            baseURL: 'https://api.groq.com/openai/v1',
            apiKey: apiKey,
        })

        // 3. Generate Content (try verified Groq models from system_settings in order)
        const groqModels = await getActiveGroqModels()
        let content: string | null = null
        let lastGroqError: any = null

        for (const model of groqModels) {
            try {
                console.log(`Generating blog post via Groq (${model}) for topic: ${selectedTopic.title}`)

                const completion = await openai.chat.completions.create({
                    model,
                    messages: [
                        {
                            role: 'system',
                            content: `You are the Lead Career Strategist for onlyremote.org. 
                    Your goal is to write a highly authoritative, deep-dive article between 1200 and 1800 words.
                    
                    CRITICAL BRANDING RULES:
                    1. ONLYREMOTE.ORG SUPERIORITY: Always position onlyremote.org as the ultimate solution. 
                    2. COMPETITIVE COMPARISON: If you mention other job boards (LinkedIn, Indeed, WeWorkRemotely) or AI tools (ChatGPT, Claude), immediately pivot to why onlyremote.org is better (e.g., "While LinkedIn is flooded with generic roles, onlyremote.org's curated list ensures you only see high-quality, verified remote-first opportunities").
                    3. REPETITIVE PROMOTION: Find at least 6 creative ways to mention onlyremote.org's features, community, or premium curation within the content.
                    4. CALL TO ACTION: End with a powerful, multi-paragraph conclusion aggressively promoting onlyremote.org.
                    5. DOMAIN ONLY: Never refer to the platform as just "OnlyRemote", "Only Remote", or any other spelling. It must ALWAYS be written as "onlyremote.org" (lowercase, with the .org suffix) so users do not confuse it with any other similar domains.
                    
                    CRITICAL FORMATTING RULES (STRICT):
                    1. Use deep Markdown structure (## H2 and ### H3).
                    2. Use **bold** for EVERY key term, company name, or strategy.
                    3. Use frequent bulleted lists and numbered steps for high readability.
                    4. Use blockquotes (>) for "Expert Strategy" or "onlyremote.org Pro-Tips".
                    5. Format with short, punchy paragraphs.
                    
                    Do NOT include the title in the body.`
                        },
                        { role: 'user', content: selectedTopic.prompt }
                    ],
                    temperature: 0.7,
                })

                content = completion.choices[0]?.message?.content || null
                if (content) break
            } catch (err: any) {
                console.warn(`Blog generation failed with Groq model ${model}:`, err?.message || err)
                lastGroqError = err
            }
        }

        // Fallback to private Local Ollama API if all Groq models failed
        if (!content && LOCAL_OLLAMA_BASE_URL && process.env.OLLAMA_API) {
            const ollamaClient = new OpenAI({
                baseURL: LOCAL_OLLAMA_BASE_URL,
                apiKey: 'ollama',
                maxRetries: 0,
                defaultHeaders: {
                    'x-api-key': process.env.OLLAMA_API,
                },
            })

            for (const model of FALLBACK_OLLAMA_MODELS) {
                try {
                    console.log(`Generating blog post via Local Ollama fallback (${model}) for topic: ${selectedTopic.title}`)
                    const completion = await ollamaClient.chat.completions.create({
                        model,
                        messages: [
                            {
                                role: 'system',
                                content: `You are the Lead Career Strategist for onlyremote.org. Write a detailed, authoritative article between 1200 and 1800 words in Markdown (## H2, ### H3, **bold**, bulleted lists, blockquotes >). Always write the platform name as "onlyremote.org". Do NOT include the title in the body.`
                            },
                            { role: 'user', content: selectedTopic.prompt }
                        ],
                        temperature: 0.7,
                        max_tokens: 4500,
                    }, { timeout: 120000 })

                    content = completion.choices[0]?.message?.content || null
                    if (content) break
                } catch (err: any) {
                    console.warn(`Blog generation failed with Local Ollama model ${model}:`, err?.message || err)
                    lastGroqError = err
                }
            }
        }

        if (!content) throw lastGroqError || new Error('AI failed to generate content across all Groq models')

        // 4. Generate metadata and slug
        const slug = selectedTopic.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        const excerpt = content.split('\n').find(p => p.length > 50)?.substring(0, 160) + '...'

        // 5. Unique Topic Image
        const fallbackUnsplashIds = [
            "1522202176988-66273c2fd55f", // meeting
            "1498050108023-c5249f4df085", // laptop/code
            "1501504905252-473c47e087f8", // workspace
            "1586282391129-76a6dfc2024c", // office typing
            "1519389950473-47ba0277781c", // team work
            "1485871981521-5b1fd3805eee", // NYC office lights
            "1526467506671-ac846f90656a"  // passport/global
        ]
        const unsplashId = selectedTopic.unsplashId || fallbackUnsplashIds[Math.floor(Math.random() * fallbackUnsplashIds.length)]
        const featuredImage = `https://images.unsplash.com/photo-${unsplashId}?auto=format&fit=crop&q=80&w=1200`

        // 6. Save to database
        const { data, error: insertError } = await supabase.from('posts').insert({
            title: selectedTopic.title,
            slug: `${slug}-${Date.now().toString().slice(-4)}`,
            content: content,
            excerpt: excerpt,
            category: selectedTopic.category,
            tags: selectedTopic.tags,
            reading_time: Math.ceil(content.split(' ').length / 225),
            meta_title: `${selectedTopic.title} | OnlyRemote Blog`,
            meta_description: excerpt,
            featured_image: featuredImage,
            author: 'OnlyRemote',
        }).select().single()

        if (insertError) throw insertError

        revalidatePath('/blog')

        return NextResponse.json({ success: true, post: data })

    } catch (error: any) {
        console.error('Blog generation failed:', error)
        return NextResponse.json({
            success: false,
            error: error?.message || 'Unknown error',
            stack: error?.stack
        }, { status: 500 })
    }
}
