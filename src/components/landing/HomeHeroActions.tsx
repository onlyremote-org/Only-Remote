'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

interface HomeHeroActionsProps {
    formattedCount: string
}

/**
 * Client-side hero CTA that runs in the browser (0ms Vercel server/edge CPU)
 * so the homepage `/` stays 100% static/CDN-cached while logged-in users still
 * get redirected to /jobs and see the right button state.
 */
export function HomeHeroActions({ formattedCount }: HomeHeroActionsProps) {
    const router = useRouter()
    const [hasUser, setHasUser] = useState(false)

    useEffect(() => {
        const supabase = createClient()

        supabase.auth.getSession().then(({ data: { session } }) => {
            if (session?.user) {
                setHasUser(true)
                router.replace('/jobs')
            }
        })

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            if (session?.user) {
                setHasUser(true)
            } else {
                setHasUser(false)
            }
        })

        return () => subscription.unsubscribe()
    }, [router])

    return (
        <div className="mt-10 flex flex-col sm:flex-row items-center gap-6">
            <Link
                href={hasUser ? '/jobs' : '/signup'}
                className="rounded-full bg-primary px-8 py-3.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary whitespace-nowrap text-center"
            >
                {hasUser
                    ? `Browse ${formattedCount}+ Open Roles`
                    : `Sign Up To Browse ${formattedCount}+ Roles`}
            </Link>
            {!hasUser && (
                <Link
                    href="/login"
                    className="text-sm font-semibold leading-6 text-foreground hover:text-primary transition-colors whitespace-nowrap"
                >
                    Sign In <span aria-hidden="true">→</span>
                </Link>
            )}
        </div>
    )
}
