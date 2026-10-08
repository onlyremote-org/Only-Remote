import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { checkQuota, recordQuotaUsage } from '@/lib/jobs/quota-tracker'

// CRON JOB: Ingest Active Jobs DB (Key 1 - Entry Level 0-2 yrs)
// Hard Limits tracked: 25 requests/month, 250 jobs/month

const ACTIVE_JOBS_API_KEY = process.env.ACTIVE_JOBS_API_KEY
const API_HOST = 'active-jobs-db.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-ats`

export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 1. Quota check against Key 1 monthly limits
    const quota = await checkQuota('key_1')
    if (!quota.allowed) {
        console.log(`[Ingest Active Jobs] ${quota.reason}`)
        return NextResponse.json({
            success: true,
            quota_paused: true,
            message: quota.reason,
            month: quota.month,
            requests_used: quota.requestsUsed,
            jobs_used: quota.jobsUsed,
        })
    }

    try {
        const queryParams = new URLSearchParams({
            time_frame: '24h',
            limit: String(quota.limitToFetch),
            offset: '0',
            ai_work_arrangement: 'Remote OK,Remote Solely',
            ai_experience_level: '0-2',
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
            const errBody = await response.text()
            console.error(`[Ingest Active Jobs] API Request Failed: ${response.status} ${response.statusText} - ${errBody}`)
            return NextResponse.json({ 
                error: 'Upstream API Failed', 
                upstream_status: response.status, 
                details: errBody 
            }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Active Jobs] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Active Jobs] Fetched ${jobs.length} jobs. Filtering for remote jobs...`)

        const remoteJobs = jobs.filter((job: any) => {
            if (job.ai_work_arrangement === 'Remote OK' || job.ai_work_arrangement === 'Remote Solely') return true
            return job.remote === true || 
                   job.title?.toLowerCase().includes('remote') ||
                   job.description_text?.toLowerCase().includes('remote') ||
                   job.employment_type?.some((t: string) => t.toLowerCase().includes('remote')) ||
                   job.location_derived?.some((l: any) => l.city?.toLowerCase() === 'remote' || l.country?.toLowerCase() === 'remote');
        });

        console.log(`[Ingest Active Jobs] Filtered down to ${remoteJobs.length} remote jobs. Inserting into Supabase...`)

        const supabase = createAdminClient()

        // Transform and Upsert
        const dbJobs = remoteJobs.map((job: any) => ({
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
                'Entry Level',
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

        // 2. Record request and jobs consumed
        await recordQuotaUsage('key_1', remoteJobs.length)

        return NextResponse.json({ 
            success: true, 
            count: remoteJobs.length,
            month: quota.month,
            requests_used: quota.requestsUsed + 1,
            jobs_used: quota.jobsUsed + remoteJobs.length,
        })
    } catch (error) {
        console.error('[Ingest Active Jobs] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
