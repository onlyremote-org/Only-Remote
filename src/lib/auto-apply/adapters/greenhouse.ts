import { ATSAdapter, ApplicationPayload, SubmissionResult } from './types'
import { parseGreenhouseUrl } from '../ats-detector'

/**
 * Greenhouse Job Board API Adapter
 * 
 * Docs: https://developers.greenhouse.io/job-board.html
 * 
 * The Greenhouse Job Board API is FREE and PUBLIC — no API key needed.
 * It allows programmatic application submission to any company using Greenhouse
 * that has their job board API enabled.
 * 
 * Endpoint: POST https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs/{job_id}/applications
 * Content-Type: multipart/form-data
 */

const GREENHOUSE_API_BASE = 'https://boards-api.greenhouse.io/v1/boards'

// Greenhouse uses numeric IDs for demographic fields
const GENDER_MAP: Record<string, string> = {
    male: '1',
    female: '2',
    non_binary: '4',
    prefer_not_to_say: '3',
}

const RACE_MAP: Record<string, string> = {
    hispanic_latino: '1',
    white: '2',
    black_african_american: '3',
    native_american: '4',
    asian: '5',
    pacific_islander: '6',
    two_or_more: '7',
    prefer_not_to_say: '8',
}

const VETERAN_MAP: Record<string, string> = {
    not_veteran: '1',
    veteran: '2',
    prefer_not_to_say: '3',
}

const DISABILITY_MAP: Record<string, string> = {
    yes: '1',
    no: '2',
    prefer_not_to_say: '3',
}

export class GreenhouseAdapter implements ATSAdapter {
    readonly name = 'greenhouse_api'

    async submit(applyUrl: string, payload: ApplicationPayload): Promise<SubmissionResult> {
        const parsed = parseGreenhouseUrl(applyUrl)

        if (!parsed) {
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: `Could not parse Greenhouse URL: ${applyUrl}`,
            }
        }

        const { boardToken, jobId } = parsed

        try {
            // ── Step 1: Submit the main application ──
            const formData = new FormData()

            // Required fields
            formData.append('first_name', payload.fullName.split(' ')[0] || '')
            formData.append('last_name', payload.fullName.split(' ').slice(1).join(' ') || '')
            formData.append('email', payload.email)

            // Optional fields
            if (payload.phone) formData.append('phone', payload.phone)
            if (payload.coverLetter) formData.append('cover_letter', payload.coverLetter)
            if (payload.resumeContent) formData.append('resume_text', payload.resumeContent)
            if (payload.linkedinUrl) formData.append('linked_in_profile_url', payload.linkedinUrl)
            if (payload.portfolioUrl) formData.append('website_url', payload.portfolioUrl)

            // Custom Questions
            if (payload.customQuestions) {
                Object.entries(payload.customQuestions).forEach(([key, value]) => {
                    formData.append(key, value.toString())
                })
            }

            if (payload.city && payload.state) {
                formData.append('location', `${payload.city}, ${payload.state}`)
            }

            // "How did you hear about this job?"
            if (payload.howDidYouHear) {
                formData.append('mapped_url_token', payload.howDidYouHear)
            }

            const applicationUrl = `${GREENHOUSE_API_BASE}/${boardToken}/jobs/${jobId}`

            console.log(`[Greenhouse] Submitting to: ${applicationUrl}`)

            const response = await fetch(applicationUrl, {
                method: 'POST',
                body: formData,
            })

            if (!response.ok) {
                const errorBody = await response.text()
                console.error(`[Greenhouse] Application failed: ${response.status}`, errorBody)
                return {
                    success: false,
                    status: 'failed',
                    submissionMethod: this.name,
                    errorMessage: `HTTP ${response.status}: ${errorBody.slice(0, 200)}`,
                }
            }

            const result = await response.json()
            console.log(`[Greenhouse] Application submitted. ID: ${result.id}`)

            // ── Step 2: Submit EEOC data (voluntary, separate endpoint) ──
            await this.submitEEOC(boardToken, jobId, result.id, payload)

            return {
                success: true,
                status: 'submitted',
                submissionMethod: this.name,
                externalId: result.id?.toString(),
            }
        } catch (error) {
            console.error('[Greenhouse] Submission error:', error)
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: error instanceof Error ? error.message : 'Unknown error',
            }
        }
    }

    /**
     * Submit EEOC/EEO self-identification data.
     * This uses a separate endpoint and does NOT affect hiring decisions.
     * Failures here should not fail the overall application.
     */
    private async submitEEOC(
        boardToken: string,
        jobId: string,
        applicationId: string,
        payload: ApplicationPayload
    ): Promise<void> {
        // Only submit if user provided at least one EEO field
        const hasEEO = payload.gender || payload.raceEthnicity || payload.veteranStatus || payload.disabilityStatus
        if (!hasEEO) return

        try {
            const eeocData: Record<string, string> = {
                application_id: applicationId,
            }

            if (payload.gender && payload.gender !== 'prefer_not_to_say') {
                eeocData.gender = GENDER_MAP[payload.gender] || GENDER_MAP.prefer_not_to_say
            }
            if (payload.raceEthnicity && payload.raceEthnicity !== 'prefer_not_to_say') {
                eeocData.race = RACE_MAP[payload.raceEthnicity] || RACE_MAP.prefer_not_to_say
            }
            if (payload.veteranStatus && payload.veteranStatus !== 'prefer_not_to_say') {
                eeocData.veteran_status = VETERAN_MAP[payload.veteranStatus] || VETERAN_MAP.prefer_not_to_say
            }
            if (payload.disabilityStatus && payload.disabilityStatus !== 'prefer_not_to_say') {
                eeocData.disability_status = DISABILITY_MAP[payload.disabilityStatus] || DISABILITY_MAP.prefer_not_to_say
            }

            const eeocUrl = `${GREENHOUSE_API_BASE}/${boardToken}/jobs/${jobId}/eeoc`

            await fetch(eeocUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(eeocData),
            })

            console.log(`[Greenhouse] EEOC data submitted for application ${applicationId}`)
        } catch (error) {
            // EEOC submission failure should not fail the application
            console.warn('[Greenhouse] EEOC submission failed (non-blocking):', error)
        }
    }
}
