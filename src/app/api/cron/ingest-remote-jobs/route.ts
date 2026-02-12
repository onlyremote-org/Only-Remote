import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 7 days (Weekly) to respect the 200 jobs/month limit.
// Limit: 45 jobs per run.
// API: remote-jobs1.p.rapidapi.com

const API_KEY = process.env.REMOTE_JOBS_API_KEY
const API_HOST = 'remote-jobs1.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/jobs`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '45',
            include_company: 'true',
            include_total_count: 'false',
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest Remote Jobs] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest Remote Jobs] API Request Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const data = await response.json()

        // Response format: { total_count: X, data: [ ... ], next_cursor: Y, has_more: Z }
        const jobs = data.data
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Remote Jobs] Unexpected response format (data is not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Remote Jobs] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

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
            external_id: String(job.id), // Ensure string ID
            title: job.title,
            company_name: job.company?.name || 'Unknown Company',
            // Company logo from LinkedIn via API response if available, or company website/favicon fallback?
            // The API returns company object with website/linkedinUrl. No direct logo URL unless we fetch it separately or use a service.
            // Wait, previous example response didn't show logo URL in `company`.
            // User provided example response: "company": { ... "website": ... }
            // API Overview says `include_company=true` includes "full company details".
            // Let's check if there is a logo field. Example doesn't show one explicitly.
            // We'll leave it null for now or try to extract from website favicon if needed later.
            company_logo: null,

            // Location logic
            location: (job.countries && job.countries.length > 0)
                ? job.countries.map((c: string) => c.toUpperCase()).join(', ')
                : 'Remote',

            salary_range: null, // This API doesn't seem to return salary in the example response.

            description: job.description || 'No description available.',
            apply_url: job.url,
            tags: [
                ...(job.categories || []),
                ...(job.employmentTypes || []),
                'Remote Jobs API'
            ].filter(Boolean),
            source: 'remote-jobs-api', // Distinct source
            created_at: new Date().toISOString(),
            is_featured: false,
        }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Remote Jobs] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest Remote Jobs] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
