import { ATSType } from './adapters/types'

/**
 * ATS Detection Rules
 * 
 * Detects the ATS platform from a job's apply_url.
 * This is critical for routing applications to the correct adapter.
 */
const ATS_PATTERNS: { type: ATSType; patterns: string[] }[] = [
    {
        type: 'greenhouse',
        patterns: [
            'boards.greenhouse.io',
            'job-boards.greenhouse.io',
            'boards-api.greenhouse.io',
            'greenhouse.io/embed/job_app',
            'job_app?token=',        // Greenhouse embedded forms
        ],
    },
    {
        type: 'lever',
        patterns: [
            'jobs.lever.co',
            'lever.co/apply',
        ],
    },
    {
        type: 'ashby',
        patterns: [
            'jobs.ashbyhq.com',
            'app.ashbyhq.com',
        ],
    },
    {
        type: 'workday',
        patterns: [
            'myworkdayjobs.com',
            'myworkday.com',
            'wd5.myworkdayjobs.com',
            'wd3.myworkdayjobs.com',
            'wd1.myworkdayjobs.com',
        ],
    },
    {
        type: 'smartrecruiters',
        patterns: [
            'smartrecruiters.com',
            'jobs.smartrecruiters.com',
        ],
    },
    {
        type: 'workable',
        patterns: [
            'workable.com',
            'apply.workable.com',
            'jobs.workable.com',
        ],
    },
    {
        type: 'jazzhr',
        patterns: [
            'jazzhr.com',
            'applytojob.com',
        ],
    },
    {
        type: 'teamtailor',
        patterns: [
            'teamtailor.com',
        ],
    },
    {
        type: 'breezy',
        patterns: [
            'breezy.hr',
            'apply.breezy.hr',
        ],
    },
    {
        type: 'bamboohr',
        patterns: [
            'bamboohr.com',
        ],
    },
    {
        type: 'comeet',
        patterns: [
            'comeet.com',
            'comeet.at',
        ],
    },
    {
        type: 'freshteam',
        patterns: [
            'freshteam.com',
        ],
    },
    {
        type: 'join',
        patterns: [
            'join.com',
        ],
    },
    {
        type: 'email',
        patterns: [
            'mailto:',
        ],
    },
]

/**
 * Detect the ATS type from the apply URL.
 * Returns 'unknown' for URLs that don't match any known ATS pattern.
 */
export function detectATS(applyUrl: string): ATSType {
    if (!applyUrl) return 'unknown'
    const url = applyUrl.toLowerCase()

    for (const rule of ATS_PATTERNS) {
        if (rule.patterns.some(pattern => url.includes(pattern))) {
            return rule.type
        }
    }

    return 'unknown'
}

/**
 * Returns true if the ATS type supports fully automated (headless) submission.
 */
export function isAutoSubmittable(type: ATSType): boolean {
    return ['greenhouse', 'lever', 'ashby', 'email'].includes(type)
}

/**
 * Extract the Greenhouse board token and job ID from a Greenhouse URL.
 * 
 * Supported formats:
 * - https://boards.greenhouse.io/{board_token}/jobs/{job_id}
 * - https://boards.greenhouse.io/{board_token}/jobs/{job_id}#app
 * - https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs/{job_id}
 */
export function parseGreenhouseUrl(applyUrl: string): { boardToken: string; jobId: string } | null {
    try {
        const url = new URL(applyUrl)

        // Pattern: /boards.greenhouse.io/{board_token}/jobs/{job_id}
        if (url.hostname.includes('greenhouse.io')) {
            const pathParts = url.pathname.split('/').filter(Boolean)

            // Find the 'jobs' segment and get the token + ID
            const jobsIndex = pathParts.indexOf('jobs')
            if (jobsIndex >= 1 && jobsIndex + 1 < pathParts.length) {
                // For boards-api paths: /v1/boards/{token}/jobs/{id}
                const boardsIndex = pathParts.indexOf('boards')
                const boardToken = boardsIndex >= 0 && boardsIndex + 1 < pathParts.length
                    ? pathParts[boardsIndex + 1]
                    : pathParts[jobsIndex - 1]
                const jobId = pathParts[jobsIndex + 1]

                if (boardToken && jobId) {
                    return { boardToken, jobId }
                }
            }
        }
    } catch {
        // Invalid URL
    }
    return null
}

/**
 * Extract the Lever company slug and posting ID from a Lever URL.
 * 
 * Supported formats:
 * - https://jobs.lever.co/{company}/{posting_id}
 * - https://jobs.lever.co/{company}/{posting_id}/apply
 */
export function parseLeverUrl(applyUrl: string): { company: string; postingId: string } | null {
    try {
        const url = new URL(applyUrl)

        if (url.hostname === 'jobs.lever.co') {
            const pathParts = url.pathname.split('/').filter(Boolean)
            if (pathParts.length >= 2) {
                return {
                    company: pathParts[0],
                    postingId: pathParts[1],
                }
            }
        }
    } catch {
        // Invalid URL
    }
    return null
}

/**
 * Extract email address from a mailto: URL or plain email string.
 */
export function parseEmailUrl(applyUrl: string): string | null {
    if (applyUrl.startsWith('mailto:')) {
        const email = applyUrl.replace('mailto:', '').split('?')[0].trim()
        return email || null
    }
    return null
}
/**
 * Extract the Ashby company slug and job ID from an Ashby URL.
 * 
 * Supported formats:
 * - https://jobs.ashbyhq.com/{company}/{job_id}
 * - https://app.ashbyhq.com/{company}/posting/{job_id}
 */
export function parseAshbyUrl(applyUrl: string): { company: string; jobId: string } | null {
    try {
        const url = new URL(applyUrl)
        if (!url.hostname.includes('ashbyhq.com')) return null

        const pathParts = url.pathname.split('/').filter(Boolean)
        
        // Pattern: /jobs.ashbyhq.com/{company}/{job_id}
        if (url.hostname === 'jobs.ashbyhq.com') {
            if (pathParts.length >= 2) {
                return {
                    company: pathParts[0],
                    jobId: pathParts[1],
                }
            }
        }
        
        // Pattern: /app.ashbyhq.com/{company}/posting/{job_id}
        if (url.hostname === 'app.ashbyhq.com') {
            const postingIndex = pathParts.indexOf('posting')
            if (postingIndex >= 1 && postingIndex + 1 < pathParts.length) {
                return {
                    company: pathParts[postingIndex - 1],
                    jobId: pathParts[postingIndex + 1],
                }
            }
        }
    } catch {
        // Invalid URL
    }
    return null
}
