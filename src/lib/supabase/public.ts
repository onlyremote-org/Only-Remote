import { createClient } from '@supabase/supabase-js'

// Cookie-less Supabase client for public, cacheable reads (blog posts, job listings, sitemap).
// Never use this client for user-specific or authenticated data.
export function createPublicClient() {
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            auth: {
                autoRefreshToken: false,
                persistSession: false,
            },
        }
    )
}
