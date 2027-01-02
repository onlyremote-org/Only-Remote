import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'

/**
 * Per-request deduplicated auth helper (React cache).
 * Shares a single supabase.auth.getUser() call across layouts and child Server Components
 * within the same render pass, eliminating redundant Auth network round-trips.
 */
export const getCurrentUser = cache(async () => {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    return user
})
