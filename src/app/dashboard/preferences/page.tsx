import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/supabase/auth'
import { redirect } from 'next/navigation'
import PreferencesForm from './preferences-form'

export default async function PreferencesPage() {
    const [user, supabase] = await Promise.all([getCurrentUser(), createClient()])

    if (!user) {
        redirect('/login')
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('job_preferences, email_notifications')
        .eq('id', user.id)
        .single()

    const currentPreferences = profile?.job_preferences || []
    const emailNotifications = profile?.email_notifications ?? true // Default to true if null

    return (
        <div className="max-w-4xl mx-auto">
            <div className="mb-8">
                <h2 className="text-2xl font-bold text-foreground">Job Preferences</h2>
                <p className="text-muted-foreground mt-1">Customize the types of jobs you want to see.</p>
            </div>

            <PreferencesForm
                initialPreferences={currentPreferences}
                initialEmailNotifications={emailNotifications}
            />
        </div>
    )
}
