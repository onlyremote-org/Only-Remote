import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { processUser, PipelineUserResult } from '@/lib/auto-apply/pipeline'

export const dynamic = 'force-dynamic'
export const maxDuration = 300 // 5 minute timeout for Vercel

export async function GET(req: Request) {
    // 1. Security Check
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const url = new URL(req.url)
    const dryRun = url.searchParams.get('dry_run') === 'true'

    try {
        const supabase = createAdminClient()
        const pipelineResults: PipelineUserResult[] = []

        console.log(`[Auto-Apply] Pipeline starting. Dry run: ${dryRun}`)

        // 2. Get all Pro users with auto-apply enabled
        const { data: profiles, error: profilesError } = await supabase
            .from('profiles')
            .select('id, full_name, email, job_preferences, is_premium, subscription_period_end, auto_apply_enabled')
            .eq('auto_apply_enabled', true)
            .eq('is_premium', true)

        if (profilesError) {
            console.error('[Auto-Apply] Error fetching profiles:', profilesError)
            return NextResponse.json({ error: 'Failed to fetch profiles' }, { status: 500 })
        }

        if (!profiles || profiles.length === 0) {
            console.log('[Auto-Apply] No eligible users found.')
            return NextResponse.json({ success: true, message: 'No eligible users', results: [] })
        }

        // Filter out users whose subscription has expired
        const now = new Date()
        const activeProfiles = profiles.filter(p => {
            if (!p.subscription_period_end) return true
            return new Date(p.subscription_period_end) > now
        })

        console.log(`[Auto-Apply] Found ${activeProfiles.length} active Pro users with auto-apply enabled.`)

        // 3. Process each user
        for (const profile of activeProfiles) {
            const userResult = await processUser(supabase, profile, dryRun)
            pipelineResults.push(userResult)
        }

        console.log(`[Auto-Apply] Pipeline complete. Processed ${pipelineResults.length} users.`)

        return NextResponse.json({
            success: true,
            dryRun,
            results: pipelineResults,
        })
    } catch (error) {
        console.error('[Auto-Apply] Pipeline error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
