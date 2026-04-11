import { ATSAdapter, ApplicationPayload, SubmissionResult } from './types'
import { parseLeverUrl } from '../ats-detector'

/**
 * Lever Postings API Adapter
 * 
 * Docs: https://hire.lever.co/developer/documentation#postings-api
 * 
 * The Lever Postings API is FREE and PUBLIC — no API key needed.
 * It allows programmatic application submission to any company using Lever.
 * 
 * Endpoint: POST https://api.lever.co/v0/postings/{company}/{posting_id}
 * Content-Type: multipart/form-data
 * (Note: Lever uses a query param ?key=... for API key, but the postings API 
 *  is public for application submission.)
 */

const LEVER_API_BASE = 'https://api.lever.co/v0/postings'

export class LeverAdapter implements ATSAdapter {
    readonly name = 'lever_api'

    async submit(applyUrl: string, payload: ApplicationPayload): Promise<SubmissionResult> {
        const parsed = parseLeverUrl(applyUrl)

        if (!parsed) {
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: `Could not parse Lever URL: ${applyUrl}`,
            }
        }

        const { company, postingId } = parsed

        try {
            const formData = new FormData()

            // Required fields
            formData.append('name', payload.fullName)
            formData.append('email', payload.email)

            // Optional fields
            if (payload.phone) formData.append('phone', payload.phone)
            if (payload.coverLetter) formData.append('comments', payload.coverLetter)

            // URLs — Lever accepts these as structured "urls" fields
            if (payload.linkedinUrl) formData.append('urls[LinkedIn]', payload.linkedinUrl)
            if (payload.portfolioUrl) formData.append('urls[Portfolio]', payload.portfolioUrl)
            if (payload.githubUrl) formData.append('urls[GitHub]', payload.githubUrl)

            // Source tracking
            if (payload.howDidYouHear) {
                formData.append('source', payload.howDidYouHear)
            }

            // Extra fields → Lever uses "cards" for additional structured data
            const cards: Record<string, string> = {}
            if (payload.workAuthorization) cards['Work Authorization'] = payload.workAuthorization
            if (payload.yearsOfExperience !== undefined) cards['Years of Experience'] = String(payload.yearsOfExperience)
            if (payload.city && payload.state) cards['Location'] = `${payload.city}, ${payload.state}`
            if (payload.salaryExpectationMin || payload.salaryExpectationMax) {
                const salary = [payload.salaryExpectationMin, payload.salaryExpectationMax].filter(Boolean).join(' - ')
                cards['Salary Expectations'] = `$${salary}`
            }

            // Add cards as JSON in comments if there are any
            if (Object.keys(cards).length > 0) {
                const existingComments = payload.coverLetter || ''
                const cardsText = Object.entries(cards)
                    .map(([key, val]) => `${key}: ${val}`)
                    .join('\n')
                formData.set('comments', `${existingComments}\n\n--- Additional Information ---\n${cardsText}`)
            }

            // EEO data — Lever accepts these as survey responses
            if (payload.gender) formData.append('survey_responses[gender]', payload.gender)
            if (payload.raceEthnicity) formData.append('survey_responses[race]', payload.raceEthnicity)
            if (payload.veteranStatus) formData.append('survey_responses[veteran]', payload.veteranStatus)
            if (payload.disabilityStatus) formData.append('survey_responses[disability]', payload.disabilityStatus)

            const submissionUrl = `${LEVER_API_BASE}/${company}/${postingId}`

            console.log(`[Lever] Submitting to: ${submissionUrl}`)

            const response = await fetch(submissionUrl, {
                method: 'POST',
                body: formData,
            })

            if (!response.ok) {
                const errorBody = await response.text()
                console.error(`[Lever] Application failed: ${response.status}`, errorBody)
                return {
                    success: false,
                    status: 'failed',
                    submissionMethod: this.name,
                    errorMessage: `HTTP ${response.status}: ${errorBody.slice(0, 200)}`,
                }
            }

            const result = await response.json()
            console.log(`[Lever] Application submitted. ID: ${result.applicationId || 'N/A'}`)

            return {
                success: true,
                status: 'submitted',
                submissionMethod: this.name,
                externalId: result.applicationId?.toString(),
            }
        } catch (error) {
            console.error('[Lever] Submission error:', error)
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: error instanceof Error ? error.message : 'Unknown error',
            }
        }
    }
}
