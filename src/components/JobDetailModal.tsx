'use client'

import { Dialog, DialogContent, DialogTitle, DialogClose } from '@/components/ui/dialog'
import { Job } from '@/lib/jobs/types'
import { ExternalLink, X, Building2, MapPin, DollarSign, Briefcase, Calendar, ArrowUpRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useState, useEffect, useMemo } from 'react'
import { checkFrameHeaders } from '@/app/actions/check-frame'

interface JobDetailModalProps {
    isOpen: boolean
    onClose: () => void
    job: Job
}

// Fast-fail list for known blockers to skip network check
const KNOWN_BLOCKERS = [
    'workday.com',
    'myworkdayjobs.com',
    'riotgames.com',
    'ascension.org',
    'join.com',
    'recruitee.com',
    'cpgbeyond.com',
    'recruitingbypaycor.com'
]

/**
 * Sanitizes HTML by removing script tags, event handlers, and other dangerous content
 * while preserving safe formatting tags for job descriptions.
 */
function sanitizeHtml(html: string): string {
    if (!html) return ''

    let clean = html
    // Remove script/style/iframe tags and their content
    clean = clean.replace(/<script[\s\S]*?<\/script>/gi, '')
    clean = clean.replace(/<style[\s\S]*?<\/style>/gi, '')
    clean = clean.replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    clean = clean.replace(/<object[\s\S]*?<\/object>/gi, '')
    clean = clean.replace(/<embed[\s\S]*?>/gi, '')
    // Remove event handler attributes
    clean = clean.replace(/\s+on\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]*)/gi, '')
    // Remove javascript: URLs
    clean = clean.replace(/href\s*=\s*["']javascript:[^"']*["']/gi, 'href="#"')

    return clean
}

/**
 * Checks whether a string contains HTML tags.
 */
function isHtml(text: string): boolean {
    return /<[a-z][\s\S]*>/i.test(text)
}

/**
 * Decodes common HTML entities.
 */
function decodeHtmlEntities(text: string): string {
    if (!text) return ''
    return text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&#x27;/g, "'")
        .replace(/&amp;/g, '&')
}

/**
 * Formats a date string into a readable relative or absolute format.
 */
function formatDate(dateStr: string): string {
    try {
        const date = new Date(dateStr)
        const now = new Date()
        const diffMs = now.getTime() - date.getTime()
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24))

        if (diffDays === 0) return 'Today'
        if (diffDays === 1) return 'Yesterday'
        if (diffDays < 7) return `${diffDays} days ago`
        if (diffDays < 30) return `${Math.floor(diffDays / 7)} weeks ago`

        return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
    } catch {
        return dateStr
    }
}

/**
 * A component to format plain text job descriptions that lack markdown/HTML.
 * Applies basic heuristics to find headings and list items.
 */
function FormattedText({ text }: { text: string }) {
    if (!text) return null;
    
    const lines = text.split('\n');
    
    return (
        <div className="text-sm sm:text-base text-foreground leading-relaxed font-[system-ui] space-y-3">
            {lines.map((line, i) => {
                const t = line.trim();
                if (!t) return null;
                
                // Heuristic for headers: short line, doesn't end with a period, or ends with colon
                const isHeading = t.length < 60 && (t.endsWith(':') || (!t.endsWith('.') && !t.endsWith(',') && t.length > 3 && t.split(' ').length <= 6));
                
                if (isHeading) {
                    return <div key={i} className="font-semibold text-foreground text-base sm:text-lg mt-6 mb-2">{t}</div>;
                }
                
                // Heuristic for list items
                const isListItem = t.startsWith('-') || t.startsWith('•') || t.startsWith('*');
                if (isListItem) {
                    return (
                        <div key={i} className="flex gap-2 ml-4 mb-1">
                            <span className="text-muted-foreground">•</span>
                            <span className="text-muted-foreground">{t.replace(/^[-*•]\s*/, '')}</span>
                        </div>
                    );
                }

                return <p key={i} className="mb-2 text-muted-foreground">{t}</p>;
            })}
        </div>
    );
}

export function JobDetailModal({ isOpen, onClose, job }: JobDetailModalProps) {
    const [iframeError, setIframeError] = useState(false)
    const [canEmbed, setCanEmbed] = useState<boolean | null>(null) // null = loading
    
    // Reset iframe error when job changes
    const [prevJobId, setPrevJobId] = useState(job.id)
    if (job.id !== prevJobId) {
        setPrevJobId(job.id)
        setIframeError(false)
    }

    useEffect(() => {
        if (!isOpen || !job.apply_url) return

        let mounted = true

        // 1. Check fast-fail list
        if (KNOWN_BLOCKERS.some(d => job.apply_url?.includes(d))) {
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setCanEmbed(false)
            return
        }

        // 2. Perform server check
        setCanEmbed(null) // Start loading
        checkFrameHeaders(job.apply_url)
            .then(result => {
                if (mounted) {
                    setCanEmbed(result.canEmbed)
                }
            })
            .catch(() => {
                if (mounted) setCanEmbed(false) // Fallback on error
            })

        return () => { mounted = false }
    }, [isOpen, job.apply_url]) // Re-run when modal opens or url changes

    // Decode HTML entities in description just in case it was HTML-encoded
    const decodedDescription = useMemo(() => {
        return job.description ? decodeHtmlEntities(job.description) : ''
    }, [job.description])

    // Determine if we have a rich description to show in fallback mode
    const hasDescription = useMemo(() => {
        return decodedDescription && decodedDescription.trim().length > 50
    }, [decodedDescription])

    // Check if the description content is HTML or plain text
    const descriptionIsHtml = useMemo(() => {
        return decodedDescription ? isHtml(decodedDescription) : false
    }, [decodedDescription])

    // Sanitized HTML content for safe rendering
    const sanitizedDescription = useMemo(() => {
        if (!decodedDescription) return ''
        return descriptionIsHtml ? sanitizeHtml(decodedDescription) : ''
    }, [decodedDescription, descriptionIsHtml])

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent hideClose className="max-w-5xl h-[90vh] flex flex-col p-0 gap-0 overflow-hidden sm:rounded-xl">
                {/* Header */}
                <div className="p-4 border-b border-border bg-card flex-shrink-0">
                    <div className="flex items-start justify-between gap-4">
                        <div className="flex items-start gap-4 flex-1 min-w-0">
                            {job.company_logo ? (
                                <div className="w-12 h-12 flex-shrink-0 rounded-lg bg-white border border-border overflow-hidden flex items-center justify-center p-1">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={job.company_logo} alt={job.company} className="max-w-full max-h-full object-contain" />
                                </div>
                            ) : (
                                <div className="w-12 h-12 flex-shrink-0 rounded-lg bg-muted flex items-center justify-center border border-border">
                                    <Building2 className="h-6 w-6 text-muted-foreground" />
                                </div>
                            )}
                            <div className="flex-1 min-w-0">
                                <DialogTitle className="text-xl font-bold text-foreground truncate">{job.title}</DialogTitle>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mt-1 text-sm text-muted-foreground">
                                    <span className="flex items-center gap-1">
                                        <Building2 className="h-4 w-4" />
                                        {job.company}
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <MapPin className="h-4 w-4" />
                                        {job.location || 'Remote'}
                                    </span>
                                    {job.salary && (
                                        <span className="flex items-center gap-1 text-green-600 dark:text-green-400">
                                            <DollarSign className="h-4 w-4" />
                                            {job.salary}
                                        </span>
                                    )}
                                    {job.job_type && (
                                        <span className="flex items-center gap-1">
                                            <Briefcase className="h-4 w-4" />
                                            {job.job_type}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button variant="outline" size="sm" asChild className="gap-2 hidden sm:flex">
                                <a href={job.apply_url} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="h-4 w-4" />
                                    Open Externally
                                </a>
                            </Button>
                            <DialogClose asChild>
                                <Button variant="ghost" size="icon" onClick={onClose} className="rounded-full">
                                    <X className="h-5 w-5" />
                                    <span className="sr-only">Close</span>
                                </Button>
                            </DialogClose>
                        </div>
                    </div>
                </div>

                {/* Content - Iframe or Native Description Fallback */}
                <div className="flex-1 bg-white dark:bg-zinc-950 relative w-full h-full overflow-hidden">
                    {/* Loading State */}
                    {canEmbed === null && (
                        <div className="absolute inset-0 flex items-center justify-center bg-card z-10">
                            <div className="flex flex-col items-center gap-3">
                                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                                <p className="text-sm text-muted-foreground">Loading job details...</p>
                            </div>
                        </div>
                    )}

                    {/* Iframe Embed (when allowed) */}
                    {canEmbed === true && !iframeError ? (
                        <iframe
                            src={job.apply_url}
                            className="w-full h-full border-0"
                            title={`Apply to ${job.title}`}
                            onError={() => setIframeError(true)}
                            // Sandbox to prevent frame-busting but allow forms/scripts
                            sandbox="allow-same-origin allow-scripts allow-forms allow-popups"
                        />
                    ) : (
                        // Native Description View (renders if canEmbed is false OR iframeError occurred)
                        (canEmbed === false || iframeError) && (
                            <div className="flex flex-col h-full animate-in fade-in duration-200 bg-white dark:bg-zinc-950">
                                {/* Scrollable Description Body */}
                                <div className="flex-1 overflow-y-auto">
                                    <div className="max-w-3xl mx-auto px-6 py-8">
                                        {/* Meta Info Bar */}
                                        <div className="flex flex-wrap items-center gap-2 mb-8 pb-6 border-b border-border">
                                            {job.published_at && (
                                                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground bg-muted/50 px-3 py-1.5 rounded-full">
                                                    <Calendar className="h-4 w-4" />
                                                    {formatDate(job.published_at)}
                                                </span>
                                            )}
                                            {job.tags?.slice(0, 4).map((tag) => (
                                                <span
                                                    key={tag}
                                                    className="inline-flex items-center text-sm font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-900/30 px-3 py-1.5 rounded-full"
                                                >
                                                    {tag}
                                                </span>
                                            ))}
                                        </div>

                                        {/* Job Description Content */}
                                        {hasDescription ? (
                                            descriptionIsHtml ? (
                                                <div
                                                    className="prose prose-base sm:prose-lg dark:prose-invert max-w-none
                                                        prose-headings:font-semibold prose-headings:text-foreground
                                                        prose-p:text-muted-foreground prose-p:leading-relaxed
                                                        prose-li:text-muted-foreground
                                                        prose-a:text-primary prose-a:no-underline hover:prose-a:underline
                                                        prose-strong:text-foreground prose-strong:font-semibold
                                                        prose-ul:my-2 prose-ol:my-2
                                                        prose-li:my-0.5"
                                                    dangerouslySetInnerHTML={{ __html: sanitizedDescription }}
                                                />
                                            ) : (
                                                <FormattedText text={decodedDescription} />
                                            )
                                        ) : (
                                            <div className="text-center py-12">
                                                <div className="mx-auto w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-4">
                                                    <Briefcase className="h-6 w-6 text-muted-foreground" />
                                                </div>
                                                <h3 className="text-lg font-medium text-foreground mb-2">Description Not Available</h3>
                                                <p className="text-muted-foreground max-w-sm mx-auto">
                                                    The full description for this role is hosted externally. Please click the button below to view the complete details and apply.
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Sticky Apply Footer */}
                                <div className="flex-shrink-0 border-t border-border bg-card/95 backdrop-blur-sm px-6 py-4">
                                    <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
                                        <div className="text-sm text-muted-foreground hidden sm:block">
                                            <span className="font-medium text-foreground">{job.company}</span>
                                            {' · '}
                                            {job.location || 'Remote'}
                                        </div>
                                        <Button size="lg" asChild className="gap-2 w-full sm:w-auto">
                                            <a href={job.apply_url} target="_blank" rel="noopener noreferrer">
                                                Apply on Company Site
                                                <ArrowUpRight className="h-4 w-4" />
                                            </a>
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        )
                    )}

                    {/* Floating Fallback key for mobile */}
                    {canEmbed === true && !iframeError && (
                        <div className="absolute bottom-6 right-6 sm:hidden pointer-events-none z-20">
                            <Button asChild className="pointer-events-auto shadow-lg">
                                <a href={job.apply_url} target="_blank" rel="noopener noreferrer">
                                    Open Externally
                                </a>
                            </Button>
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    )
}
