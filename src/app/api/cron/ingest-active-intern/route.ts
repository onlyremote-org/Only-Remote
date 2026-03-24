import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days to respect the API limits.
// Limit: 50 jobs per run.

const API_KEY = process.env.ACTIVE_INTERN_API_KEY
const API_HOST = 'internships-api.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-ats-7d`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '50',
            offset: '0',
            remote: 'true',
            description_type: 'text',
            include_ai: 'true',
            ai_work_arrangement_filter: 'Remote OK,Remote Solely',
            location_filter: 'United States'
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest Active Interns] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest Active Interns] API Request Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Active Interns] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Active Interns] Fetched ${jobs.length} jobs. Filtering and inserting...`)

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

        // Filter and Transform
        const dbJobs = jobs
            .filter((job: any) => {
                const isWorkday = (job.source && job.source.toLowerCase().includes('workday')) ||
                                  (job.url && job.url.includes('myworkdayjobs.com'))
                return !isWorkday
            })
            .map((job: any) => ({
                external_id: `active-intern-${job.id}`,
                title: job.title,
                company_name: job.organization,
                company_logo: job.organization_logo || null,
                location: job.location_derived?.[0] || 'Remote',
                salary_range: job.ai_salary_value ? `${job.ai_salary_currency || '$'}${job.ai_salary_value.toLocaleString()} ${job.ai_salary_unittext || ''}` : null,
                description: job.description_text || 'No description available.',
                apply_url: job.url,
                tags: [...(job.employment_type || []), 'Internship', 'Active Interns'],
                source: 'active-intern',
                created_at: new Date().toISOString(),
                is_featured: false,
            }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Active Interns] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: dbJobs.length })
    } catch (error) {
        console.error('[Ingest Active Interns] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
