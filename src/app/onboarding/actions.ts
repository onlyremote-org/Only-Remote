'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export async function completeOnboarding(_prevState: any, formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    const preferences = JSON.parse(formData.get('preferences') as string || '[]')
    const plan = formData.get('plan') as string
    const emailNotifications = formData.get('email_notifications') === 'true'

    if (plan === 'free') {
        // Save preferences but DO NOT complete onboarding yet. Redirect to special offer.
        const { error } = await supabase
            .from('profiles')
            .update({
                job_preferences: preferences,
                subscription_tier: 'free',
                subscription_status: 'active',
                email_notifications: emailNotifications,
                updated_at: new Date().toISOString(),
            })
            .eq('id', user.id)

        if (error) {
            return { error: error.message }
        }

        revalidatePath('/onboarding')
        redirect('/onboarding/special-offer')
    }

    // Pro plan logic: complete onboarding and redirect to Gumroad
    const { error } = await supabase
        .from('profiles')
        .update({
            job_preferences: preferences,
            subscription_tier: 'free', // Webhook upgrades this later
            subscription_status: 'active',
            email_notifications: emailNotifications,
            onboarding_completed: true,
            updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

    if (error) {
        return { error: error.message }
    }

    await supabase.auth.updateUser({
        data: { onboarding_completed: true }
    })

    try {
        const { sendOnboardingCompleteEmail } = await import('@/lib/email/events')
        const fullName = user.user_metadata.full_name || ''
        const firstName = fullName.split(' ')[0]
        if (user.email) {
            await sendOnboardingCompleteEmail(user.email, firstName)
        }
    } catch (e) {
        console.error('Failed to send onboarding email:', e)
    }

    revalidatePath('/jobs')
    revalidatePath('/pricing')

    const permalink = formData.get('permalink') as string || process.env.GUMROAD_PRODUCT_ID
    redirect(`https://gum.co/${permalink}?wanted=true&userid=${user.id}`)
}

export async function claimSpecialOffer() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    // Mark onboarding complete
    const { error } = await supabase
        .from('profiles')
        .update({
            onboarding_completed: true,
            updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

    if (error) {
        return { error: error.message }
    }

    await supabase.auth.updateUser({
        data: { onboarding_completed: true }
    })

    try {
        const { sendOnboardingCompleteEmail } = await import('@/lib/email/events')
        const fullName = user.user_metadata.full_name || ''
        const firstName = fullName.split(' ')[0]
        if (user.email) {
            await sendOnboardingCompleteEmail(user.email, firstName)
        }
    } catch (e) {
        console.error('Failed to send onboarding email:', e)
    }

    // eajxq is the legacy monthly plan ($5.99)
    redirect(`https://gum.co/eajxq?wanted=true&userid=${user.id}`)
}

export async function acceptFreePlan() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    // Mark onboarding complete
    const { error } = await supabase
        .from('profiles')
        .update({
            onboarding_completed: true,
            updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

    if (error) {
        return { error: error.message }
    }

    await supabase.auth.updateUser({
        data: { onboarding_completed: true }
    })

    try {
        const { sendOnboardingCompleteEmail } = await import('@/lib/email/events')
        const fullName = user.user_metadata.full_name || ''
        const firstName = fullName.split(' ')[0]
        if (user.email) {
            await sendOnboardingCompleteEmail(user.email, firstName)
        }
    } catch (e) {
        console.error('Failed to send onboarding email:', e)
    }

    revalidatePath('/jobs')
    redirect('/jobs')
}

