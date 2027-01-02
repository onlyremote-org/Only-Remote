import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/supabase/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { AutoApplyForm } from './auto-apply-form'

export default async function AutoApplyPage() {
    const [user, supabase] = await Promise.all([getCurrentUser(), createClient()])

    if (!user) redirect('/login')

    // Check Pro status
    const { data: profile } = await supabase
        .from('profiles')
        .select('is_premium, subscription_period_end, full_name, job_preferences, auto_apply_enabled')
        .eq('id', user.id)
        .single()

    const now = new Date()
    const periodEnd = profile?.subscription_period_end ? new Date(profile.subscription_period_end) : null
    const isPro = profile?.is_premium === true && (!periodEnd || now < periodEnd)

    // Fetch existing auto-apply profile if any
    const { data: autoProfile } = await supabase
        .from('auto_apply_profiles')
        .select('*')
        .eq('user_id', user.id)
        .single()

    // Fetch user's resumes for the selector
    const { data: resumes } = await supabase
        .from('resumes')
        .select('id, file_name, score, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

    // Fetch recent application count
    const { count: recentAppsCount } = await supabase
        .from('auto_applications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', user.id)


    return (
        <div className="max-w-4xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-3xl font-bold text-foreground">Auto-Apply</h1>
                    <p className="mt-2 text-muted-foreground">
                        Let AI find and apply to matching jobs on your behalf, daily.
                    </p>
                </div>
                {recentAppsCount && recentAppsCount > 0 && (
                    <Link
                        href="/dashboard/auto-apply/history"
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors"
                    >
                        View History ({recentAppsCount})
                    </Link>
                )}
            </div>

            <div className="mt-8">
                <AutoApplyForm
                    autoProfile={autoProfile}
                    resumes={resumes || []}
                    userEmail={user.email || ''}
                    userFullName={profile?.full_name || ''}
                />
            </div>
        </div>
    )
}
