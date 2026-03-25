import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days to respect the API limits.
// Limit: 50 jobs per run.

const API_KEY = process.env.YCOMBINATOR_API_KEY
const API_HOST = 'free-y-combinator-jobs-api.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-jb-7d`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '50',
            offset: '0',
            remote: 'true',
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest YC Jobs] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest YC Jobs] API Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Ingest YC Jobs] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest YC Jobs] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

        const supabase = createAdminClient()

        // Transform and Upsert
        const dbJobs = jobs.map((job: any) => ({
            external_id: `yc-${job.id}`,
            title: job.title,
            company_name: job.organization,
            company_logo: job.organization_logo || null,
            location: job.locations_derived?.[0] || job.job_location || job.location || 'Remote',
            salary_range: null,
            description: job.description_text || 'No description available.',
            apply_url: job.url,
            tags: ['Startup', 'YCombinator', ...(job.employment_type || [])],
            source: 'ycombinator',
            created_at: new Date().toISOString(),
            is_featured: false,
        }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest YC Jobs] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest YC Jobs] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
