import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 7 days (Weekly) to respect the 5 requests/month limit.
// Limit: 500 jobs per run.

const API_KEY = process.env.JOB_POSTING_FEED_API_KEY
const API_HOST = 'job-posting-feed-api.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-ats-6m`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '500',
            offset: '0',
            // User provided filter: "Customer Support" OR "Operations" OR "Project Manager" OR "Content Writing" OR "Marketing"
            title_filter: '"Customer Support" OR "Operations" OR "Project Manager" OR "Content Writing" OR "Marketing"',
            // remote: 'true', // The user requested remote jobs.
            // Using ai_work_arrangement_filter for potentially better accuracy if available, but classic 'remote=true' is safer for now based on docs "Set to 'true' to include remote jobs only".
            remote: 'true',
            include_ai: 'true',
            description_type: 'text',
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest Job Feed] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest Job Feed] API Request Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Job Feed] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Job Feed] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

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

        // Transform and Upsert
        const dbJobs = jobs.map((job: any) => ({
            external_id: job.id,
            title: job.title,
            company_name: job.organization,
            company_logo: job.organization_logo || null,
            // Location fallback logic
            location: job.cities_derived && job.cities_derived.length > 0
                ? job.cities_derived.join(', ')
                : (job.countries_derived && job.countries_derived.length > 0 ? job.countries_derived.join(', ') : 'Remote'),

            // Salary logic (checking AI fields first)
            salary_range: job.ai_salary_value
                ? `${job.ai_salary_currency || '$'}${job.ai_salary_value.toLocaleString()} ${job.ai_salary_unittext || ''}`
                : (job.salary_raw ? JSON.stringify(job.salary_raw) : null), // Fallback to raw if complex

            description: job.description_text || 'No description available.',
            apply_url: job.url,
            tags: [
                ...(job.ai_keywords || []).slice(0, 5),
                job.employment_type ? job.employment_type[0] : null,
                'Job Posting Feed'
            ].filter(Boolean),
            source: 'job-posting-feed',
            created_at: new Date().toISOString(),
            is_featured: false,
        }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Job Feed] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest Job Feed] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
