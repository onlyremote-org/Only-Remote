import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

// CRON JOB: Ingest from "Job Listings API" (named "job-api")
// Quota: 200 requests / month (Basic plan).
// Strategy: Run daily with 6 pages (6 requests/day = 180 requests/month), fetching up to 600 jobs/day.

const API_KEY = process.env.JOB_API_KEY
const API_HOST = 'job-listings2.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/api/v1/jobs`

export const maxDuration = 60
export const dynamic = 'force-dynamic'

/**
 * Filter strictly for remote jobs to ensure in-person/on-site listings are rejected.
 */
function isStrictlyRemote(job: any): boolean {
    const city = (job.location_city || '').toLowerCase()
    const country = (job.location_country || '').toLowerCase()
    const title = (job.title || '').toLowerCase()
    const desc = (job.description || '').toLowerCase()

    // 1. Explicit disqualifiers for on-site, in-person, or hybrid requirements
    const isOnSiteOrHybrid = 
        desc.includes('in person only') ||
        desc.includes('on-site only') ||
        desc.includes('onsite only') ||
        desc.includes('all roles are in person') ||
        desc.includes('must be in person') ||
        desc.includes('in-office only') ||
        desc.includes('100% in person') ||
        desc.includes('not a remote') ||
        desc.includes('no remote option') ||
        desc.includes('hybrid role') ||
        desc.includes('hybrid schedule') ||
        desc.includes('hybrid model') ||
        desc.includes('hybrid work') ||
        desc.includes('days in office') ||
        desc.includes('days in the office') ||
        desc.includes('days a week in office') ||
        desc.includes('must relocate') ||
        desc.includes('relocation required') ||
        city.includes('office') ||
        city.includes('onsite') ||
        city.includes('on-site')

    if (isOnSiteOrHybrid) return false

    // 2. Explicit positive indicators in title or location fields
    const hasRemoteInCity = city.includes('remote') || city.includes('anywhere') || city.includes('virtual')
    const hasRemoteInCountry = country.includes('remote') || country.includes('anywhere')
    const hasRemoteInTitle = title.includes('remote') || title.includes('(remote)') || title.includes('[remote]')

    if (hasRemoteInCity || hasRemoteInCountry || hasRemoteInTitle) return true

    // 3. Fallback for generic locations (e.g. "United States", "Global", or empty city)
    // ONLY accepted if description explicitly confirms 100% remote / work from anywhere
    const isGenericLocation = !city || city === 'remote' || city === 'united states' || city === 'us' || city === 'global' || city === 'worldwide'
    const hasExplicitRemoteInDesc = 
        desc.includes('100% remote') ||
        desc.includes('fully remote') ||
        desc.includes('work from anywhere') ||
        desc.includes('remote first') ||
        desc.includes('remote-first') ||
        desc.includes('remote position') ||
        desc.includes('remote role') ||
        desc.includes('work remotely from')

    if (isGenericLocation && hasExplicitRemoteInDesc) return true

    return false
}

export async function GET(req: Request) {
    const authHeader = req.headers.get('Authorization')
    if (process.env.CRON_JOB_ACTIVE_DB && authHeader !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const { searchParams } = new URL(req.url)
        // Default to 6 pages (6 requests) per run to budget 180 reqs/month (out of 200 limit)
        // Pass ?pages=1 for testing
        const maxPages = parseInt(searchParams.get('pages') || '6', 10)
        const limitParam = searchParams.get('limit') || '100'

        let allJobs: any[] = []
        let requestsMade = 0

        for (let page = 1; page <= maxPages; page++) {
            const queryParams = new URLSearchParams({
                query: 'remote',
                limit: limitParam,
                page: String(page),
            })

            const url = `${BASE_URL}?${queryParams.toString()}`
            console.log(`[Ingest job-api] Fetching page ${page}/${maxPages}: ${url}`)

            const response = await fetch(url, {
                headers: {
                    'x-rapidapi-key': API_KEY || '',
                    'x-rapidapi-host': API_HOST,
                },
            })

            requestsMade++

            if (!response.ok) {
                const errText = await response.text()
                console.error(`[Ingest job-api] API Failed at page ${page}: ${response.status} ${response.statusText} - ${errText}`)
                if (page === 1) {
                    return NextResponse.json({ 
                        error: 'Upstream API Failed', 
                        status: response.status, 
                        details: errText 
                    }, { status: 502 })
                }
                break
            }

            const json = await response.json()
            const jobs = json.jobs

            if (!Array.isArray(jobs) || jobs.length === 0) {
                console.log(`[Ingest job-api] No more jobs returned at page ${page}.`)
                break
            }

            allJobs.push(...jobs)
            console.log(`[Ingest job-api] Page ${page} returned ${jobs.length} jobs. Total accumulated: ${allJobs.length}`)

            if (page >= (json.totalPages || 0)) {
                break
            }
        }

        if (allJobs.length === 0) {
            return NextResponse.json({
                message: 'No jobs found to ingest.',
                requests_made: requestsMade
            })
        }

        // Filter strictly for remote jobs
        const remoteJobs = allJobs.filter(isStrictlyRemote)
        console.log(`[Ingest job-api] Filtered ${remoteJobs.length} strictly remote jobs out of ${allJobs.length} fetched jobs.`)

        // Filter out stale/expired jobs (older than 30 days based on API's created_at)
        const MAX_AGE_DAYS = 30
        const cutoffDate = new Date()
        cutoffDate.setDate(cutoffDate.getDate() - MAX_AGE_DAYS)

        const freshJobs = remoteJobs.filter((job: any) => {
            const jobDate = new Date(job.created_at || job.updated_at)
            return !isNaN(jobDate.getTime()) && jobDate >= cutoffDate
        })
        console.log(`[Ingest job-api] ${freshJobs.length} jobs within ${MAX_AGE_DAYS}-day freshness window (${remoteJobs.length - freshJobs.length} expired jobs skipped).`)

        if (freshJobs.length === 0) {
            return NextResponse.json({
                message: 'Jobs fetched but none passed remote + freshness filters.',
                total_scanned: allJobs.length,
                remote_matched: remoteJobs.length,
                expired_skipped: remoteJobs.length,
                requests_made: requestsMade
            })
        }

        const supabase = createAdminClient()

        // Format and map jobs to Supabase schema
        const dbJobs = freshJobs.map((job: any) => {
            const location = job.location_city && job.location_city.toLowerCase().includes('remote')
                ? 'Remote'
                : (job.location_city && job.location_country
                    ? `${job.location_city}, ${job.location_country}`
                    : (job.location_country || 'Remote'))

            // Extract tags
            const categoryTags = (job.categories || []).map((c: any) => c.name).filter(Boolean)
            const seniorityTags = (job.seniority || []).map((s: any) => s.level).filter(Boolean)
            const atsTag = job.company?.board ? `ATS: ${job.company.board}` : null

            const tags = [
                ...categoryTags,
                ...seniorityTags,
                atsTag,
                'Remote'
            ].filter(Boolean)

            return {
                external_id: `job-api-${job.id}`,
                title: job.title,
                company_name: job.company?.name || 'Unknown Company',
                company_logo: null,
                location: location,
                salary_range: null,
                description: job.description || 'No description available.',
                apply_url: job.url,
                tags: tags,
                source: 'job-api',
                created_at: new Date().toISOString(),
                is_featured: false,
            }
        })

        // Upsert in batches of 100
        const BATCH_SIZE = 100
        let totalUpserted = 0

        for (let i = 0; i < dbJobs.length; i += BATCH_SIZE) {
            const batch = dbJobs.slice(i, i + BATCH_SIZE)
            const { error } = await supabase.from('jobs').upsert(batch, {
                onConflict: 'external_id',
                ignoreDuplicates: false,
            })

            if (error) {
                console.error(`[Ingest job-api] Supabase Upsert Error on batch ${i}:`, error)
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
            source: 'job-api',
            total_scanned: allJobs.length,
            total_jobs_ingested: totalUpserted,
            requests_used: requestsMade
        })

    } catch (error: any) {
        console.error('[Ingest job-api] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error', details: error?.message }, { status: 500 })
    }
}
