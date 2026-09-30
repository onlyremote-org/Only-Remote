import { createClient } from '@/lib/supabase/server'
import { Job, FetchJobsParams } from './types'
import { makeSnippet, stripHtml } from './text'

export async function fetchInternalJobs(params: FetchJobsParams): Promise<Job[]> {
    try {
        const supabase = await createClient()

        // Base Query
        let query = supabase.from('jobs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(params.limit || 50)

        // Text Search (Simple ILIKE for MVP)
        if (params.q) {
            // Using 'ilike' on title OR company_name
            // Note: Supabase complex OR filters can be tricky.
            // Simplified: Filter by title match first.
            query = query.ilike('title', `%${params.q}%`)
        }

        if (params.location) {
            query = query.ilike('location', `%${params.location}%`)
        }

        // Filter by source to prioritize our new internal ones? 
        // Or just let it mix all sources if multiple cron jobs run.
        // For now, fetch all.

        const { data: jobs, error } = await query

        if (error) {
            console.error('Error fetching internal jobs:', error)
            return []
        }

        if (!jobs) return []

        return jobs.map((job) => ({
            id: job.id, // Internal UUID
            title: job.title,
            company: job.company_name,
            location: job.location || 'Remote',
            category: 'Unknown', // We don't store category explicitly yet
            job_type: job.tags ? job.tags.find((t: string) => ['Full-time', 'Part-time', 'Contract'].includes(t)) || null : null,
            salary: job.salary_range,
            tags: job.tags || [],
            description_snippet: makeSnippet(stripHtml(job.description)),
            description: job.description || '',
            source: job.source || 'internal',
            source_url: job.apply_url, // For internal jobs, source URL is the apply URL
            apply_url: job.apply_url,
            published_at: job.created_at,
            company_logo: job.company_logo,
        }))

    } catch (error) {
        console.error('Internal Fetch Error:', error)
        return []
    }
}
