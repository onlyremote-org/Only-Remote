import { createAdminClient } from '@/lib/supabase/admin'

export interface QuotaCheckResult {
    allowed: boolean
    limitToFetch: number
    month: string
    requestsUsed: number
    jobsUsed: number
    reason?: string
}

const MAX_REQUESTS_PER_MONTH = 25
const MAX_JOBS_PER_MONTH = 250
const DEFAULT_BATCH_SIZE = 10

/**
 * Checks if the specified API key has remaining monthly quota (requests and jobs).
 * Returns whether ingestion is allowed and the optimal limit to fetch.
 */
export async function checkQuota(keyIdentifier: 'key_1' | 'key_2'): Promise<QuotaCheckResult> {
    const supabase = createAdminClient()
    const now = new Date()
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}` // e.g. "2026-10"

    try {
        const { data } = await supabase
            .from('system_settings')
            .select('value')
            .eq('key', 'active_jobs_quota_usage')
            .maybeSingle()

        const usage = (data?.value as Record<string, any>) || {}
        const monthUsage = usage[currentMonth] || {}
        const keyUsage = monthUsage[keyIdentifier] || { requests: 0, jobs: 0 }

        const requestsUsed = Number(keyUsage.requests || 0)
        const jobsUsed = Number(keyUsage.jobs || 0)

        // 1. Check if request limit reached (Hard limit: 25)
        if (requestsUsed >= MAX_REQUESTS_PER_MONTH) {
            return {
                allowed: false,
                limitToFetch: 0,
                month: currentMonth,
                requestsUsed,
                jobsUsed,
                reason: `Monthly request limit reached (${requestsUsed}/${MAX_REQUESTS_PER_MONTH}) for ${keyIdentifier}.`,
            }
        }

        // 2. Check if jobs limit reached (Hard limit: 250)
        if (jobsUsed >= MAX_JOBS_PER_MONTH) {
            return {
                allowed: false,
                limitToFetch: 0,
                month: currentMonth,
                requestsUsed,
                jobsUsed,
                reason: `Monthly jobs limit reached (${jobsUsed}/${MAX_JOBS_PER_MONTH}) for ${keyIdentifier}.`,
            }
        }

        // 3. Dynamically calculate optimal batch size
        const remainingJobs = MAX_JOBS_PER_MONTH - jobsUsed
        const remainingRequests = MAX_REQUESTS_PER_MONTH - requestsUsed

        let limitToFetch = DEFAULT_BATCH_SIZE

        // If it's the final request of the month, fetch all remaining jobs (up to 250)
        if (remainingRequests === 1) {
            limitToFetch = Math.min(remainingJobs, 50)
        } else {
            limitToFetch = Math.min(DEFAULT_BATCH_SIZE, remainingJobs)
        }

        if (limitToFetch <= 0) {
            return {
                allowed: false,
                limitToFetch: 0,
                month: currentMonth,
                requestsUsed,
                jobsUsed,
                reason: `No remaining job quota available (${jobsUsed}/${MAX_JOBS_PER_MONTH}) for ${keyIdentifier}.`,
            }
        }

        return {
            allowed: true,
            limitToFetch,
            month: currentMonth,
            requestsUsed,
            jobsUsed,
        }
    } catch (err: any) {
        console.warn(`[Quota Tracker] Failed to check quota, allowing default batch:`, err.message || err)
        return {
            allowed: true,
            limitToFetch: DEFAULT_BATCH_SIZE,
            month: currentMonth,
            requestsUsed: 0,
            jobsUsed: 0,
        }
    }
}

/**
 * Increments request count and recorded jobs count for the given API key.
 */
export async function recordQuotaUsage(keyIdentifier: 'key_1' | 'key_2', jobsIngested: number) {
    const supabase = createAdminClient()
    const now = new Date()
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`

    try {
        const { data } = await supabase
            .from('system_settings')
            .select('value')
            .eq('key', 'active_jobs_quota_usage')
            .maybeSingle()

        const usage = (data?.value as Record<string, any>) || {}
        if (!usage[currentMonth]) {
            usage[currentMonth] = {}
        }
        if (!usage[currentMonth][keyIdentifier]) {
            usage[currentMonth][keyIdentifier] = { requests: 0, jobs: 0 }
        }

        usage[currentMonth][keyIdentifier].requests = (usage[currentMonth][keyIdentifier].requests || 0) + 1
        usage[currentMonth][keyIdentifier].jobs = (usage[currentMonth][keyIdentifier].jobs || 0) + jobsIngested

        await supabase
            .from('system_settings')
            .upsert({
                key: 'active_jobs_quota_usage',
                value: usage,
                updated_at: new Date().toISOString(),
            }, { onConflict: 'key' })

        console.log(`[Quota Tracker] Updated ${keyIdentifier}: ${usage[currentMonth][keyIdentifier].requests}/${MAX_REQUESTS_PER_MONTH} reqs, ${usage[currentMonth][keyIdentifier].jobs}/${MAX_JOBS_PER_MONTH} jobs`)
        return usage[currentMonth][keyIdentifier]
    } catch (err: any) {
        console.error(`[Quota Tracker] Failed to record quota usage:`, err.message || err)
        return null
    }
}

const MAX_FEED_REQUESTS_PER_MONTH = 5

export interface FeedQuotaCheckResult {
    allowed: boolean
    requestsUsed: number
    month: string
    reason?: string
}

/**
 * Checks if Job Posting Feed 1 or 2 has reached the 5-requests/month limit.
 */
export async function checkFeedQuota(feedKey: 'feed_1' | 'feed_2'): Promise<FeedQuotaCheckResult> {
    const supabase = createAdminClient()
    const now = new Date()
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`

    try {
        const { data } = await supabase
            .from('system_settings')
            .select('value')
            .eq('key', 'job_feed_quota_usage')
            .maybeSingle()

        const usage = (data?.value as Record<string, any>) || {}
        const monthUsage = usage[currentMonth] || {}
        const feedUsage = monthUsage[feedKey] || { requests: 0 }

        const requestsUsed = Number(feedUsage.requests || 0)

        if (requestsUsed >= MAX_FEED_REQUESTS_PER_MONTH) {
            return {
                allowed: false,
                requestsUsed,
                month: currentMonth,
                reason: `Monthly request limit reached (${requestsUsed}/${MAX_FEED_REQUESTS_PER_MONTH}) for ${feedKey}.`,
            }
        }

        return {
            allowed: true,
            requestsUsed,
            month: currentMonth,
        }
    } catch (err: any) {
        console.warn(`[Quota Tracker] Failed to check feed quota, allowing request:`, err.message || err)
        return {
            allowed: true,
            requestsUsed: 0,
            month: currentMonth,
        }
    }
}

/**
 * Records a completed request and ingested jobs for Job Posting Feed 1 or 2.
 */
export async function recordFeedQuotaUsage(feedKey: 'feed_1' | 'feed_2', jobsIngested: number) {
    const supabase = createAdminClient()
    const now = new Date()
    const currentMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`

    try {
        const { data } = await supabase
            .from('system_settings')
            .select('value')
            .eq('key', 'job_feed_quota_usage')
            .maybeSingle()

        const usage = (data?.value as Record<string, any>) || {}
        if (!usage[currentMonth]) {
            usage[currentMonth] = {}
        }
        if (!usage[currentMonth][feedKey]) {
            usage[currentMonth][feedKey] = { requests: 0, jobs: 0 }
        }

        usage[currentMonth][feedKey].requests = (usage[currentMonth][feedKey].requests || 0) + 1
        usage[currentMonth][feedKey].jobs = (usage[currentMonth][feedKey].jobs || 0) + jobsIngested

        await supabase
            .from('system_settings')
            .upsert({
                key: 'job_feed_quota_usage',
                value: usage,
                updated_at: new Date().toISOString(),
            }, { onConflict: 'key' })

        console.log(`[Quota Tracker] Updated ${feedKey}: ${usage[currentMonth][feedKey].requests}/${MAX_FEED_REQUESTS_PER_MONTH} reqs`)
        return usage[currentMonth][feedKey]
    } catch (err: any) {
        console.error(`[Quota Tracker] Failed to record feed quota usage:`, err.message || err)
        return null
    }
}

