import { NextResponse } from 'next/server'
import { revalidatePath } from 'next/cache'
import OpenAI from 'openai'
import { createAdminClient } from '@/lib/supabase/admin'
import { getActiveModels, getActiveGroqModels, LOCAL_OLLAMA_BASE_URL, FALLBACK_OLLAMA_MODELS } from '@/lib/ai/models-resolver'
import { classifyAIError, recordModelOutcomes, type RecordOutcomeInput } from '@/lib/ai/model-stats'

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

        // 1. Determine which topic to write (least-recently-used rotation — never repeats the same post!)
        const { data: existingPosts } = await supabase
            .from('posts')
            .select('title, featured_image, published_at')
            .order('published_at', { ascending: false })

        const postsList = existingPosts || []
        const existingTitles = new Set(postsList.map(p => p.title))
        const recentTitles = postsList.slice(0, 20).map(p => p.title)

        let selectedTopic = forceTopicIndex
            ? BLOG_TOPICS[parseInt(forceTopicIndex, 10) % BLOG_TOPICS.length]
            : BLOG_TOPICS.find(topic => !existingTitles.has(topic.title))

        let isRepeatCycle = false
        if (!selectedTopic) {
            isRepeatCycle = true
            // Pick the topic whose latest post is oldest (least-recently-used)
            let oldestTime = Infinity
            let lruTopic = BLOG_TOPICS[postsList.length % BLOG_TOPICS.length]
            for (const topic of BLOG_TOPICS) {
                const match = postsList.find(p =>
                    p.title === topic.title || p.title.toLowerCase().includes(topic.category.toLowerCase())
                )
                const ts = match?.published_at ? new Date(match.published_at).getTime() : 0
                if (ts < oldestTime) {
                    oldestTime = ts
                    lruTopic = topic
                }
            }
            selectedTopic = lruTopic
            console.log(`All base topics covered. Repeat cycle using least-recently-used topic: ${selectedTopic.title}`)
        }

        const titleInstruction = isRepeatCycle
            ? `\n\nIMPORTANT: On the VERY FIRST line of your response, output a brand-new, compelling, unique headline in this exact format:\nTITLE: <Your New Unique Title Here>\nThen leave a blank line and start the article body (do NOT repeat the title inside the body).\nDo NOT reuse or closely mimic any of these existing titles:\n${recentTitles.map(t => `- ${t}`).join('\n')}`
            : ''

        const userPrompt = `${selectedTopic.prompt}${titleInstruction}`

        // Shared blog prompt
        const blogSystemPrompt = `You are the Lead Career Strategist for onlyremote.org. 
                    Your goal is to write a helpful, authoritative, deep-dive article between 1200 and 1800 words.
                    
                    BRANDING GUIDELINES:
                    1. Highlight how onlyremote.org helps job seekers stand out with curated, verified remote-first listings.
                    2. When comparing general job boards (LinkedIn, Indeed, WeWorkRemotely) or AI tools (ChatGPT, Claude), note objectively why a focused platform like onlyremote.org saves time and improves match quality.
                    3. Naturally reference onlyremote.org's features, curation, and community at least 4–6 times throughout the article.
                    4. End with a clear, compelling call to action inviting readers to explore onlyremote.org.
                    5. DOMAIN ONLY: Always write the platform name as "onlyremote.org" (lowercase, with the .org suffix).
                    
                    FORMATTING RULES (STRICT):
                    1. Use deep Markdown structure (## H2 and ### H3).
                    2. Use **bold** for key terms, strategies, and takeaways.
                    3. Use frequent bulleted lists and numbered steps for readability.
                    4. Use blockquotes (>) for "Expert Strategy" or "onlyremote.org Pro-Tips".
                    5. Format with short, punchy paragraphs.
                    
                    Do NOT include the title in the body${isRepeatCycle ? ' (only on the first TITLE: line)' : ''}.`

        let content: string | null = null
        let lastError: any = null
        const outcomes: RecordOutcomeInput[] = []

        // 1. PRIMARY: OpenRouter (saves Groq quota for real-time Cover Letter & Resume users)
        const openRouterKey = process.env.OPENROUTER_API_KEY
        if (openRouterKey) {
            const orClient = new OpenAI({
                baseURL: 'https://openrouter.ai/api/v1',
                apiKey: openRouterKey,
                maxRetries: 0,
                defaultHeaders: {
                    'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'https://onlyremote.org',
                    'X-Title': 'Only Remote',
                },
            })

            const orModels = await getActiveModels()
            for (const model of orModels) {
                const t0 = Date.now()
                try {
                    console.log(`Generating blog post via OpenRouter (${model}) for topic: ${selectedTopic.title}`)
                    const completion = await orClient.chat.completions.create({
                        model,
                        messages: [
                            { role: 'system', content: blogSystemPrompt },
                            { role: 'user', content: userPrompt },
                        ],
                        temperature: 0.7,
                    }, { timeout: 20_000, signal: AbortSignal.timeout(20_000) })

                    const candidateContent = completion.choices[0]?.message?.content?.trim() || ''
                    const latencyMs = Date.now() - t0
                    if (candidateContent.length >= 300) {
                        content = candidateContent
                        outcomes.push({ provider: 'openrouter', model, ok: true, latencyMs })
                        break
                    }
                    outcomes.push({ provider: 'openrouter', model, ok: false, latencyMs, errorKind: 'refusal', errorMessage: `Too short (${candidateContent.length} chars)` })
                    console.warn(`Blog generation with OpenRouter model ${model} returned too short / refusal (${candidateContent.length} chars)`)
                    lastError = new Error(`OpenRouter model ${model} returned insufficient content (${candidateContent.length} chars)`)
                } catch (err: any) {
                    const errMsg = err?.message || String(err)
                    outcomes.push({ provider: 'openrouter', model, ok: false, latencyMs: Date.now() - t0, errorKind: classifyAIError(err), errorMessage: errMsg })
                    console.warn(`Blog generation failed with OpenRouter model ${model}:`, errMsg)
                    lastError = err
                }
            }
        }

        // 2. SECONDARY: Groq (fallback if OpenRouter is rate-limited or unavailable)
        const groqKey = process.env.GROQ_API_BLOG || process.env.GROQ_AI_BACKUP
        if (!content && groqKey) {
            const groqClient = new OpenAI({
                baseURL: 'https://api.groq.com/openai/v1',
                apiKey: groqKey,
                maxRetries: 0,
            })

            const groqModels = await getActiveGroqModels()
            for (const model of groqModels) {
                const t0 = Date.now()
                try {
                    console.log(`Generating blog post via Groq fallback (${model}) for topic: ${selectedTopic.title}`)
                    const completion = await groqClient.chat.completions.create({
                        model,
                        messages: [
                            { role: 'system', content: blogSystemPrompt },
                            { role: 'user', content: userPrompt },
                        ],
                        temperature: 0.7,
                    }, { timeout: 45_000, signal: AbortSignal.timeout(45_000) })

                    const candidateContent = completion.choices[0]?.message?.content?.trim() || ''
                    const latencyMs = Date.now() - t0
                    if (candidateContent.length >= 300) {
                        content = candidateContent
                        outcomes.push({ provider: 'groq', model, ok: true, latencyMs })
                        break
                    }
                    outcomes.push({ provider: 'groq', model, ok: false, latencyMs, errorKind: 'refusal', errorMessage: `Too short (${candidateContent.length} chars)` })
                    console.warn(`Blog generation with Groq model ${model} returned too short / refusal (${candidateContent.length} chars):`, candidateContent.slice(0, 120))
                    lastError = new Error(`Groq model ${model} returned insufficient content (${candidateContent.length} chars)`)
                } catch (err: any) {
                    const errMsg = err?.message || String(err)
                    outcomes.push({ provider: 'groq', model, ok: false, latencyMs: Date.now() - t0, errorKind: classifyAIError(err), errorMessage: errMsg })
                    console.warn(`Blog generation failed with Groq model ${model}:`, errMsg)
                    lastError = err
                }
            }
        }

        // 3. TERTIARY: Private Local Ollama API if OpenRouter & Groq failed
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
                const t0 = Date.now()
                try {
                    console.log(`Generating blog post via Local Ollama fallback (${model}) for topic: ${selectedTopic.title}`)
                    const completion = await ollamaClient.chat.completions.create({
                        model,
                        messages: [
                            {
                                role: 'system',
                                content: `You are the Lead Career Strategist for onlyremote.org. Write a detailed, authoritative article between 1200 and 1800 words in Markdown (## H2, ### H3, **bold**, bulleted lists, blockquotes >). Always write the platform name as "onlyremote.org". Do NOT include the title in the body.`
                            },
                            { role: 'user', content: userPrompt }
                        ],
                        reasoning_effort: 'none',
                        temperature: 0.7,
                        max_tokens: 4500,
                    } as any, { timeout: 120000, signal: AbortSignal.timeout(120_000) })

                    const candidateContent = completion.choices[0]?.message?.content?.trim() || ''
                    const latencyMs = Date.now() - t0
                    if (candidateContent.length >= 300) {
                        content = candidateContent
                        outcomes.push({ provider: 'ollama', model, ok: true, latencyMs })
                        break
                    }
                    outcomes.push({ provider: 'ollama', model, ok: false, latencyMs, errorKind: 'refusal', errorMessage: `Too short (${candidateContent.length} chars)` })
                    lastError = new Error(`Local Ollama model ${model} returned insufficient content (${candidateContent.length} chars)`)
                } catch (err: any) {
                    const errMsg = err?.message || String(err)
                    outcomes.push({ provider: 'ollama', model, ok: false, latencyMs: Date.now() - t0, errorKind: classifyAIError(err), errorMessage: errMsg })
                    console.warn(`Blog generation failed with Local Ollama model ${model}:`, errMsg)
                    lastError = err
                }
            }
        }

        void recordModelOutcomes(outcomes)
        if (!content) throw lastError || new Error('AI failed to generate content across all providers')

        // 4. Extract fresh unique title (if repeat cycle) + clean body
        let finalTitle = selectedTopic.title
        let finalContent = content.trim()
        const titleLineMatch = finalContent.match(/^TITLE:\s*(.+)\r?\n+/)
        if (titleLineMatch) {
            const candidateTitle = titleLineMatch[1].trim().replace(/^["']|["']$/g, '')
            if (candidateTitle.length >= 12 && !existingTitles.has(candidateTitle)) {
                finalTitle = candidateTitle
            }
            finalContent = finalContent.slice(titleLineMatch[0].length).trim()
        }
        // Guarantee uniqueness even if model omitted/duplicated the TITLE: line
        if (existingTitles.has(finalTitle)) {
            const monthYear = new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' })
            finalTitle = `${selectedTopic.title} (${monthYear} Edition)`
            if (existingTitles.has(finalTitle)) {
                finalTitle = `${selectedTopic.title} — ${new Date().toISOString().slice(0, 10)}`
            }
        }

        const slug = finalTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
        const firstParagraph = finalContent
            .split('\n')
            .map(p => p.trim())
            .find(p => p.length > 50 && !p.startsWith('#'))
        const excerpt = (firstParagraph || finalContent).substring(0, 160).trim() + '...'

        // 5. Unique Rotating Thumbnail Image (pick least-recently-used Unsplash photo)
        const imagePool = [
            "1586282391129-76a6dfc2024c",
            "1677442136019-21780ecad995",
            "1522202176988-66273c2fd55f",
            "1542744094-24638eff58bb",
            "1450101499163-c8848c66ca85",
            "1551288049-bbbda536339a",
            "1485871981521-5b1fd3805eee",
            "1526467506671-ac846f90656a",
            "1498050108023-c5249f4df085",
            "1501504905252-473c47e087f8",
            "1519389950473-47ba0277781c",
            "1499750310107-5fef28a66643",
            "1517245386807-bb43f82c33c4",
            "1521737604893-d14cc237f11d",
            "1531403009284-440f080d1e12",
            "1553877522-43269d4ea984",
            "1460925895917-afdab827c52f",
            "1504384308090-c894fdcc538d",
        ]

        const toUnsplashUrl = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&q=80&w=1200`
        const usedImagesNewestFirst = postsList.map(p => p.featured_image).filter(Boolean)
        const unusedIds = imagePool.filter(id => !usedImagesNewestFirst.includes(toUnsplashUrl(id)))

        let chosenId = selectedTopic.unsplashId
        if (!isRepeatCycle && !usedImagesNewestFirst.includes(toUnsplashUrl(selectedTopic.unsplashId))) {
            chosenId = selectedTopic.unsplashId
        } else if (unusedIds.length > 0) {
            chosenId = unusedIds[0]
        } else {
            // All pool images used: pick the one used longest ago
            let oldestImgIdx = -1
            for (const id of imagePool) {
                const idx = usedImagesNewestFirst.indexOf(toUnsplashUrl(id))
                if (idx > oldestImgIdx) {
                    oldestImgIdx = idx
                    chosenId = id
                }
            }
        }
        const featuredImage = toUnsplashUrl(chosenId)

        // 6. Save to database
        const { data, error: insertError } = await supabase.from('posts').insert({
            title: finalTitle,
            slug: `${slug}-${Date.now().toString().slice(-4)}`,
            content: finalContent,
            excerpt: excerpt,
            category: selectedTopic.category,
            tags: selectedTopic.tags,
            reading_time: Math.ceil(finalContent.split(' ').length / 225),
            meta_title: `${finalTitle} | OnlyRemote Blog`,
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
