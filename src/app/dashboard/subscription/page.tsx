import { createClient } from '@/lib/supabase/server'
import { getCurrentUser } from '@/lib/supabase/auth'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { CheckIcon } from 'lucide-react'

const tiers = [
    {
        name: 'Free',
        id: 'free',
        priceLabel: '$0',
        priceSub: '/mo',
        description: 'The essentials to find your next remote role.',
        features: [
            'Access to all remote jobs',
            'H1B Visa sponsorship filtering',
            '1 AI Resume Scan / month',
            '1 AI Cover Letter / month',
        ],
    },
    {
        name: 'Pro Quarterly',
        id: 'pro_quarterly',
        permalink: 'uyuakn',
        priceLabel: '$15.99',
        priceSub: '/quarter',
        billingDetail: 'Only 18¢/day',
        description: 'Most popular for active job seekers.',
        features: [
            'Everything in Free',
            '⚡ Unlimited AI Resume Scans',
            '⚡ Unlimited AI Cover Letters',
            '🎯 AI Job Matching Scores',
            '🚀 Priority Support',
            'Cancel anytime',
        ],
    },
    {
        name: 'Pro Annual',
        id: 'pro_annual',
        permalink: 'gorgpm',
        priceLabel: '$59.99',
        priceSub: '/year',
        billingDetail: 'Only 16¢/day',
        description: 'Best value for continuous career growth.',
        features: [
            'Everything in Quarterly',
            '💼 12 months of career tracking',
            '🔒 Lock in lowest rate (16¢/day)',
            'Best value all year round',
        ],
    },
]

function classNames(...classes: string[]) {
    return classes.filter(Boolean).join(' ')
}




export default async function SubscriptionPage() {
    const [user, supabase] = await Promise.all([getCurrentUser(), createClient()])

    if (!user) {
        redirect('/login')
    }

    const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

    const now = new Date()
    const periodEnd = profile?.subscription_period_end ? new Date(profile.subscription_period_end) : null
    const isPro = profile?.is_premium === true && (!periodEnd || now < periodEnd)
    const isCancelledAndActive = profile?.cancel_at_period_end === true && isPro

    return (
        <div className="max-w-4xl mx-auto py-8">
            <div className="md:flex md:items-center md:justify-between mb-8">
                <div className="min-w-0 flex-1">
                    <h2 className="text-2xl font-bold leading-7 text-foreground sm:truncate sm:text-3xl sm:tracking-tight">
                        Subscription Management
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">
                        Manage your plan and billing details.
                    </p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                {tiers.map((tier) => {
                    // Normalize the tier identification
                    const currentPlan = profile?.subscription_plan || 'free'
                    const isCurrent = (tier.id === 'free' && !isPro) || (tier.id === currentPlan && isPro)
                    const isProTier = tier.id !== 'free'

                    return (
                        <div
                            key={tier.id}
                            className={classNames(
                                isCurrent ? 'ring-2 ring-primary bg-card scale-105 z-10' : 'ring-1 ring-border bg-card/50',
                                'rounded-3xl p-6 relative flex flex-col justify-between transition-all'
                            )}
                        >
                            <div className="flex flex-col h-full">
                                <div className="flex items-center justify-between gap-x-4">
                                    <h3
                                        id={tier.id}
                                        className={classNames(
                                            isCurrent ? 'text-primary' : 'text-foreground',
                                            'text-md font-semibold leading-8'
                                        )}
                                    >
                                        {tier.name}
                                    </h3>
                                    {isCurrent ? (
                                        <p className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold leading-5 text-primary uppercase">
                                            Active
                                        </p>
                                    ) : null}
                                </div>
                                <p className="mt-2 text-xs leading-5 text-muted-foreground">{tier.description}</p>
                                <p className="mt-4 flex items-baseline gap-x-1">
                                    <span className="text-3xl font-bold tracking-tight text-foreground">{tier.priceLabel}</span>
                                    <span className="text-xs font-semibold leading-6 text-muted-foreground">{tier.priceSub}</span>
                                </p>
                                {(tier as any).billingDetail && (
                                    <p className="text-[10px] text-muted-foreground mt-0.5">
                                        {(tier as any).billingDetail}
                                    </p>
                                )}
                                <ul role="list" className="mt-6 space-y-2 text-xs leading-5 text-muted-foreground flex-grow">
                                    {tier.features.map((feature) => (
                                        <li key={feature} className="flex gap-x-2">
                                            <CheckIcon className="h-4 w-4 flex-none text-primary" aria-hidden="true" />
                                            {feature}
                                        </li>
                                    ))}
                                </ul>

                                <div className="mt-8">
                                    {isCurrent ? (
                                        <>
                                            {isProTier ? (
                                                <div className="space-y-3">
                                                    {isCancelledAndActive && periodEnd ? (
                                                        <div className="rounded-md bg-yellow-500/10 p-2 border border-yellow-500/20 text-center">
                                                            <p className="text-[10px] text-yellow-600 dark:text-yellow-500 font-medium">
                                                                Ends on {periodEnd.toLocaleDateString()}
                                                            </p>
                                                        </div>
                                                    ) : (
                                                        <a
                                                            href={profile?.gumroad_subscription_id
                                                                ? `https://gumroad.com/subscriptions/${profile.gumroad_subscription_id}/manage`
                                                                : "https://gumroad.com/library"
                                                            }
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="block w-full rounded-md bg-white/10 px-3 py-2 text-center text-xs font-semibold text-foreground hover:bg-white/20 transition-colors"
                                                        >
                                                            Manage
                                                        </a>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="block w-full rounded-md bg-muted px-3 py-2 text-center text-xs font-semibold text-muted-foreground shadow-sm">
                                                    Current Plan
                                                </div>
                                            )}
                                        </>
                                    ) : (
                                        <a
                                            href={
                                                isProTier
                                                    ? `https://gum.co/${tier.permalink}?wanted=true&userid=${user.id}`
                                                    : '#'
                                            }
                                            target={isProTier ? '_self' : '_blank'}
                                            rel="noopener noreferrer"
                                            className={classNames(
                                                isProTier
                                                    ? 'bg-primary text-primary-foreground hover:bg-primary/90'
                                                    : 'bg-card text-primary ring-1 ring-inset ring-primary/20 hover:ring-primary/30',
                                                'block w-full rounded-md px-3 py-2 text-center text-xs font-semibold leading-6 shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-all'
                                            )}
                                        >
                                            {isProTier ? 'Upgrade' : 'Free Forever'}
                                        </a>
                                    )}
                                </div>
                            </div>
                        </div>
                    )
                })}
            </div>
        </div>
    )
}
