import Link from 'next/link'
import { searchJobsInDB } from '@/lib/jobs/db-search'
import { Job } from '@/lib/jobs/types'

import { JobsFilter } from './jobs-filter'
import { createClient } from '@/lib/supabase/server'
import { Suspense } from 'react'
import { JobsSidebarLayout } from '@/components/jobs-sidebar-layout'
import { PaginationControls } from '@/components/pagination-controls'
import { JobsList } from './jobs-list'
import { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'

export const metadata: Metadata = {
  title: "Remote Job Listings - Tech, Design, Marketing & H1B Roles",
  description: "Browse thousands of curated remote jobs across tech, design, marketing, and more. Filter by H1B sponsorship, internships, and global sponsorship. Updated daily.",
  alternates: {
    canonical: "https://onlyremote.org/jobs",
  },
}



export default async function JobsPage(props: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
    const searchParams = await props.searchParams
    const q = typeof searchParams.q === 'string' ? searchParams.q : undefined
    const location = typeof searchParams.location === 'string' ? searchParams.location : undefined
    const jobType = typeof searchParams.job_type === 'string' ? searchParams.job_type : undefined
    const sort = typeof searchParams.sort === 'string' ? (searchParams.sort as 'newest' | 'oldest') : undefined
    const page = typeof searchParams.page === 'string' ? parseInt(searchParams.page) : 1
    const limit = 24

    // Handle H-1B and Sponsorship filters from dropdown or legacy params
    const h1b = searchParams.h1b === 'true' || jobType === 'h1b'
    const globalSponsorship = searchParams.global_sponsorship === 'true' || jobType === 'global-sponsorship'

    // Fetch user data
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    // PROTECT THIS PAGE: Redirect guests to login
    if (!user) {
        redirect('/login')
    }

    let userPreferences: string[] = []
    let isOnboardingComplete = user.user_metadata?.onboarding_completed

    // Fetch profile when needed for preferences OR if onboarding_completed metadata is missing
    if (!q || isOnboardingComplete === undefined) {
        const { data: profile } = await supabase
            .from('profiles')
            .select('job_preferences, onboarding_completed')
            .eq('id', user.id)
            .single()

        if (isOnboardingComplete === undefined) {
            isOnboardingComplete = profile?.onboarding_completed
        }

        if (!q && profile?.job_preferences && profile.job_preferences.length > 0) {
            userPreferences = profile.job_preferences
        }
    }

    if (!isOnboardingComplete) {
        redirect('/onboarding')
    }

    const effectiveQ = q || (userPreferences.length > 0
        ? userPreferences.map(p => p.includes(' ') ? `"${p}"` : p).join(' OR ')
        : undefined)

    const { jobs, total } = await searchJobsInDB({
        limit,
        page,
        q: effectiveQ,
        location,
        job_type: jobType,
        sort,
        h1b,
        global_sponsorship: globalSponsorship
    })

    const totalPages = Math.ceil(total / limit)

    // Fetch saved jobs, profile, and resume if user is logged in
    const savedJobIds = new Set<string>()
    let userName = ''
    let resumeSkills: string[] = []

    if (user) {
        const [savedResponse, profileResponse, resumeResponse] = await Promise.all([
            supabase
                .from('saved_jobs')
                .select(`
                    job:jobs (
                        external_id
                    )
                `)
                .eq('user_id', user.id),
            supabase
                .from('profiles')
                .select('full_name')
                .eq('id', user.id)
                .single(),
            supabase
                .from('resumes')
                .select('analysis')
                .eq('user_id', user.id)
                .order('created_at', { ascending: false })
                .limit(1)
                .single()
        ])

        if (savedResponse.data) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            savedResponse.data.forEach((item: any) => {
                if (item.job?.external_id) savedJobIds.add(item.job.external_id)
            })
        }

        if (profileResponse.data) {
            userName = profileResponse.data.full_name || ''
        } else if (user.user_metadata?.full_name) {
            userName = user.user_metadata.full_name
        }

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (resumeResponse.data?.analysis && (resumeResponse.data.analysis as any).extracted_skills) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            resumeSkills = (resumeResponse.data.analysis as any).extracted_skills.map((s: string) => s.toLowerCase())
        }
    }



    return (
        <JobsSidebarLayout user={user}>
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8">
                {userPreferences.length > 0 && !q && (
                    <div className="mb-6 text-sm text-muted-foreground bg-primary/5 border border-primary/10 rounded-lg p-3 inline-block">
                        Recommended for you based on your preferences:{' '}
                        {userPreferences.map((pref, index) => (
                            <span key={pref}>
                                <Link
                                    href="/dashboard/preferences"
                                    className="font-medium text-primary hover:underline transition-colors"
                                >
                                    {pref}
                                </Link>
                                {index < userPreferences.length - 1 && ', '}
                            </span>
                        ))}
                    </div>
                )}

                <Suspense fallback={<div className="h-20 bg-card/50 animate-pulse rounded-xl mb-8" />}>
                    <JobsFilter />
                </Suspense>

                <div className="space-y-8">
                    {jobs.length === 0 ? (
                        <div className="text-center py-12">
                            <p className="text-muted-foreground text-lg">No jobs found matching your criteria.</p>
                        </div>
                    ) : (
                        <>
                            <>
                                <JobsList
                                    jobs={jobs}
                                    savedJobIds={savedJobIds}
                                    userName={userName}
                                    resumeSkills={resumeSkills}
                                    page={page}
                                    totalPages={totalPages}
                                />
                            </>
                        </>
                    )}
                </div>
            </div>
        </JobsSidebarLayout>
    )
}
