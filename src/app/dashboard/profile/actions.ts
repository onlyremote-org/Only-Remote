'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

export async function updateProfile(formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    const fullName = formData.get('fullName') as string
    const website = formData.get('website') as string

    const { error } = await supabase
        .from('profiles')
        .update({
            full_name: fullName,
            website: website,
            updated_at: new Date().toISOString(),
        })
        .eq('id', user.id)

    if (error) {
        return { error: error.message }
    }

    revalidatePath('/dashboard/profile')
    return { success: true }
}

export async function updatePassword(formData: FormData) {
    const supabase = await createClient()
    const password = formData.get('password') as string
    const confirmPassword = formData.get('confirmPassword') as string

    if (password !== confirmPassword) {
        return { error: 'Passwords do not match' }
    }

    if (password.length < 6) {
        return { error: 'Password must be at least 6 characters' }
    }

    const { error } = await supabase.auth.updateUser({
        password: password
    })

    if (error) {
        return { error: error.message }
    }

    return { success: true }
}

export async function deleteAccount(formData: FormData) {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (!user) {
        return { error: 'Not authenticated' }
    }

    const reason = formData.get('reason') as string
    const feedback = formData.get('feedback') as string

    if (!reason) {
        return { error: 'Please select a reason for leaving' }
    }

    // 1. Log the exit survey using admin client to bypass RLS if needed
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const adminClient = createAdminClient()

    // Fetch anonymous analytics
    const { data: profile } = await adminClient
        .from('profiles')
        .select('subscription_tier, email_notifications, job_preferences, resume_scans_count, cover_letters_count')
        .eq('id', user.id)
        .single()

    const { count: savedCount } = await adminClient
        .from('saved_jobs')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)

    const { count: applyCount } = await adminClient
        .from('auto_applications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)

    const signupDate = new Date(user.created_at)
    const now = new Date()
    const diffDays = Math.floor((now.getTime() - signupDate.getTime()) / (1000 * 3600 * 24))

    const { error: surveyError } = await adminClient
        .from('exit_surveys')
        .insert({
            reason: reason,
            feedback: feedback,
            account_tier: profile?.subscription_tier || 'free',
            days_since_signup: diffDays,
            total_usage: (savedCount || 0) + (applyCount || 0),
            total_resumes: profile?.resume_scans_count || 0,
            total_cover_letters: profile?.cover_letters_count || 0,
            weekly_email_enabled: profile?.email_notifications || false,
            total_jobs_saved: savedCount || 0,
            total_auto_applications: applyCount || 0,
            job_preferences: profile?.job_preferences ? profile.job_preferences.join(', ') : null
        })

    if (surveyError) {
        console.error('Failed to log exit survey:', surveyError)
        // Continue deletion even if survey fails to ensure user can delete account
    }

    // 2. Delete the user from Auth (cascades to public.profiles and others)
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(
        user.id
    )

    if (deleteError) {
        return { error: deleteError.message }
    }

    redirect('/')
}
