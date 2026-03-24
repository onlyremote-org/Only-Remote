import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days.
// Public GitHub README: https://github.com/jobright-ai/Daily-H1B-Jobs-In-Tech

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const README_URL = 'https://raw.githubusercontent.com/jobright-ai/Daily-H1B-Jobs-In-Tech/master/README.md'
        console.log(`[Ingest H1B] Fetching: ${README_URL}`)

        const response = await fetch(README_URL)
        if (!response.ok) {
            console.error(`[Ingest H1B] API Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const text = await response.text()
        const jobs = []
        const lines = text.split('\n')
        let currentCategory = 'Unknown'

        for (const line of lines) {
            // Detect category headers
            if (line.includes('### Software Engineer')) currentCategory = 'Software Engineer'
            else if (line.includes('### Product Manager')) currentCategory = 'Product Manager'
            else if (line.includes('### Marketing')) currentCategory = 'Marketing'
            else if (line.includes('### Arts & Design')) currentCategory = 'Design'

            // Parse table rows
            if (line.trim().startsWith('|') && !line.includes('---') && !line.includes('Company')) {
                let parts = line.split('|').map(p => p.trim())
                if (parts.length > 0 && parts[0] === '') parts.shift()
                if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()

                if (parts.length >= 6) {
                    const extractLink = (str: string) => {
                        const match = str.match(/\[(.*?)\]\((.*?)\)/)
                        return match ? { text: match[1], url: match[2] } : { text: str, url: '' }
                    }
                    const cleanCompany = (str: string) => str.replace(/\*\*/g, '')

                    const companyData = extractLink(cleanCompany(parts[0]))
                    const titleData = extractLink(parts[1])
                    const location = parts[3]
                    const applyData = extractLink(parts[5])
                    const date = parts[6]

                    const company = companyData.text
                    const title = titleData.text
                    const applyUrl = applyData.url || titleData.url || ''

                    const id = `h1b-${company.replace(/\s+/g, '-').toLowerCase()}-${title.replace(/\s+/g, '-').toLowerCase()}`.replace(/[^a-z0-9-]/g, '')

                    let publishedAt = new Date().toISOString()
                    if (date) {
                        const parsedDate = new Date(date)
                        if (!isNaN(parsedDate.getTime())) {
                            publishedAt = parsedDate.toISOString()
                        }
                    }

                    if (title && company && applyUrl) {
                        jobs.push({
                            external_id: id,
                            title,
                            company_name: company,
                            location,
                            salary_range: null,
                            description: `H-1B sponsored role at ${company}.`,
                            apply_url: applyUrl,
                            tags: ['H1B', currentCategory],
                            source: 'h1b',
                            created_at: new Date().toISOString(),
                            is_featured: false,
                        })
                    }
                }
            }
        }

        console.log(`[Ingest H1B] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

        const cookieStore = await cookies()
        const supabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!,
            {
                cookies: {
                    getAll() { return cookieStore.getAll() },
                    setAll(cookiesToSet) {
                        try {
                            cookiesToSet.forEach(({ name, value, options }) =>
                                cookieStore.set(name, value, options)
                            )
                        } catch { }
                    },
                },
            }
        )

        const { error } = await supabase.from('jobs').upsert(jobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest H1B] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest H1B] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
