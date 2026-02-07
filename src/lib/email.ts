import { Resend } from 'resend'

const resend = new Resend(process.env.RESEND_API_KEY)

export async function sendEmail({
    to,
    subject,
    html,
}: {
    to: string
    subject: string
    html: string
}) {
    try {
        const data = await resend.emails.send({
            from: 'Only Remote <no-reply@onlyremote.org>',
            to,
            subject,
            html,
        })

        return { success: true, data }
    } catch (error) {
        console.error('Error sending email:', error)
        return { success: false, error }
    }
}
// Brevo API Logic
interface BrevoEmailParams {
    to: { email: string; name?: string }[]
    subject: string
    htmlContent: string
    sender?: { email: string; name: string }
}

export async function sendBrevoEmail(params: BrevoEmailParams) {
    const BREVO_API_KEY = process.env.BREVO_API_KEY
    if (!BREVO_API_KEY) {
        console.error('Missing BREVO_API_KEY')
        return { success: false, error: 'Missing BREVO_API_KEY' }
    }

    try {
        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
                'accept': 'application/json',
                'api-key': BREVO_API_KEY,
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                sender: params.sender || { name: 'Only Remote', email: process.env.NEXT_PUBLIC_Support_Email || 'noreply@onlyremote.org' },
                to: params.to,
                subject: params.subject,
                htmlContent: params.htmlContent,
            }),
        })

        if (!response.ok) {
            const error = await response.json()
            console.error('Brevo API Error:', error)
            return { success: false, error }
        }

        const data = await response.json()
        return { success: true, data }
    } catch (error) {
        console.error('Error sending Brevo email:', error)
        return { success: false, error }
    }
}
