import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'
import { checkFeedQuota, recordFeedQuotaUsage } from '@/lib/jobs/quota-tracker'

// CRON JOB: Job Posting Feed 1
// Provider: job-posting-feed-api.p.rapidapi.com
// Endpoint: /active-ats
// Hard Limit: 5 requests / month
// Fetches up to 500 jobs per run and filters strictly for remote jobs.

const API_KEY = process.env.JOB_FEED_1_API_KEY!
const API_HOST = 'job-posting-feed-api.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-ats`

export const maxDuration = 60
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // 1. Check if monthly request quota (5 requests) has been reached
    const quota = await checkFeedQuota('feed_1')
    if (!quota.allowed) {
        console.log(`[Job Posting Feed 1] ${quota.reason}`)
        return NextResponse.json({
            success: true,
            quota_paused: true,
            message: quota.reason,
            month: quota.month,
            requests_used: quota.requestsUsed,
        })
    }

    try {
        const queryParams = new URLSearchParams({
            description_format: 'text',
            include_basic_organization_details: 'true',
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Job Posting Feed 1] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY,
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            const errBody = await response.text()
            console.error(`[Job Posting Feed 1] API Request Failed: ${response.status} ${response.statusText} - ${errBody}`)
            return NextResponse.json({ 
                error: 'Upstream API Failed', 
                upstream_status: response.status, 
                details: errBody 
            }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Job Posting Feed 1] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Job Posting Feed 1] Fetched ${jobs.length} jobs. Filtering strictly for remote jobs...`)

        // Strict filter to guarantee only remote jobs are ingested
        const remoteJobs = jobs.filter((job: any) => {
            const arrangement = (job.ai_work_arrangement || '').toLowerCase()
            
            // 1. Explicitly reject on-site or hybrid roles
            if (arrangement === 'on-site' || arrangement === 'hybrid') {
                return false
            }

            // 2. Accept confirmed remote arrangements
            if (arrangement === 'remote ok' || arrangement === 'remote solely') {
                return true
            }

            // 3. Accept if explicit remote location is declared
            if (job.ai_remote_location) {
                return true
            }

            // 4. Accept if title explicitly declares remote
            const title = (job.title || '').toLowerCase()
            if (title.includes('remote') || title.includes('(remote)') || title.includes('[remote]')) {
                return true
            }

            // 5. Check description for unambiguous remote confirmation
            const desc = (job.description_text || '').toLowerCase()
            if (desc.includes('100% remote') || desc.includes('fully remote') || desc.includes('work from anywhere')) {
                return true
            }

            return false
        })

        console.log(`[Job Posting Feed 1] Filtered down to ${remoteJobs.length} strictly remote jobs. Inserting into Supabase...`)

        const supabase = createAdminClient()

        // Transform and Upsert
        const dbJobs = remoteJobs.map((job: any) => {
            let locationString = 'Remote'
            if (job.ai_remote_location) {
                locationString = `Remote (${job.ai_remote_location})`
            } else if (job.cities_derived && job.cities_derived.length > 0) {
                locationString = `${job.cities_derived.join(', ')} (Remote)`
            } else if (job.countries_derived && job.countries_derived.length > 0) {
                locationString = `${job.countries_derived.join(', ')} (Remote)`
            }

            const tags = [
                ...(job.ai_keywords || []).slice(0, 5),
                job.employment_type ? (Array.isArray(job.employment_type) ? job.employment_type[0] : job.employment_type) : null,
                job.ai_visa_sponsorship ? 'Visa Sponsorship' : null,
                'Remote',
                'Job Posting Feed 1'
            ].filter(Boolean)

            return {
                external_id: `job-feed-1-${job.id}`,
                title: job.title,
                company_name: job.organization || 'Confidential Company',
                company_logo: job.organization_logo || null,
                location: locationString,
                salary_range: job.ai_salary_value
                    ? `${job.ai_salary_currency || '$'}${job.ai_salary_value.toLocaleString()} ${job.ai_salary_unit_text || ''}`.trim()
                    : null,
                description: job.description_text || 'No description available.',
                apply_url: job.url,
                tags: tags,
                source: 'job-posting-feed-1',
                created_at: new Date().toISOString(),
                is_featured: false,
            }
        })

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Job Posting Feed 1] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed', details: error.message }, { status: 500 })
        }

        // 2. Record request and jobs consumed
        await recordFeedQuotaUsage('feed_1', remoteJobs.length)

        return NextResponse.json({ 
            success: true, 
            source: 'job-posting-feed-1',
            total_fetched: jobs.length,
            remote_ingested: remoteJobs.length,
            month: quota.month,
            requests_used: quota.requestsUsed + 1,
        })
    } catch (error: any) {
        console.error('[Job Posting Feed 1] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error', details: error?.message }, { status: 500 })
    }
}

