import { ATSAdapter, ApplicationPayload, SubmissionResult } from './types'
import { parseAshbyUrl } from '../ats-detector'

/**
 * Ashby Job Board Adapter
 * 
 * Ashby's main API (applicationForm.submit) requires per-company API keys
 * with candidatesWrite permission, which means only the hiring company
 * can grant access.
 * 
 * This adapter uses Ashby's public posting page form submission endpoint:
 *   POST https://jobs.ashbyhq.com/{company}/application/submit
 * 
 * URL format in our DB:
 *   https://jobs.ashbyhq.com/{company}/{job_id}
 */

export class AshbyAdapter implements ATSAdapter {
    readonly name = 'ashby_api'

    async discoverQuestions(applyUrl: string): Promise<any[]> {
        const parsed = parseAshbyUrl(applyUrl)
        if (!parsed) return []
        
        try {
            const url = `https://api.ashbyhq.com/posting-api/job-board/${parsed.company}/posting/${parsed.jobId}`
            const res = await fetch(url)
            if (!res.ok) return []
            
            const data = await res.json()
            const customQuestions: any[] = []
            
            if (data.applicationFormDefinition && data.applicationFormDefinition.fields) {
                // Filter out standard fields
                const standardFields = ['name', 'email', 'phone', 'resume', 'coverLetter', 'linkedInUrl', 'websiteUrl', 'githubUrl', 'location']
                
                for (const field of data.applicationFormDefinition.fields) {
                    if (!standardFields.includes(field.path)) {
                        customQuestions.push({
                            id: field.path,
                            label: field.title || field.label || field.path,
                            type: field.type || 'short_text',
                            required: field.isRequired || false,
                            options: field.selectableValues?.map((v: any) => v.label || v.value) || undefined
                        })
                    }
                }
            }
            return customQuestions
        } catch (e) {
            console.error('[Ashby] Failed to discover questions:', e)
            return []
        }
    }

    async submit(applyUrl: string, payload: ApplicationPayload): Promise<SubmissionResult> {
        const parsed = parseAshbyUrl(applyUrl)

        if (!parsed) {
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: `Could not parse Ashby URL: ${applyUrl}`,
            }
        }

        const { company, jobId } = parsed

        try {
            // Ashby's posting API form submission endpoint
            // This mimics what happens when a candidate fills out the form on the Ashby job page
            const formData = new FormData()

            // Standard Ashby form fields
            formData.append('_ashby_jid', jobId)
            formData.append('name', payload.fullName)
            formData.append('email', payload.email)
            if (payload.phone) formData.append('phone', payload.phone)
            if (payload.linkedinUrl) formData.append('linkedInUrl', payload.linkedinUrl)
            if (payload.portfolioUrl) formData.append('websiteUrl', payload.portfolioUrl)
            if (payload.githubUrl) formData.append('githubUrl', payload.githubUrl)
            if (payload.coverLetter) formData.append('coverLetter', payload.coverLetter)
            if (payload.resumeContent) {
                const blob = new Blob([payload.resumeContent], { type: 'text/plain' })
                formData.append('resume', blob, 'resume.txt')
            }

            // Location data
            if (payload.city || payload.state) {
                const location: Record<string, string> = {}
                if (payload.city) location.city = payload.city
                if (payload.state) location.region = payload.state
                if (payload.country) location.country = payload.country || 'US'
                formData.append('location', JSON.stringify(location))
            }

            // Source tracking
            if (payload.howDidYouHear) {
                formData.append('source', payload.howDidYouHear)
            }

            // Custom Questions
            if (payload.customQuestions) {
                Object.entries(payload.customQuestions).forEach(([key, value]) => {
                    formData.append(key, value.toString())
                })
            }

            // Attempt submission via Ashby's posting API
            const submitUrl = `https://api.ashbyhq.com/posting-api/job-board/${company}/application/submit`

            console.log(`[Ashby] Submitting to: ${submitUrl}`)

            const response = await fetch(submitUrl, {
                method: 'POST',
                body: formData,
                headers: {
                    'Origin': 'https://jobs.ashbyhq.com',
                    'Referer': applyUrl,
                },
            })

            if (!response.ok) {
                const errorBody = await response.text()
                console.error(`[Ashby] Submission failed: ${response.status}`, errorBody)

                // If the public posting API doesn't accept submissions,
                // route to manual queue with a direct link
                if (response.status === 403 || response.status === 401 || response.status === 404) {
                    console.log(`[Ashby] Routing to manual queue: ${applyUrl}`)
                    return {
                        success: false,
                        status: 'manual_required',
                        submissionMethod: this.name,
                        errorMessage: `Ashby posting API not available for ${company}. Apply manually at: ${applyUrl}`,
                    }
                }

                return {
                    success: false,
                    status: 'failed',
                    submissionMethod: this.name,
                    errorMessage: `HTTP ${response.status}: ${errorBody.slice(0, 200)}`,
                }
            }

            const result = await response.json()

            if (result.success === false) {
                console.error('[Ashby] Validation errors:', result.errors)
                return {
                    success: false,
                    status: 'failed',
                    submissionMethod: this.name,
                    errorMessage: `Validation: ${JSON.stringify(result.errors || result.error || 'Unknown').slice(0, 200)}`,
                }
            }

            console.log(`[Ashby] Application submitted for ${company}/${jobId}`)

            return {
                success: true,
                status: 'submitted',
                submissionMethod: this.name,
                externalId: result.applicationId?.toString(),
            }
        } catch (error) {
            console.error('[Ashby] Submission error:', error)

            // On any network/parsing error, gracefully fall back to manual
            return {
                success: false,
                status: 'manual_required',
                submissionMethod: this.name,
                errorMessage: `Ashby adapter error. Apply manually: ${applyUrl}`,
            }
        }
    }


}
