'use client'

import { useState, useEffect } from 'react'
import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"
import Link from 'next/link'

export default function CookieBanner() {
    const [consent, setConsent] = useState<boolean | null>(null)

    useEffect(() => {
        const storedConsent = localStorage.getItem('cookie_consent')
        if (storedConsent === 'true') {
            setConsent(true)
        } else if (storedConsent === 'false') {
            setConsent(false)
        } else {
            setConsent(null)
        }
    }, [])

    const handleAccept = () => {
        setConsent(true)
        localStorage.setItem('cookie_consent', 'true')
    }

    const handleDecline = () => {
        setConsent(false)
        localStorage.setItem('cookie_consent', 'false')
    }

    // Render Analytics only if consent is strictly true
    const showAnalytics = consent === true

    return (
        <>
            {showAnalytics && (
                <>
                    <Analytics />
                    <SpeedInsights />
                </>
            )}

            {consent === null && (
                <div className="fixed bottom-0 left-0 right-0 bg-background border-t border-border p-4 shadow-lg z-50">
                    <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
                        <div className="text-sm text-foreground/80">
                            <p>
                                We use cookies to improve your experience and analyze site traffic. By clicking "Accept", you agree to our use of cookies as described in our{' '}
                                <Link href="/privacy" className="underline hover:text-foreground">
                                    Privacy Policy
                                </Link>.
                            </p>
                        </div>
                        <div className="flex gap-3">
                            <button
                                onClick={handleDecline}
                                className="px-4 py-2 text-sm font-medium text-foreground bg-secondary hover:bg-secondary/80 rounded-md transition-colors"
                            >
                                Decline
                            </button>
                            <button
                                onClick={handleAccept}
                                className="px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-md transition-colors"
                            >
                                Accept
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    )
}
