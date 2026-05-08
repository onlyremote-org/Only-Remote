// ─── Shared Types for ATS Application Adapters ───────────────────

export type ATSType = 
    | 'greenhouse' 
    | 'lever' 
    | 'ashby' 
    | 'workday' 
    | 'smartrecruiters' 
    | 'workable' 
    | 'jazzhr' 
    | 'teamtailor' 
    | 'breezy' 
    | 'bamboohr' 
    | 'comeet' 
    | 'freshteam' 
    | 'join'
    | 'jobright'
    | 'email' 
    | 'unknown'

export type ApplicationStatus = 'pending' | 'submitted' | 'failed' | 'skipped' | 'manual_required'

export interface ATSQuestion {
    id: string
    label: string
    type: string // 'short_text', 'long_text', 'multi_select', 'boolean', 'attachment', etc.
    required: boolean
    options?: string[] // If it's a dropdown/select
}

/**
 * Payload that every adapter receives — contains all possible fields
 * that might be needed for any ATS platform.
 */
export interface ApplicationPayload {
    // Basic (always present)
    fullName: string
    email: string
    phone?: string
    coverLetter?: string

    // Resume
    resumeContent?: string       // Raw text content for email adapters
    resumeFileName?: string      // e.g. "john_doe_resume.pdf"
    resumeUrl?: string           // Direct URL or storage URL to the file

    // Professional Links
    linkedinUrl?: string
    portfolioUrl?: string
    githubUrl?: string

    // Address
    addressLine1?: string
    city?: string
    state?: string
    zipCode?: string
    country?: string

    // Job Fit
    workAuthorization?: string
    yearsOfExperience?: number
    willingToRelocate?: boolean
    salaryExpectationMin?: number
    salaryExpectationMax?: number
    earliestStartDate?: string
    howDidYouHear?: string

    // EEO Self-Identification (Voluntary)
    gender?: string
    raceEthnicity?: string
    veteranStatus?: string
    disabilityStatus?: string

    // Custom/Platform-specific questions
    customQuestions?: Record<string, string | number | boolean>
}

/**
 * Result from any adapter submission attempt.
 */
export interface SubmissionResult {
    success: boolean
    status: ApplicationStatus
    submissionMethod: string     // e.g. 'greenhouse_api', 'lever_api', 'email'
    errorMessage?: string
    externalId?: string          // ID from the ATS (if they return one)
}

/**
 * Interface that all ATS adapters must implement.
 */
export interface ATSAdapter {
    readonly name: string
    /** Set to true if the adapter strictly requires a cover letter body (e.g., email) */
    readonly requiresCoverLetter?: boolean
    
    /** 
     * Optional discovery step to find required custom questions from the ATS form.
     */
    discoverQuestions?(applyUrl: string): Promise<ATSQuestion[]>

    submit(applyUrl: string, payload: ApplicationPayload): Promise<SubmissionResult>
}
