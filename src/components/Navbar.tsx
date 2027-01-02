'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { signout } from '@/app/auth/actions'

export default function Navbar() {
    const [hasUser, setHasUser] = useState(false)
    const [checked, setChecked] = useState(false)

    useEffect(() => {
        const supabase = createClient()

        supabase.auth.getSession().then(({ data: { session } }) => {
            setHasUser(Boolean(session?.user))
            setChecked(true)
        })

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            setHasUser(Boolean(session?.user))
            setChecked(true)
        })

        return () => {
            subscription.unsubscribe()
        }
    }, [])

    return (
        <nav className="sticky top-0 z-50 w-full border-b border-border bg-background/80 backdrop-blur-md">
            <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="flex h-16 justify-between items-center">
                    <div className="flex items-center gap-8">
                        {/* Mobile Sign In - Left Side */}
                        {checked && !hasUser && (
                            <Link
                                href="/login"
                                className="block sm:hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                            >
                                Sign in
                            </Link>
                        )}

                        {/* Logo positioned absolutely in the center */}
                        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                            <Link href="/" className="flex items-center gap-2 transition-opacity hover:opacity-80">
                                <div className="relative h-20 w-auto min-w-[80px]">
                                    <Image
                                        src="/logo-v2.png"
                                        alt="Only Remote Logo"
                                        height={80}
                                        width={80}
                                        className="h-20 w-auto object-contain brightness-0 dark:invert"
                                        priority
                                        suppressHydrationWarning
                                    />
                                </div>
                            </Link>
                        </div>

                        <div className="hidden sm:flex sm:space-x-6">
                            <Link
                                href="/blog"
                                className="text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
                            >
                                Blog
                            </Link>

                            {hasUser && (
                                <Link
                                    href="/jobs"
                                    prefetch={false}
                                    className="text-sm font-medium text-muted-foreground transition-colors hover:text-primary"
                                >
                                    Find Jobs
                                </Link>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-4 min-h-[36px]">
                        {!checked ? (
                            <div className="h-9 w-28" aria-hidden="true" />
                        ) : hasUser ? (
                            <>
                                <Link
                                    href="/dashboard"
                                    prefetch={false}
                                    className="hidden md:block text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    Dashboard
                                </Link>
                                <form action={signout} className="hidden md:block">
                                    <button
                                        type="submit"
                                        className="rounded-full bg-secondary px-4 py-2 text-sm font-medium text-secondary-foreground transition-colors hover:bg-secondary/80 ring-1 ring-border"
                                    >
                                        Sign out
                                    </button>
                                </form>
                            </>
                        ) : (
                            <>
                                <Link
                                    href="/login"
                                    className="hidden sm:block text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    Sign in
                                </Link>
                                <Link
                                    href="/signup"
                                    className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/40"
                                >
                                    Sign up
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </div>
        </nav>
    )
}
