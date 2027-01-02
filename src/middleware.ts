import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
    const pathname = request.nextUrl.pathname
    const isOnboarding = pathname.startsWith('/onboarding')
    const isDashboard = pathname.startsWith('/dashboard')

    // Fast path: skip creating a Supabase client or making any auth network call
    // when the request has no Supabase auth cookie (guests, crawlers, bots).
    const hasAuthCookie = request.cookies
        .getAll()
        .some((cookie) => cookie.name.startsWith('sb-'))

    if (!hasAuthCookie) {
        if (isOnboarding || isDashboard) {
            return NextResponse.redirect(new URL('/login', request.url))
        }
        return NextResponse.next()
    }

    let response = NextResponse.next({
        request: {
            headers: request.headers,
        },
    })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                get(name: string) {
                    return request.cookies.get(name)?.value
                },
                set(name: string, value: string, options: CookieOptions) {
                    request.cookies.set({
                        name,
                        value,
                        ...options,
                    })
                    response = NextResponse.next({
                        request: {
                            headers: request.headers,
                        },
                    })
                    response.cookies.set({
                        name,
                        value,
                        ...options,
                    })
                },
                remove(name: string, options: CookieOptions) {
                    request.cookies.set({
                        name,
                        value: '',
                        ...options,
                    })
                    response = NextResponse.next({
                        request: {
                            headers: request.headers,
                        },
                    })
                    response.cookies.set({
                        name,
                        value: '',
                        ...options,
                    })
                },
            },
        }
    )

    const {
        data: { user },
    } = await supabase.auth.getUser()

    if (user) {
        // ... user is logged in ...
    } else {
        // Strict Protection:
        // If user is NOT logged in, block access to protected routes.
        // This prevents the "fill form -> submit -> fail" loop for users with lost sessions (e.g. from failed magic links).
        if (isOnboarding || isDashboard) {
            return NextResponse.redirect(new URL('/login', request.url))
        }
    }

    if (user) {
        // Fetch profile to check onboarding status
        // OPTIMIZATION: Check metadata first to avoid DB call
        let isCompleted = user.user_metadata?.onboarding_completed

        // Fallback to DB if metadata is missing (migration support)
        if (isCompleted === undefined) {
            const { data: profile } = await supabase
                .from('profiles')
                .select('onboarding_completed')
                .eq('id', user.id)
                .single()

            isCompleted = profile?.onboarding_completed
        }

        const isAuthRoute = pathname.startsWith('/auth') || pathname.startsWith('/verify-email')


        // If not completed and not on onboarding (and not an auth route), redirect to onboarding
        if (!isCompleted && !isOnboarding && !isAuthRoute) {
            return NextResponse.redirect(new URL('/onboarding', request.url))
        }

        // If completed and trying to access onboarding, redirect to dashboard
        if (isCompleted && isOnboarding) {
            return NextResponse.redirect(new URL('/dashboard', request.url))
        }

        // Redirect authenticated users from landing page to jobs
        if (pathname === '/') {
            return NextResponse.redirect(new URL('/jobs', request.url))
        }
    }

    return response
}

export const config = {
    // Strict allowlist: ONLY run Edge Middleware on auth-protected routes.
    // Public pages (/, /jobs/[id], /blog, /about, /pricing, bots, scanners)
    // bypass Middleware completely (0ms Edge CPU).
    matcher: [
        '/dashboard/:path*',
        '/onboarding/:path*',
    ],
}
