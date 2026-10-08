import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days.
// Public API: https://remotive.com/api/remote-jobs

export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const url = 'https://remotive.com/api/remote-jobs?limit=100'
        console.log(`[Ingest Remotive] Fetching: ${url}`)

        const response = await fetch(url)
        if (!response.ok) {
            console.error(`[Ingest Remotive] API Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const data = await response.json()
        const jobs = data.jobs || []

        console.log(`[Ingest Remotive] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

        const supabase = createAdminClient()

        // Transform and Upsert
        const dbJobs = jobs.map((job: any) => ({
            external_id: `remotive-${job.id}`,
            title: job.title,
            company_name: job.company_name,
            company_logo: job.company_logo_url || null,
            location: job.candidate_required_location || 'Remote',
            salary_range: job.salary || null,
            description: job.description || 'No description available.',
            apply_url: job.url,
            tags: job.tags || [],
            source: 'remotive',
            created_at: new Date().toISOString(),
            is_featured: false,
        }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Remotive] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest Remotive] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
