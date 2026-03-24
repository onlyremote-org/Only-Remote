import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every Sunday to respect the 5 req/month hard limit.
// Limit: 500 jobs per run.

const API_KEY = process.env.JOB_FEED_SPONSORSHIP_API_KEY
const API_HOST = 'job-posting-feed-api.p.rapidapi.com'
const BASE_URL = `https://${API_HOST}/active-ats-6m`

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const queryParams = new URLSearchParams({
            limit: '500',
            offset: '0',
            remote: 'true',
            description_type: 'text',
            include_ai: 'true',
            ai_work_arrangement_filter: 'Remote OK,Remote Solely',
            ai_visa_sponsorship_filter: 'true',
        })

        const url = `${BASE_URL}?${queryParams.toString()}`
        console.log(`[Ingest Sponsorship Jobs] Fetching: ${url}`)

        const response = await fetch(url, {
            headers: {
                'x-rapidapi-key': API_KEY || '',
                'x-rapidapi-host': API_HOST,
            },
        })

        if (!response.ok) {
            console.error(`[Ingest Sponsorship Jobs] API Request Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const jobs = await response.json()
        if (!Array.isArray(jobs)) {
            console.error('[Ingest Sponsorship Jobs] Unexpected response format (not array)')
            return NextResponse.json({ error: 'Invalid Response Format' }, { status: 502 })
        }

        console.log(`[Ingest Sponsorship Jobs] Fetched ${jobs.length} jobs. Processing and inserting into Supabase...`)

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
        const dbJobs = jobs.map((job: any) => {
            let isUS = false
            let locationString = 'Remote'

            if (job.location_derived && Array.isArray(job.location_derived)) {
                const locStr = JSON.stringify(job.location_derived).toLowerCase()
                if (locStr.includes('united states') || locStr.includes('"country":"us"')) {
                    isUS = true
                }
                locationString = job.location_derived.map((l: any) => {
                    if (typeof l === 'string') return l
                    if (typeof l === 'object') return l.country || 'Unknown'
                    return ''
                }).join(', ') || 'Remote'
            }

            const tags = ['Visa Sponsorship']
            if (isUS) {
                tags.push('H1B')
            } else {
                tags.push('Global Sponsorship')
            }
            if (job.employment_type) tags.push(...job.employment_type)

            return {
                external_id: `sponsor-${job.id}`,
                title: job.title,
                company_name: job.organization,
                company_logo: job.organization_logo || null,
                location: locationString,
                salary_range: job.ai_salary_value ? `${job.ai_salary_currency || '$'}${job.ai_salary_value.toLocaleString()} ${job.ai_salary_unittext || ''}` : null,
                description: job.description_text || 'No description available.',
                apply_url: job.url,
                tags: tags,
                source: 'job-feed-sponsorship',
                created_at: new Date().toISOString(),
                is_featured: false,
            }
        })

        const { error } = await supabase.from('jobs').upsert(dbJobs, {
            onConflict: 'external_id',
            ignoreDuplicates: false,
        })

        if (error) {
            console.error('[Ingest Sponsorship Jobs] Supabase Upsert Error:', error)
            return NextResponse.json({ error: 'Database Write Failed' }, { status: 500 })
        }

        return NextResponse.json({ success: true, count: jobs.length })
    } catch (error) {
        console.error('[Ingest Sponsorship Jobs] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
