'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { sendSubscriptionChangedEmail } from '@/lib/email/events'

export async function updateSubscription(planId: string, status: 'active' | 'cancelled' | 'trialing' = 'active') {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    // 1. Update Profile/Subscription in DB
    // Note: In a real app, this would likely be triggered by a Stripe webhook.
    // We update the profile to reflect the new tier.
    const { error } = await supabase
        .from('profiles')
        .update({
            subscription_tier: planId,
            subscription_status: status,
            updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

    if (error) {
        return { error: error.message }
    }

    // 2. Send Email
    try {
        // Fetch user name for email
        const { data: profile } = await supabase
            .from('profiles')
            .select('full_name')
            .eq('id', user.id)
            .single()

        const firstName = profile?.full_name?.split(' ')[0]

        let emailStatus: 'started' | 'updated' | 'cancelled' = 'updated'
        if (status === 'cancelled') emailStatus = 'cancelled'
        else if (status === 'active' || status === 'trialing') emailStatus = 'started' // Simplified logic

        if (user.email) {
            await sendSubscriptionChangedEmail(
                user.email,
                firstName,
                planId === 'pro' ? 'Pro' : 'Free',
                emailStatus
            )
        }
    } catch (e) {
        console.error('Failed to send subscription email:', e)
    }


    revalidatePath('/dashboard/subscription')
    return { success: true }
}

export async function cancelSubscription() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    // 1. Get Subscription ID
    const { data: profile } = await supabase
        .from('profiles')
        .select('gumroad_subscription_id')
        .eq('id', user.id)
        .single()

    if (!profile?.gumroad_subscription_id) {
        return { error: 'No active subscription found to cancel.' }
    }

    // 2. Call Gumroad API
    try {
        const { cancelGumroadSubscription } = await import('@/lib/gumroad')
        await cancelGumroadSubscription(profile.gumroad_subscription_id)
    } catch (e) {
        return { error: 'Failed to communicate with Gumroad. Please try again or contact support.' }
    }

    // 3. Update Local DB
    // We set it to 'canceled' immediately. 
    // Ideally, we'd wait for Gumroad's webhook to confirm 'cancellation', 
    // but updating UI immediately is better UX.
    const { error } = await supabase
        .from('profiles')
        .update({
            subscription_status: 'canceled', // or 'cancelled' depending on your preference/enum
            subscription_tier: 'free',     // Assuming immediate downgrade or just marking as canceled
            updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

    if (error) {
        return { error: 'Subscription canceled at Gumroad, but local update failed: ' + error.message }
    }

    // 4. Send Email (Optional - handled by updateSubscription usually or webhook)

    revalidatePath('/dashboard/subscription')
    return { success: true }
}
