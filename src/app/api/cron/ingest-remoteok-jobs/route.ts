import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days.
// Public API: https://remoteok.com/api

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const url = 'https://remoteok.com/api'
        console.log(`[Ingest RemoteOK] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'User-Agent': 'OnlyRemote/1.0 (https://onlyremote.org)',
            }
        })

        if (!response.ok) {
            console.error(`[Ingest RemoteOK] API Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const data = await response.json()
        const jobs = Array.isArray(data) ? data.filter((item: any) => item.company && item.position) : []

        console.log(`[Ingest RemoteOK] Fetched ${jobs.length} jobs. Inserting into Supabase...`)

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
            external_id: `remoteok-${job.id}`,
            title: job.position,
            company_name: job.company,
            company_logo: job.logo || job.company_logo || null,
            location: job.location || 'Remote',
            salary_range: job.salary_min && job.salary_max ? `$${job.salary_min} - $${job.salary_max}` : null,
            description: job.description || 'No description available.',
            apply_url: job.apply_url || job.url,
            tags: job.tags || [],
            source: 'remoteok',
            created_at: new Date().toISOString(),
            is_featured: false,
        }))

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest RemoteOK] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest RemoteOK] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
