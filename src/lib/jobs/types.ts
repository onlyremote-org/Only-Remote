export interface Job {
    id: string
    title: string
    company: string
    location: string
    category: string | string[]
    job_type: string | null
    salary: string | null
    tags: string[]
    description_snippet: string
    description?: string  // Full job description (HTML or plain text) for the detail modal
    source: 'remotive' | 'remoteok' | 'himalayas' | 'openwebninja' | 'fantastic-jobs' | 'remote-intern' | 'active-intern' | 'job-feed-sponsorship' | 'ycombinator' | 'ATS-job' | 'ats-job' | 'job-api' | 'other'
    source_url: string
    apply_url: string
    published_at: string
    company_logo?: string | null
}

export interface FetchJobsParams {
    q?: string
    category?: string
    location?: string
    page?: number
    pageSize?: number
    limit?: number
    sort?: 'newest' | 'oldest'
    job_type?: string
    h1b?: boolean
    global_sponsorship?: boolean
}
