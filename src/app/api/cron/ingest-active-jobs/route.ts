import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days to respect the API limits.
// Limit: 16 jobs per run (Max 250 jobs/month, 25 requests/month).

const ACTIVE_JOBS_API_KEY = process.env.ACTIVE_JOBS_API_KEY
const API_HOST = 'active-jobs-db.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-ats-7d`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '16',
            offset: '0',
            // Default filter for generic ingestion
            title_filter: '"Customer Support" OR "Operations" OR "Project Manager" OR "Content Writing" OR "Marketing"',
            description_type: 'text',
            remote: 'true',
            include_ai: 'true',
            ai_work_arrangement_filter: 'Remote OK,Remote Solely',
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest Active Jobs] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': ACTIVE_JOBS_API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest Active Jobs] API Request Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Active Jobs] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Active Jobs] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

        const cookieStore = await cookies()

        const supabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.SUPABASE_SERVICE_ROLE_KEY!,
            {
                cookies: {
                    getAll() {
                        return cookieStore.getAll()
                    },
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
            external_id: `active-${job.id}`, // Match the ID style from active-jobs.ts
            title: job.title,
            company_name: job.organization,
            company_logo: job.organization_logo || null,
            location: job.location_derived ? (Array.isArray(job.location_derived) ? job.location_derived.map((l: any) => l.city || l.country || '').join(', ') : 'Remote') : 'Remote',
            salary_range: job.ai_salary_value ? `${job.ai_salary_currency || '$'}${job.ai_salary_value.toLocaleString()} ${job.ai_salary_unittext || ''}` : null,
            description: job.description_text || 'No description available.',
            apply_url: job.url,
            tags: [
                ...(job.ai_keywords || []).slice(0, 5),
                job.employment_type ? job.employment_type[0] : null,
                'Active Jobs DB'
            ].filter(Boolean),
            source: 'active-jobs-db',
            created_at: new Date().toISOString(),
            is_featured: false,
        }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Active Jobs] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest Active Jobs] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
