import { ATSAdapter, ApplicationPayload, SubmissionResult } from './types'

/**
 * Generic Manual Adapter
 * 
 * Used for platforms that don't allow public, anonymous API submissions
 * or require human interaction (Captchas, Login Walls).
 * 
 * It marks the application as "manual_required" so the user is notified
 * and given a direct link to apply.
 */
export class ManualAdapter implements ATSAdapter {
    constructor(private platformName: string) {}

    get name() {
        return `${this.platformName}_manual`
    }

    async submit(applyUrl: string, payload: ApplicationPayload): Promise<SubmissionResult> {
        console.log(`[${this.platformName}] Queued for manual application: ${applyUrl}`)

        return {
            success: false,
            status: 'manual_required',
            submissionMethod: this.name,
            errorMessage: `${this.platformName} requires manual application due to authentication or captcha requirements. Apply at: ${applyUrl}`,
        }
    }
}
