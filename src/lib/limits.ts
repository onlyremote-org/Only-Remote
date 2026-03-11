import { createClient } from '@/lib/supabase/server'
import { MAX_FREE_SCANS, MAX_FREE_COVER_LETTERS, UsageType } from './shared-limits'

export { MAX_FREE_SCANS, MAX_FREE_COVER_LETTERS }
export type { UsageType }

export async function checkUsageLimit(userId: string, type: UsageType) {
    const supabase = await createClient()

    // Fetch profile
    const { data: profile, error } = await supabase
        .from('profiles')
        .select('subscription_tier, resume_scans_count, cover_letters_count, usage_reset_date, is_premium, subscription_period_end')
        .eq('id', userId)
        .single()

    if (error || !profile) {
        throw new Error('Failed to fetch user profile')
    }

    const now = new Date()

    // Pro users are unlimited IF they are premium AND their period hasn't ended
    // This allows them to use features until the end of their month even if they cancel early
    const periodEnd = profile.subscription_period_end ? new Date(profile.subscription_period_end) : null
    const hasActivePro = profile.is_premium === true && (!periodEnd || now < periodEnd)

    if (hasActivePro) {
        return { allowed: true, limit: Infinity, count: 0 }
    }

    // Free User Logic
    const lastReset = profile.usage_reset_date ? new Date(profile.usage_reset_date) : new Date(0)

    // Check if we need to reset (if last reset was more than 30 days ago)
    const daysSinceReset = (now.getTime() - lastReset.getTime()) / (1000 * 60 * 60 * 24)

    if (daysSinceReset >= 30) {
        // Reset counts
        await supabase.from('profiles').update({
            resume_scans_count: 0,
            cover_letters_count: 0,
            usage_reset_date: now.toISOString()
        }).eq('id', userId)

        // Return fresh state
        return {
            allowed: true,
            limit: type === 'resume_scan' ? MAX_FREE_SCANS : MAX_FREE_COVER_LETTERS,
            count: 0
        }
    }

    // Check limits
    const currentCount = type === 'resume_scan' ? (profile.resume_scans_count || 0) : (profile.cover_letters_count || 0)
    const limit = type === 'resume_scan' ? MAX_FREE_SCANS : MAX_FREE_COVER_LETTERS

    if (currentCount >= limit) {
        return { allowed: false, limit, count: currentCount }
    }

    return { allowed: true, limit, count: currentCount }
}

export async function incrementUsage(userId: string, type: UsageType) {
    const supabase = await createClient()

    // We strictly increment, assuming checkUsageLimit was called before.
    const column = type === 'resume_scan' ? 'resume_scans_count' : 'cover_letters_count'

    // Fetch current count explicitly
    const { data, error } = await supabase.from('profiles').select(column).eq('id', userId).single()

    if (error) {
        console.error('Error fetching current usage:', error)
        return
    }

    // Explicitly cast to any or record to access dynamic column
    const current = (data as Record<string, any>)?.[column] || 0
    const next = current + 1

    const { error: updateError } = await supabase
        .from('profiles')
        .update({ [column]: next })
        .eq('id', userId)

    if (updateError) {
        console.error('Error incrementing usage:', updateError)
    }
}
