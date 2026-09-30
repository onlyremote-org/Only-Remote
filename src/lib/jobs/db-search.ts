import { createClient } from '@/lib/supabase/server'
import { Job, FetchJobsParams } from './types'
import { makeSnippet, stripHtml } from './text'

/**
 * Perform a high-performance search directly against the Supabase 'jobs' table.
 * This replaces live API calls for the frontend UI.
 */
export async function searchJobsInDB(params: FetchJobsParams): Promise<{ jobs: Job[], total: number }> {
    try {
        const supabase = await createClient()
        
        const limit = params.limit || 24
        const page = params.page || 1
        const from = (page - 1) * limit
        const to = from + limit - 1

        // 1. Initial Query - Use 'planned' count for speed (uses internal DB stats)
        // If we're just fetching a few teaser jobs, we can skip the count entirely
        const shouldCount = limit > 5
        let query = supabase
            .from('jobs')
            .select('*', { count: shouldCount ? 'planned' : undefined })

        // 2. Sorting
        if (params.sort === 'oldest') {
            query = query.order('created_at', { ascending: true })
        } else {
            query = query.order('created_at', { ascending: false })
        }

        // 3. Keyword Search (OR across Title, Company, and Tags)
        if (params.q) {
            // Transform common "OR" queries into Supabase syntax
            // e.g. "Software OR Engineer" -> title.ilike.%Software%,title.ilike.%Engineer%...
            const terms = params.q.toLowerCase().split(' or ').map(t => t.trim().replace(/"/g, '')).filter(Boolean)
            
            if (terms.length > 0) {
                const orConditions = terms.map(term => 
                    `title.ilike.%${term}%,company_name.ilike.%${term}%,tags.cs.{${term}}`
                ).join(',')
                
                query = query.or(orConditions)
            }
        }

        // 4. Location Filter
        if (params.location) {
            query = query.ilike('location', `%${params.location}%`)
        }

        // 5. Job Type / Category Filter
        if (params.job_type && params.job_type !== 'global-sponsorship' && params.job_type !== 'h1b') {
            const types = params.job_type.split(',')
            query = query.overlaps('tags', types)
        }

        // 6. Visa & Sponsorship Filters (Works alongside job types)
        if (params.h1b || params.job_type === 'h1b') {
            query = query.overlaps('tags', ['H1B', 'h1b', 'via h1b', 'Visa Sponsorship'])
        }

        if (params.global_sponsorship || params.job_type === 'global-sponsorship') {
            query = query.overlaps('tags', ['Global Sponsorship', 'Visa Sponsorship'])
        }

        // 6. Pagination
        query = query.range(from, to)

        const { data: jobs, error, count } = await query

        if (error) {
            console.error('[DB Search] Supabase Error:', error)
            return { jobs: [], total: 0 }
        }

        if (!jobs) return { jobs: [], total: 0 }

        // 7. Map to Unified Job Object
        const mappedJobs: Job[] = jobs.map((job) => ({
            id: job.external_id || job.id, // Use external_id for consistency
            title: job.title,
            company: job.company_name,
            location: job.location || 'Remote',
            category: [], // Categories not explicitly stored yet
            job_type: null, // Derived from tags by components
            salary: job.salary_range,
            tags: job.tags || [],
            description_snippet: makeSnippet(stripHtml(job.description)),
            description: job.description || '',
            source: job.source || 'internal',
            source_url: job.apply_url,
            apply_url: job.apply_url,
            published_at: job.created_at,
            company_logo: job.company_logo,
        }))

        return {
            jobs: mappedJobs,
            total: count || mappedJobs.length
        }

    } catch (error) {
        console.error('[DB Search] Internal Error:', error)
        return { jobs: [], total: 0 }
    }
}
