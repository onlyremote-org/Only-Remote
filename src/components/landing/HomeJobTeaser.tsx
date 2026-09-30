'use client'

import { useRouter, useSearchParams } from 'next/navigation'
import { useState, useEffect } from 'react'
import { Search, MapPin, Briefcase, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Job } from '@/lib/jobs/types'
import { cn, formatTimeAgo, stripHtmlTags } from '@/lib/utils'

interface HomeJobTeaserProps {
    jobs: Job[]
}

export function HomeJobTeaser({ jobs }: HomeJobTeaserProps) {
    const router = useRouter()
    const searchParams = useSearchParams()

    const [query, setQuery] = useState(searchParams.get('q') || '')
    const [location, setLocation] = useState(searchParams.get('location') || '')
    const [jobType, setJobType] = useState(searchParams.get('job_type') || '')

    // Debounce search inputs to trigger page refresh
    useEffect(() => {
        const timer = setTimeout(() => {
            const params = new URLSearchParams(searchParams.toString())

            // Only update if value changed
            const currentQ = params.get('q') || ''
            if (query !== currentQ) {
                if (query) params.set('q', query)
                else params.delete('q')
            }

            const currentLocation = params.get('location') || ''
            if (location !== currentLocation) {
                if (location) params.set('location', location)
                else params.delete('location')
            }

            const currentType = params.get('job_type') || ''
            if (jobType !== currentType) {
                if (jobType) params.set('job_type', jobType)
                else params.delete('job_type')
            }

            // Only push if params actually changed
            if (params.toString() !== searchParams.toString()) {
                // Navigate referencing the home page, so the server re-fetches
                router.push(`/?${params.toString()}`, { scroll: false })
            }
        }, 500)

        return () => clearTimeout(timer)
    }, [query, location, jobType, router, searchParams])

    return (
        <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 pt-12 pb-12 sm:pt-16 sm:pb-16">
            <div className="mb-10 text-center">
                <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                    Preview open roles
                </h2>
                <p className="mt-4 text-lg text-muted-foreground">
                    Search exactly what you are looking for. We will show you the latest matches.
                </p>
            </div>

            {/* Filtering Mini-Bar */}
            <div className="mb-12 bg-card border border-border p-4 rounded-2xl shadow-sm space-y-4 sm:space-y-0 sm:flex sm:gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-4 top-3.5 h-5 w-5 text-muted-foreground" />
                    <input
                        type="text"
                        placeholder="Search by job title or keyword..."
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="w-full rounded-xl bg-background border border-white/10 pl-12 pr-4 py-3 text-foreground shadow-sm focus:outline-none focus:ring-2 focus:ring-primary/50"
                    />
                </div>
                <div className="flex gap-4 sm:w-1/2">
                    <div className="relative flex-1">
                        <MapPin className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                        <input
                            type="text"
                            placeholder="Location (e.g. US, Remote)"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            className="w-full rounded-xl bg-background border border-white/10 pl-9 pr-4 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                        />
                    </div>
                    <div className="relative flex-1">
                        <Briefcase className="absolute left-3 top-3.5 h-4 w-4 text-muted-foreground" />
                        <select
                            value={jobType}
                            onChange={(e) => setJobType(e.target.value)}
                            className="w-full rounded-xl bg-background border border-white/10 pl-9 pr-4 py-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 appearance-none"
                        >
                            <option value="">All Types</option>
                            <option value="full-time">Full-time</option>
                            <option value="contract">Contract</option>
                            <option value="freelance">Freelance</option>
                            <option value="h1b">H-1B Visa</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* Jobs List (Max 3) */}
            <div className="space-y-6">
                {jobs.length === 0 ? (
                    <div className="text-center py-12 border border-dashed rounded-xl border-border">
                        <p className="text-muted-foreground text-lg">No recent jobs match this specific preview.</p>
                        <p className="text-sm text-muted-foreground mt-2">Try adjusting your filters or sign up for unlimited searching.</p>
                    </div>
                ) : (
                    jobs.map((job) => (
                        <Link 
                            key={job.id} 
                            href="/signup"
                            className="block group relative bg-card p-5 focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary hover:shadow-lg hover:-translate-y-1 transition-all duration-300 sm:rounded-xl border border-border shadow-sm"
                        >
                            <div className="flex items-start justify-between gap-4 mb-4">
                                <div className="flex gap-4 items-start flex-1 min-w-0">
                                    <div className="flex-shrink-0">
                                        {job.company_logo ? (
                                            /* eslint-disable-next-line @next/next/no-img-element */
                                            <img
                                                src={job.company_logo}
                                                alt={`${job.company} logo`}
                                                className="h-14 w-14 rounded-xl object-contain bg-white border border-border p-1"
                                            />
                                        ) : (
                                            <div className="h-14 w-14 rounded-xl bg-primary/10 flex items-center justify-center text-primary font-bold text-xl border border-primary/20">
                                                {(job.company ? job.company.charAt(0).toUpperCase() : 'C')}
                                            </div>
                                        )}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <h3 className="text-lg font-bold text-foreground group-hover:text-primary transition-colors line-clamp-2 leading-tight mb-1 pr-2">
                                            {job.title}
                                        </h3>
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground mt-2">
                                            <span className="font-medium text-foreground">{job.company}</span>
                                            <span className="hidden sm:inline text-muted-foreground/30">•</span>
                                            <span className="flex items-center text-xs bg-muted px-2 py-0.5 rounded-full border border-border">
                                                {job.location}
                                            </span>
                                            {job.salary && (
                                                <>
                                                    <span className="hidden sm:inline text-muted-foreground/30">•</span>
                                                    <span className="text-green-600/90 dark:text-green-400/90 font-medium">
                                                        {job.salary}
                                                    </span>
                                                </>
                                            )}
                                            <span className="sm:hidden text-muted-foreground/30">•</span>
                                            <span className="sm:hidden text-xs text-muted-foreground">
                                                {formatTimeAgo(job.published_at || new Date().toISOString())}
                                            </span>
                                        </div>
                                    </div>
                                </div>
                                <div className="hidden sm:flex flex-col items-end gap-2 flex-shrink-0">
                                    <span className="bg-primary/10 text-primary px-3 py-1 text-xs font-semibold rounded-full flex items-center gap-1 group-hover:bg-primary group-hover:text-primary-foreground transition-colors glass-gleam">
                                        Unlock to Apply
                                        <ArrowRight className="h-3 w-3" />
                                    </span>
                                    <span className="text-xs text-muted-foreground mr-1">
                                        {formatTimeAgo(job.published_at || new Date().toISOString())}
                                    </span>
                                </div>
                            </div>
                            
                            <div className="text-sm text-muted-foreground line-clamp-2 pr-6">
                                {stripHtmlTags(job.description_snippet)}
                            </div>
                            
                            {/* Blur fade at bottom of card to suggest more content */}
                            <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-card to-transparent sm:rounded-b-xl opacity-80" />
                        </Link>
                    ))
                )}
            </div>

            {/* CTA Button */}
            <div className="mt-12 text-center flex justify-center">
                <Link
                    href="/signup"
                    className="inline-flex items-center justify-center rounded-full px-8 py-4 text-base font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary w-full sm:w-auto glass-gleam-blue"
                >
                    Get access to all remote jobs
                    <ArrowRight className="ml-2 h-5 w-5" />
                </Link>
            </div>
            
            {jobs.length > 0 && (
                <p className="mt-4 text-center text-sm text-muted-foreground">
                    Join to unlock the full list of matches.
                </p>
            )}
        </div>
    )
}
