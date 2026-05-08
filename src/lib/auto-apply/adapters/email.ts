import { ATSAdapter, ApplicationPayload, SubmissionResult } from './types'
import { parseEmailUrl } from '../ats-detector'
import { sendBrevoEmail } from '@/lib/email'

/**
 * Email-Based Application Adapter
 * 
 * For jobs that provide a mailto: link or email address as the apply method.
 * Composes a professional email with the cover letter as the body
 * and sends it via the existing Brevo email infrastructure.
 */

export class EmailAdapter implements ATSAdapter {
    readonly name = 'email'
    readonly requiresCoverLetter = true

    async submit(applyUrl: string, payload: ApplicationPayload): Promise<SubmissionResult> {
        const recipientEmail = parseEmailUrl(applyUrl)

        if (!recipientEmail) {
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: `Could not parse email from URL: ${applyUrl}`,
            }
        }

        try {
            // ── Compose Professional Application Email ──
            const subject = `Application: ${payload.fullName}`

            const htmlContent = this.buildEmailHTML(payload)

            const result = await sendBrevoEmail({
                to: [{ email: recipientEmail }],
                subject,
                htmlContent,
                sender: {
                    name: payload.fullName,
                    email: payload.email,
                },
            })

            if (!result.success) {
                console.error('[Email Adapter] Send failed:', result.error)
                return {
                    success: false,
                    status: 'failed',
                    submissionMethod: this.name,
                    errorMessage: `Email send failed: ${JSON.stringify(result.error).slice(0, 200)}`,
                }
            }

            console.log(`[Email Adapter] Application email sent to ${recipientEmail}`)

            return {
                success: true,
                status: 'submitted',
                submissionMethod: this.name,
            }
        } catch (error) {
            console.error('[Email Adapter] Error:', error)
            return {
                success: false,
                status: 'failed',
                submissionMethod: this.name,
                errorMessage: error instanceof Error ? error.message : 'Unknown error',
            }
        }
    }

    private buildEmailHTML(payload: ApplicationPayload): string {
        const contactInfo = [
            payload.email,
            payload.phone,
            payload.linkedinUrl ? `LinkedIn: ${payload.linkedinUrl}` : '',
            payload.portfolioUrl ? `Portfolio: ${payload.portfolioUrl}` : '',
            payload.githubUrl ? `GitHub: ${payload.githubUrl}` : '',
            payload.city && payload.state ? `${payload.city}, ${payload.state}` : '',
        ].filter(Boolean).join(' | ')

        const coverLetter = payload.coverLetter || 'Please find my resume attached. I am very interested in this role and believe my experience and skills make me a strong candidate.'

        return `
<!DOCTYPE html>
<html>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto;">
    <p>Dear Hiring Team,</p>
    
    ${coverLetter.split('\n').map(p => `<p>${p}</p>`).join('')}
    
    <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;">
    
    <p style="font-size: 14px; color: #666;">
        <strong>${payload.fullName}</strong><br>
        ${contactInfo}
    </p>
    
    <p style="font-size: 12px; color: #999;">
        Sent via OnlyRemote.org
    </p>
</body>
</html>`
    }
}
