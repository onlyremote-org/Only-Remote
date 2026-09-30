'use client'

import { useState, useEffect, useTransition } from 'react'
import { claimSpecialOffer, acceptFreePlan } from '../actions'
import { Check, Sparkles, Timer, ArrowRight, Lock, X } from 'lucide-react'

export default function SpecialOfferPage() {
    const [timeLeft, setTimeLeft] = useState<number>(600) // 10 minutes in seconds
    const [isPendingClaim, startTransitionClaim] = useTransition()
    const [isPendingFree, startTransitionFree] = useTransition()
    const [mounted, setMounted] = useState(false)

    useEffect(() => {
        setMounted(true)
        // Initialize timer from localStorage or set a new one
        const storedEndTime = localStorage.getItem('specialOfferEndTime')
        let endTime: number

        if (storedEndTime) {
            endTime = parseInt(storedEndTime, 10)
            const remaining = Math.max(0, Math.floor((endTime - Date.now()) / 1000))
            if (remaining > 0) {
                setTimeLeft(remaining)
            } else {
                // If expired, reset it to give them another 10 mins (or keep it at 0 if you want strict urgency)
                // We'll reset for better conversion if they refresh after a while
                endTime = Date.now() + 600 * 1000
                localStorage.setItem('specialOfferEndTime', endTime.toString())
                setTimeLeft(600)
            }
        } else {
            endTime = Date.now() + 600 * 1000
            localStorage.setItem('specialOfferEndTime', endTime.toString())
        }

        const interval = setInterval(() => {
            const currentRemaining = Math.max(0, Math.floor((endTime - Date.now()) / 1000))
            setTimeLeft(currentRemaining)
        }, 1000)

        return () => clearInterval(interval)
    }, [])

    const formatTime = (seconds: number) => {
        const m = Math.floor(seconds / 60)
        const s = seconds % 60
        return `${m}:${s.toString().padStart(2, '0')}`
    }

    const handleClaim = () => {
        startTransitionClaim(async () => {
            await claimSpecialOffer()
        })
    }

    const handleDecline = () => {
        startTransitionFree(async () => {
            await acceptFreePlan()
        })
    }

    return (
        <div className="min-h-screen bg-background flex flex-col items-center justify-center py-12 px-4 sm:px-6 lg:px-8 overflow-hidden relative">
            {/* Background Glows */}
            <div className="absolute top-0 right-0 -mt-20 -mr-20 w-96 h-96 bg-primary/20 rounded-full blur-[100px] pointer-events-none" />
            <div className="absolute bottom-0 left-0 -mb-20 -ml-20 w-96 h-96 bg-purple-500/20 rounded-full blur-[100px] pointer-events-none" />

            <div className="w-full max-w-3xl z-10 space-y-6">
                
                {/* Header Section */}
                <div className="text-center space-y-4">
                    <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 text-sm font-medium mb-2">
                        <Timer className="w-4 h-4 animate-pulse" />
                        Final Offer Expires In: {mounted ? formatTime(timeLeft) : '10:00'}
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
                        Wait! Don't search alone.
                    </h1>
                    <p className="text-lg text-muted-foreground max-w-xl mx-auto">
                        Landing a remote job is a numbers game. You selected the Free plan, which limits you to <strong>1 Resume Scan</strong> and <strong>1 Cover Letter</strong> per month.
                    </p>
                </div>

                {/* Offer Card */}
                <div className="bg-card border-2 border-primary/40 shadow-2xl shadow-primary/10 rounded-2xl p-1 relative overflow-hidden">
                    {/* Inner Content */}
                    <div className="bg-background rounded-xl p-6 sm:p-10 relative">
                        {/* Discount Banner */}
                        <div className="absolute top-0 right-0 bg-primary text-primary-foreground px-4 py-1 rounded-bl-xl font-bold text-sm tracking-wider uppercase shadow-lg">
                            Final Chance Discount
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                            
                            {/* Left: Pricing & Value */}
                            <div className="space-y-6">
                                <div>
                                    <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
                                        <Sparkles className="w-5 h-5 text-primary" />
                                        Pro Monthly
                                    </h2>
                                    <div className="mt-4 flex items-baseline gap-3">
                                        <span className="text-5xl font-extrabold text-foreground tracking-tight">$5.99</span>
                                        <span className="text-lg text-muted-foreground font-medium">/mo</span>
                                    </div>
                                    <div className="mt-2 flex items-center gap-3">
                                        <span className="text-lg text-muted-foreground line-through decoration-red-500/50 decoration-2">
                                            $15.99/quarter
                                        </span>
                                        <span className="text-xs font-bold text-emerald-400 bg-emerald-500/10 px-2 py-1 rounded">
                                            Save big
                                        </span>
                                    </div>
                                    <p className="mt-3 text-sm font-medium text-primary bg-primary/10 inline-block px-3 py-1 rounded-md">
                                        Less than 20¢ a day (19¢/day)
                                    </p>
                                </div>
                                <p className="text-sm text-muted-foreground italic border-l-2 border-primary/30 pl-3">
                                    "An investment that pays for itself the second you land your dream remote job."
                                </p>
                            </div>

                            {/* Right: Features */}
                            <div className="space-y-4 bg-white/5 rounded-xl p-5 border border-white/10">
                                <h3 className="font-semibold text-foreground border-b border-white/10 pb-2 mb-3">
                                    Unlock Everything Instantly:
                                </h3>
                                <ul className="space-y-3">
                                    {[
                                        'Unlimited AI Resume Scans',
                                        'Unlimited Tailored Cover Letters',
                                        'Instant Job Match Scores',
                                        'Priority Email Support',
                                    ].map((feature, i) => (
                                        <li key={i} className="flex items-start">
                                            <Check className="w-5 h-5 text-emerald-400 mr-3 shrink-0" />
                                            <span className="text-sm text-foreground/90">{feature}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                        </div>

                        {/* Actions */}
                        <div className="mt-10 space-y-4">
                            <button
                                onClick={handleClaim}
                                disabled={isPendingClaim || isPendingFree}
                                className="w-full relative group overflow-hidden rounded-xl bg-primary px-4 py-4 text-primary-foreground shadow-xl transition-all hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 focus:ring-offset-background disabled:opacity-70 disabled:cursor-not-allowed"
                            >
                                <div className="absolute inset-0 bg-white/20 translate-y-full transition-transform group-hover:translate-y-0" />
                                <span className="relative flex items-center justify-center text-lg font-bold">
                                    {isPendingClaim ? 'Processing Upgrade...' : 'Claim Final Offer & Upgrade to Pro ($5.99/mo)'}
                                    {!isPendingClaim && <ArrowRight className="ml-2 w-5 h-5" />}
                                </span>
                            </button>

                            <div className="flex flex-col items-center gap-1 text-xs text-muted-foreground mt-2">
                                <div className="flex items-center gap-2">
                                    <Lock className="w-3 h-3" />
                                    Secure checkout via Gumroad.
                                </div>
                                <p className="text-[10px] text-muted-foreground/70 text-center">
                                    Auto-renews at $5.99/month. Cancel anytime from your dashboard.
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Decline Option */}
                <div className="text-center pt-4">
                    <button
                        onClick={handleDecline}
                        disabled={isPendingClaim || isPendingFree}
                        className="text-sm text-muted-foreground hover:text-foreground transition-colors hover:underline decoration-white/30 underline-offset-4 disabled:opacity-50"
                    >
                        {isPendingFree ? 'Redirecting to your jobs...' : 'No thanks, continue with the limited Free plan'}
                    </button>
                </div>

            </div>
        </div>
    )
}
