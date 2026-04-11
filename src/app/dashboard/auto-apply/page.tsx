import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { AutoApplyForm } from './auto-apply-form'

export default async function AutoApplyPage() {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()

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

    if (!isPro) {
        return (
            <div className="max-w-2xl mx-auto py-12 text-center">
                <div className="p-8 rounded-2xl border border-border bg-card">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 mb-6">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                        </svg>
                    </div>
                    <h2 className="text-2xl font-bold text-foreground mb-3">Auto-Apply is a Pro Feature</h2>
                    <p className="text-muted-foreground mb-6">
                        Let AI apply to jobs on your behalf. Upgrade to Pro to unlock automated job applications.
                    </p>
                    <Link
                        href="/dashboard/subscription"
                        className="inline-flex items-center px-6 py-3 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors"
                    >
                        Upgrade to Pro — $5.99/mo
                    </Link>
                </div>
            </div>
        )
    }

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

            <AutoApplyForm
                autoProfile={autoProfile}
                resumes={resumes || []}
                userEmail={user.email || ''}
                userFullName={profile?.full_name || ''}
            />
        </div>
    )
}
