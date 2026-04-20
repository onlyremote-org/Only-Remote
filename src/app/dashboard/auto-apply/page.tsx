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

            <div className="relative mt-8">
                {/* Coming Soon Overlay */}
                <div className="absolute inset-0 z-50 bg-background/60 backdrop-blur-[2px] flex items-start justify-center rounded-2xl pt-20">
                    <div className="flex flex-col items-center gap-3 p-8 bg-card rounded-xl shadow-xl border border-white/10 text-center">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-10 w-10 text-primary animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19.428 15.428a2 2 0 00-1.022-.547l-2.387-.477a6 6 0 00-3.86.517l-.318.158a6 6 0 01-3.86.517L6.05 15.21a2 2 0 00-1.806.547M8 4h8l-1 1v5.172a2 2 0 00.586 1.414l5 5c1.26 1.26.367 3.414-1.415 3.414H4.828c-1.782 0-2.674-2.154-1.414-3.414l5-5A2 2 0 009 10.172V5L8 4z" />
                        </svg>
                        <h3 className="text-xl font-bold text-foreground text-balance">Feature Coming soon</h3>
                        <p className="text-sm text-muted-foreground text-balance max-w-sm">
                            We are doing some building and upgrading our AI engines to get you better job matches.
                            Auto-Apply will be online soon!
                        </p>
                    </div>
                </div>

                <div className="opacity-40 pointer-events-none select-none blur-[1px]">
                    <AutoApplyForm
                        autoProfile={autoProfile}
                        resumes={resumes || []}
                        userEmail={user.email || ''}
                        userFullName={profile?.full_name || ''}
                    />
                </div>
            </div>
        </div>
    )
}
