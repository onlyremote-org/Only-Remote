import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/supabase/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'

export default async function AutoApplyHistoryPage() {
    const [user, supabase] = await Promise.all([getCurrentUser(), createClient()])

    if (!user) redirect('/login')

    // Fetch all auto-applications for this user, most recent first
    const { data: applications } = await supabase
        .from('auto_applications')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(100)

    const statusIcons: Record<string, string> = {
        submitted: '✅',
        failed: '❌',
        pending: '⏳',
        skipped: '⏭️',
        manual_required: '👋',
    }

    const statusColors: Record<string, string> = {
        submitted: 'text-green-500',
        failed: 'text-red-500',
        pending: 'text-yellow-500',
        skipped: 'text-muted-foreground',
        manual_required: 'text-orange-500',
    }

    return (
        <div className="max-w-5xl mx-auto">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
                <div>
                    <h1 className="text-3xl font-bold text-foreground">Application History</h1>
                    <p className="mt-2 text-muted-foreground">
                        All jobs that have been automatically applied to on your behalf.
                    </p>
                </div>
                <Link
                    href="/dashboard/auto-apply"
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-border text-sm font-medium hover:bg-muted transition-colors"
                >
                    ← Back to Settings
                </Link>
            </div>

            {!applications || applications.length === 0 ? (
                <div className="text-center py-16">
                    <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-muted mb-4">
                        <span className="text-3xl">📭</span>
                    </div>
                    <h3 className="text-lg font-semibold text-foreground mb-2">No Applications Yet</h3>
                    <p className="text-muted-foreground max-w-sm mx-auto">
                        Once auto-apply is enabled and the pipeline runs, your application history will appear here.
                    </p>
                </div>
            ) : (
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-border bg-muted/50">
                                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Status</th>
                                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Job Title</th>
                                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Company</th>
                                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Match</th>
                                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Method</th>
                                <th className="text-left px-4 py-3 font-medium text-muted-foreground">Date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {applications.map((app) => (
                                <tr key={app.id} className="border-b border-border hover:bg-muted/30 transition-colors group">
                                    <td className="px-4 py-3">
                                        <span title={app.status} className="text-lg">
                                            {statusIcons[app.status] || '❓'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3">
                                        <div>
                                            <a
                                                href={app.apply_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="font-medium text-foreground hover:text-primary transition-colors"
                                            >
                                                {app.job_title}
                                            </a>
                                            {app.match_reason && (
                                                <p className="text-xs text-muted-foreground mt-0.5 max-w-xs truncate">
                                                    {app.match_reason}
                                                </p>
                                            )}
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 text-muted-foreground">{app.company_name}</td>
                                    <td className="px-4 py-3">
                                        {app.match_score != null ? (
                                            <span className={`font-medium ${app.match_score >= 80 ? 'text-green-500' : app.match_score >= 60 ? 'text-yellow-500' : 'text-red-500'}`}>
                                                {app.match_score}%
                                            </span>
                                        ) : (
                                            <span className="text-muted-foreground">—</span>
                                        )}
                                    </td>
                                    <td className="px-4 py-3">
                                        <span className="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground capitalize">
                                            {app.submission_method?.replace('_api', '') || '—'}
                                        </span>
                                    </td>
                                    <td className="px-4 py-3 text-muted-foreground text-xs">
                                        {app.submitted_at
                                            ? new Date(app.submitted_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                                            : new Date(app.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
                                        }
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {/* Stats summary at bottom */}
            {applications && applications.length > 0 && (
                <div className="mt-8 grid grid-cols-2 sm:grid-cols-4 gap-4">
                    <div className="p-4 rounded-xl border border-border bg-card text-center">
                        <div className="text-2xl font-bold text-foreground">{applications.length}</div>
                        <div className="text-xs text-muted-foreground">Total</div>
                    </div>
                    <div className="p-4 rounded-xl border border-border bg-card text-center">
                        <div className="text-2xl font-bold text-green-500">
                            {applications.filter(a => a.status === 'submitted').length}
                        </div>
                        <div className="text-xs text-muted-foreground">Submitted</div>
                    </div>
                    <div className="p-4 rounded-xl border border-border bg-card text-center">
                        <div className="text-2xl font-bold text-red-500">
                            {applications.filter(a => a.status === 'failed').length}
                        </div>
                        <div className="text-xs text-muted-foreground">Failed</div>
                    </div>
                    <div className="p-4 rounded-xl border border-border bg-card text-center">
                        <div className="text-2xl font-bold text-muted-foreground">
                            {applications.filter(a => a.status === 'skipped').length}
                        </div>
                        <div className="text-xs text-muted-foreground">Skipped</div>
                    </div>
                </div>
            )}
        </div>
    )
}
