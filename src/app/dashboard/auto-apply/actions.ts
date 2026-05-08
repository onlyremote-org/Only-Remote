'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { processUser } from '@/lib/auto-apply/pipeline'

export async function saveAutoApplyProfile(formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    // Check if user is Pro
    const { data: profile } = await supabase
        .from('profiles')
        .select('is_premium, subscription_period_end')
        .eq('id', user.id)
        .single()

    const now = new Date()
    const periodEnd = profile?.subscription_period_end ? new Date(profile.subscription_period_end) : null
    const isPro = profile?.is_premium === true && (!periodEnd || now < periodEnd)

    if (!isPro) {
        return { error: 'Auto-Apply is a Pro feature. Please upgrade to Pro to continue.' }
    }

    const data = {
        user_id: user.id,
        enabled: formData.get('enabled') === 'true',

        // Basic Info
        full_name: formData.get('full_name') as string,
        email: formData.get('email') as string,
        phone: formData.get('phone') as string || null,
        address_line1: formData.get('address_line1') as string || null,
        city: formData.get('city') as string || null,
        state: formData.get('state') as string || null,
        zip_code: formData.get('zip_code') as string || null,
        country: formData.get('country') as string || 'US',

        // Professional Links
        linkedin_url: formData.get('linkedin_url') as string || null,
        portfolio_url: formData.get('portfolio_url') as string || null,
        github_url: formData.get('github_url') as string || null,

        // Job Fit
        years_of_experience: formData.get('years_of_experience') ? parseInt(formData.get('years_of_experience') as string) : null,
        work_authorization: formData.get('work_authorization') as string || null,
        willing_to_relocate: formData.get('willing_to_relocate') === 'true',
        salary_expectation_min: formData.get('salary_expectation_min') ? parseInt(formData.get('salary_expectation_min') as string) : null,
        salary_expectation_max: formData.get('salary_expectation_max') ? parseInt(formData.get('salary_expectation_max') as string) : null,
        earliest_start_date: formData.get('earliest_start_date') as string || null,

        // Cover Letter
        cover_letter_tone: formData.get('cover_letter_tone') as string || 'professional',

        // EEO (Voluntary)
        gender: formData.get('gender') as string || 'prefer_not_to_say',
        race_ethnicity: formData.get('race_ethnicity') as string || 'prefer_not_to_say',
        veteran_status: formData.get('veteran_status') as string || 'prefer_not_to_say',
        disability_status: formData.get('disability_status') as string || 'prefer_not_to_say',

        // Pipeline Config
        daily_limit: formData.get('daily_limit') ? parseInt(formData.get('daily_limit') as string) : 5,
        min_match_score: formData.get('min_match_score') ? parseInt(formData.get('min_match_score') as string) : 70,

        // Resume
        active_resume_id: formData.get('active_resume_id') as string || null,

        updated_at: new Date().toISOString(),
    }

    // Upsert — insert if new, update if exists
    const { error } = await supabase
        .from('auto_apply_profiles')
        .upsert(data, { onConflict: 'user_id' })

    if (error) {
        console.error('Error saving auto-apply profile:', error)
        return { error: error.message }
    }

    // Also update the profiles.auto_apply_enabled flag for the CRON pipeline
    await supabase
        .from('profiles')
        .update({ auto_apply_enabled: data.enabled })
        .eq('id', user.id)

    revalidatePath('/dashboard/auto-apply')
    return { success: true }
}

export async function toggleAutoApply(enabled: boolean) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { error: 'Not authenticated' }

    // Update both tables
    const { error: profileError } = await supabase
        .from('auto_apply_profiles')
        .update({ enabled, updated_at: new Date().toISOString() })
        .eq('user_id', user.id)

    if (profileError) {
        return { error: profileError.message }
    }

    await supabase
        .from('profiles')
        .update({ auto_apply_enabled: enabled })
        .eq('id', user.id)

    revalidatePath('/dashboard/auto-apply')
    return { success: true }
}

export async function triggerTestAutoApply() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) return { error: 'Not authenticated' }

    // Check if user is Pro
    const { data: profile } = await supabase
        .from('profiles')
        .select('id, full_name, email, job_preferences, is_premium, subscription_period_end')
        .eq('id', user.id)
        .single()

    const now = new Date()
    const periodEnd = profile?.subscription_period_end ? new Date(profile.subscription_period_end) : null
    const isPro = profile?.is_premium === true && (!periodEnd || now < periodEnd)

    if (!isPro) {
        return { error: 'Test Auto-Apply is only available for Pro users.' }
    }

    try {
        const adminSupabase = createAdminClient()
        // We run in dry_run: false for a "Real Test"
        const result = await processUser(adminSupabase, profile, false)
        
        revalidatePath('/dashboard/auto-apply/history')
        return { success: true, result }
    } catch (error) {
        console.error('Error triggering test auto-apply:', error)
        return { error: error instanceof Error ? error.message : 'Unknown error' }
    }
}
