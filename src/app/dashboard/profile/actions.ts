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

    // 1. Log the exit survey using admin client to bypass RLS if needed, though RLS allows insert.
    // We use admin mainly for the deleteUser part.
    const { createAdminClient } = await import('@/lib/supabase/admin')
    const adminClient = createAdminClient()

    const { error: surveyError } = await adminClient
        .from('exit_surveys')
        .insert({
            reason: reason,
            feedback: feedback
        })

    if (surveyError) {
        console.error('Failed to log exit survey:', surveyError)
        // Continue deletion
    }

    // 2. Delete the user from Auth (cascades to public.profiles usually if set up, but let's be sure)
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(
        user.id
    )

    if (deleteError) {
        return { error: deleteError.message }
    }

    redirect('/')
}
