'use client'

import { useActionState, useEffect, useState, Suspense } from 'react'
import { verifyOtp, resendOtp } from '../auth/actions'
import { useSearchParams } from 'next/navigation'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'

// Separate component to handle search params usage (requires Suspense)
function VerifyEmailForm() {
    const searchParams = useSearchParams()
    const email = searchParams.get('email') || ''

    const [verifyState, verifyAction, isVerifying] = useActionState(verifyOtp, null)
    const [timeLeft, setTimeLeft] = useState(60)
    const [canResend, setCanResend] = useState(false)
    const [resendMessage, setResendMessage] = useState('')
    const [isResending, setIsResending] = useState(false)

    // Timer logic
    useEffect(() => {
        if (timeLeft > 0) {
            const timerId = setTimeout(() => setTimeLeft(timeLeft - 1), 1000)
            return () => clearTimeout(timerId)
        } else {
            setCanResend(true)
        }
    }, [timeLeft])

    const handleResend = async () => {
        if (!canResend) return

        setIsResending(true)
        setResendMessage('')

        const result = await resendOtp(email)

        setIsResending(false)
        if (result?.success) {
            setResendMessage('Code resent! Check your email.')
            setTimeLeft(60)
            setCanResend(false)
        } else {
            setResendMessage(result?.error || 'Failed to resend code')
        }
    }

    if (!email) {
        return (
            <div className="text-center">
                <p className="text-red-400 mb-4">Email address missing.</p>
                <Link href="/signup" className="text-primary hover:underline">Return to Sign Up</Link>
            </div>
        )
    }

    return (
        <div className="w-full max-w-md space-y-8">
            <div className="text-center">
                <h2 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
                    Verify your email
                </h2>
                <p className="mt-2 text-sm text-muted-foreground">
                    We sent a 6-digit code to <strong>{email}</strong>
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                    Check your spam folder if you don't see it.
                </p>
            </div>

            <div className="mt-8 bg-card py-8 px-4 shadow-2xl ring-1 ring-white/10 sm:rounded-xl sm:px-10 border border-white/5">
                <form action={verifyAction} className="space-y-6">
                    <input type="hidden" name="email" value={email} />

                    <div>
                        <label htmlFor="code" className="block text-sm font-medium leading-6 text-foreground text-center">
                            Enter verification code
                        </label>
                        <div className="mt-2">
                            <input
                                id="code"
                                name="code"
                                type="text"
                                required
                                maxLength={8}
                                className="block w-full text-center tracking-[1em] text-2xl font-mono rounded-md border-0 bg-white/5 py-3 text-foreground shadow-sm ring-1 ring-inset ring-white/10 placeholder:text-muted-foreground focus:ring-2 focus:ring-inset focus:ring-primary uppercase"
                                placeholder="000000"
                            />
                        </div>
                    </div>

                    <div className="empty:hidden">
                        {verifyState?.error && (
                            <div className="rounded-md bg-red-500/10 p-3 text-sm text-red-500 text-center border border-red-500/20">
                                {verifyState.error}
                            </div>
                        )}
                    </div>

                    <div>
                        <button
                            type="submit"
                            disabled={isVerifying}
                            className="flex w-full justify-center rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50 disabled:cursor-not-allowed items-center gap-2"
                        >
                            {isVerifying && <Loader2 className="w-4 h-4 animate-spin" />}
                            {isVerifying ? 'Verifying...' : 'Verify Account'}
                        </button>
                    </div>
                </form>

                <div className="mt-6 text-center space-y-4">
                    <button
                        type="button"
                        onClick={handleResend}
                        disabled={!canResend || isResending}
                        className="text-sm font-medium text-muted-foreground hover:text-foreground disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                    >
                        <span suppressHydrationWarning>
                            {canResend ? (
                                isResending ? 'Sending...' : 'Resend Code'
                            ) : (
                                `Resend code in ${timeLeft}s`
                            )}
                        </span>
                    </button>

                    {resendMessage && (
                        <p className={`text-xs ${resendMessage.includes('success') || resendMessage.includes('resent') ? 'text-green-400' : 'text-red-400'}`}>
                            {resendMessage}
                        </p>
                    )}
                </div>
            </div>
        </div>
    )
}

export default function VerifyEmailPage() {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-background">
            <Suspense fallback={<div className="text-foreground">Loading...</div>}>
                <VerifyEmailForm />
            </Suspense>
        </div>
    )
}
