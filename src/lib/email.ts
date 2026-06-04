import { Resend } from 'resend'

let resendPrimary: Resend | null = null
let resendSecondary: Resend | null = null

export interface EmailParams {
    to: string | { email: string; name?: string }[]
    subject: string
    html: string
    sender?: { email: string; name: string }
}

/**
 * Unified Email Sender with Load Balancing and Failover
 * Alternates between primary Resend, secondary Resend, and Brevo to preserve limits.
 */
export async function sendSmartEmail(params: EmailParams) {
    const providers = []
    if (process.env.RESEND_API_KEY) providers.push('resend_primary')
    if (process.env.RESEND_API_KEY2) providers.push('resend_secondary')
    if (process.env.BREVO_API_KEY) providers.push('brevo')

    if (providers.length === 0) {
        return { success: false, error: 'No email providers configured' }
    }

    // Randomize starting provider to balance load
    const shuffledProviders = providers.sort(() => Math.random() - 0.5)
    
    let lastError = null

    for (const provider of shuffledProviders) {
        try {
            console.log(`[Email] Attempting to send via ${provider}...`)
            
            if (provider === 'resend_primary') {
                const result = await sendWithResendPrimary(params)
                if (result.success) return result
                lastError = result.error
            } else if (provider === 'resend_secondary') {
                const result = await sendWithResendSecondary(params)
                if (result.success) return result
                lastError = result.error
            } else {
                const result = await sendWithBrevo(params)
                if (result.success) return result
                lastError = result.error
            }
        } catch (error) {
            console.error(`[Email] ${provider} failed:`, error)
            lastError = error
        }
    }

    return { success: false, error: lastError || 'All email providers failed' }
}

async function sendWithResendPrimary(params: EmailParams) {
    if (!process.env.RESEND_API_KEY) {
        return { success: false, error: 'Missing RESEND_API_KEY' }
    }

    if (!resendPrimary) {
        resendPrimary = new Resend(process.env.RESEND_API_KEY)
    }

    try {
        const toEmail = typeof params.to === 'string' 
            ? params.to 
            : params.to.map(t => t.email).join(', ')

        const data = await resendPrimary.emails.send({
            from: params.sender ? `${params.sender.name} <${params.sender.email}>` : 'Only Remote <no-reply@onlyremote.org>',
            to: toEmail,
            subject: params.subject,
            html: params.html,
        })

        return { success: true, data }
    } catch (error) {
        return { success: false, error }
    }
}

async function sendWithResendSecondary(params: EmailParams) {
    if (!process.env.RESEND_API_KEY2) {
        return { success: false, error: 'Missing RESEND_API_KEY2' }
    }

    if (!resendSecondary) {
        resendSecondary = new Resend(process.env.RESEND_API_KEY2)
    }

    try {
        const toEmail = typeof params.to === 'string' 
            ? params.to 
            : params.to.map(t => t.email).join(', ')

        const data = await resendSecondary.emails.send({
            from: params.sender ? `${params.sender.name} <${params.sender.email}>` : 'Only Remote <no-reply@onlyremote.org>',
            to: toEmail,
            subject: params.subject,
            html: params.html,
        })

        return { success: true, data }
    } catch (error) {
        return { success: false, error }
    }
}

async function sendWithBrevo(params: EmailParams) {
    const BREVO_API_KEY = process.env.BREVO_API_KEY
    if (!BREVO_API_KEY) {
        return { success: false, error: 'Missing BREVO_API_KEY' }
    }

    try {
        const toList = typeof params.to === 'string' 
            ? [{ email: params.to }] 
            : params.to

        const response = await fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
                'accept': 'application/json',
                'api-key': BREVO_API_KEY,
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                sender: params.sender || { name: 'Only Remote', email: process.env.NEXT_PUBLIC_Support_Email || 'noreply@onlyremote.org' },
                to: toList,
                subject: params.subject,
                htmlContent: params.html,
            }),
        })

        if (!response.ok) {
            const error = await response.json()
            return { success: false, error }
        }

        const data = await response.json()
        return { success: true, data }
    } catch (error) {
        return { success: false, error }
    }
}

// ─── Legacy Helpers (Keep for compatibility) ─────────────────────

export async function sendEmail(params: { to: string; subject: string; html: string }) {
    return sendSmartEmail(params)
}

export async function sendBrevoEmail(params: any) {
    return sendSmartEmail({
        to: params.to,
        subject: params.subject,
        html: params.htmlContent,
        sender: params.sender
    })
}
