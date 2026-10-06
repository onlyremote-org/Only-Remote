import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

// CRON JOB: Ingest from ATS-job ("Career Site Jobs and Hiring Signals API")
// Quota: 100 requests / month (Basic plan).
// Strategy: Run daily with 3 pages (3 requests/day = 90 requests/month), fetching up to 300 jobs/day.

const API_KEY = process.env.ATS_JOB_API_KEY
const API_HOST = 'career-site-jobs-and-hiring-signals-api.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/v1/jobs`

export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
    const authHeader = req.headers.get('Authorization')
    if (process.env.CRON_JOB_ACTIVE_DB && authHeader !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const { searchParams } = new URL(req.url)
        // Default to 3 pages (3 requests) per run to safely budget 90 reqs/month (out of 100 limit)
        // Pass ?pages=1 for testing
        const maxPages = parseInt(searchParams.get('pages') || '3', 10)
        const limitParam = searchParams.get('limit') || '100'

        let cursor: string | null = null
        let allJobs: any[] = []
        let requestsMade = 0

        for (let page = 0; page < maxPages; page++) {
            const queryParams = new URLSearchParams({
                posted_since: '7d',
                location: 'remote',
                remote: 'true',
                include_description: 'true',
                limit: limitParam,
            })

            if (cursor) {
                queryParams.append('cursor', cursor)
            }

            const url = `${BASE_URL}?${queryParams.toString()}`
            console.log(`[Ingest ATS-job] Fetching page ${page + 1}/${maxPages}: ${url}`)

            const response = await fetch(url, {
                headers: {
                    'x-rapidapi-key': API_KEY || '',
                    'x-rapidapi-host': API_HOST,
                },
            })

            requestsMade++

            if (!response.ok) {
                console.error(`[Ingest ATS-job] API Failed at page ${page + 1}: ${response.status} ${response.statusText}`)
                const errText = await response.text()
                console.error(`[Ingest ATS-job] Error response: ${errText}`)
                if (page === 0) {
                    return NextResponse.json({ 
                        error: 'Upstream API Failed', 
                        status: response.status, 
                        details: errText 
                    }, { status: 502 })
                }
                break
            }

            const json = await response.json()
            const jobs = json.data

            if (!Array.isArray(jobs) || jobs.length === 0) {
                console.log(`[Ingest ATS-job] No more jobs returned at page ${page + 1}.`)
                break
            }

            allJobs.push(...jobs)
            console.log(`[Ingest ATS-job] Page ${page + 1} returned ${jobs.length} jobs. Total accumulated: ${allJobs.length}`)

            cursor = json.next_cursor
            if (!cursor) {
                console.log('[Ingest ATS-job] Reached end of cursor feed.')
                break
            }
        }

        if (allJobs.length === 0) {
            return NextResponse.json({
                message: 'No jobs found to ingest.',
                requests_made: requestsMade
            })
        }

        const supabase = createAdminClient()

        // Format and map jobs to Supabase schema
        const dbJobs = allJobs.map((job: any) => {
            // Salary formatting
            let salary_range: string | null = null
            if (job.salary) {
                const currency = job.salary.currency || '$'
                const interval = job.salary.interval ? ` / ${job.salary.interval}` : ''
                if (job.salary.min && job.salary.max) {
                    salary_range = `${currency}${job.salary.min.toLocaleString()} - ${currency}${job.salary.max.toLocaleString()}${interval}`
                } else if (job.salary.min) {
                    salary_range = `From ${currency}${job.salary.min.toLocaleString()}${interval}`
                } else if (job.salary.yearlyMin) {
                    salary_range = `From ${currency}${job.salary.yearlyMin.toLocaleString()} / year`
                }
            }

            // Location formatting
            const location = job.location || (job.locations && job.locations.length > 0 ? job.locations.join(', ') : 'Remote')

            // Clean tags without API source name
            const tags = [
                job.function,
                job.seniority,
                job.ats ? `ATS: ${job.ats}` : null,
                'Remote'
            ].filter(Boolean)

            return {
                external_id: job.id,
                title: job.title,
                company_name: job.company,
                company_logo: null,
                location: location,
                salary_range: salary_range,
                description: job.description || job.description_text || 'No description available.',
                apply_url: job.applyUrl || job.jobUrl,
                tags: tags,
                source: 'ATS-job',
                created_at: job.postedAt || new Date().toISOString(),
                is_featured: false,
            }
        })

        // Upsert in batches of 100 to avoid payload size errors
        const BATCH_SIZE = 100
        let totalUpserted = 0

        for (let i = 0; i < dbJobs.length; i += BATCH_SIZE) {
            const batch = dbJobs.slice(i, i + BATCH_SIZE)
            const { error } = await supabase.from('jobs').upsert(batch, {
                onConflict: 'external_id',
                ignoreDuplicates: false,
            })

            if (error) {
                console.error(`[Ingest ATS-job] Supabase Upsert Error on batch ${i}:`, error)
                return NextResponse.json({
                    error: 'Database Write Failed',
                    details: error.message,
                    partial_upserted: totalUpserted,
                    requests_made: requestsMade
                }, { status: 500 })
            }

            totalUpserted += batch.length
        }

        return NextResponse.json({
            success: true,
            source: 'ATS-job',
            total_jobs_ingested: totalUpserted,
            requests_used: requestsMade
        })

    } catch (error: any) {
        console.error('[Ingest ATS-job] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error', details: error?.message }, { status: 500 })
    }
}
