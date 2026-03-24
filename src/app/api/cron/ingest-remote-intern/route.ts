import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days to respect the API limits.
// Limit: 13 jobs per run (Max 200 jobs/month, 20 requests/month).

const API_KEY = process.env.REMOTE_JOB_INTERN_API_KEY
const API_HOST = 'remote-jobs1.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/jobs`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '13',
            include_total_count: 'false',
            include_company: 'true',
            country: 'us',
            employment_type: 'internship'
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest Remote Interns] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest Remote Interns] API Request Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const data = await response.json()
        const jobs = data.data
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Remote Interns] Unexpected response format (data is not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Remote Interns] Fetched ${jobs.length} jobs. Filtering and inserting...`)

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
            .filter((j: any) => {
                const isSmartRecruiters = j.url?.includes('smartrecruiters') || 
                                          j.company?.name?.toLowerCase().includes('smartrecruiters')
                return !isSmartRecruiters
            })
            .map((job: any) => ({
                external_id: `intern-${job.id}`,
                title: job.title,
                company_name: job.company?.name || 'Unknown',
                company_logo: job.company?.logo || null,
                location: [...(job.locationTypes || []), ...(job.countries || [])].join(', ') || 'Remote',
                salary_range: null,
                description: job.description || 'No description available.',
                apply_url: job.url,
                tags: [...(job.categories || []), 'Internship'],
                source: 'remote-intern',
                created_at: new Date().toISOString(),
                is_featured: false,
            }))

        console.log(`[Ingest Remote Interns] Inserting ${dbJobs.length} unique jobs into Supabase...`)

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Remote Interns] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: dbJobs.length })
    } catch (error) {
        console.error('[Ingest Remote Interns] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
