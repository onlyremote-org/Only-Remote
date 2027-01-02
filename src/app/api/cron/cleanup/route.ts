import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'

// CRON JOB: Run this weekly to prune old data and optimize Postgres storage sizes.

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const supabase = createAdminClient()

        let deletedJobs = 0
        let deletedWeekly = 0
        let deletedBackups = 0
        const errors = []

        // 1. Cleanup old jobs (older than 60 days)
        const sixtyDaysAgo = new Date()
        sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60)

        const { error: jobsError, count: jobsCount } = await supabase
            .from('jobs')
            .delete({ count: 'exact' })
            .lt('created_at', sixtyDaysAgo.toISOString())

        if (jobsError) {
            console.error('[Cleanup] Error deleting old jobs:', jobsError)
            errors.push('Failed to clean public.jobs')
        } else {
            deletedJobs = jobsCount || 0
            console.log(`[Cleanup] Deleted ${deletedJobs} jobs older than 60 days.`)
        }

        // 2. Cleanup old weekly_digest_jobs (older than 30 days)
        const thirtyDaysAgo = new Date()
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

        const { error: weeklyError, count: weeklyCount } = await supabase
            .from('weekly_digest_jobs')
            .delete({ count: 'exact' })
            .lt('created_at', thirtyDaysAgo.toISOString())

        if (weeklyError) {
            console.error('[Cleanup] Error deleting weekly jobs:', weeklyError)
            errors.push('Failed to clean weekly_digest_jobs')
        } else {
            deletedWeekly = weeklyCount || 0
            console.log(`[Cleanup] Deleted ${deletedWeekly} weekly jobs older than 30 days.`)
        }

        // 3. Cleanup old backups (keep max 5)
        const MAX_BACKUPS = 5
        const MIN_BACKUPS_SAFEGUARD = 2

        const { data: files, error: listError } = await supabase
            .storage
            .from('database-backups')
            .list('', {
                limit: 100,
                sortBy: { column: 'created_at', order: 'desc' }
            })

        if (listError) {
            console.error('[Cleanup] Error listing backups:', listError)
            errors.push('Failed to list database backups in storage')
        } else if (files && files.length > 0) {
            if (files.length <= MIN_BACKUPS_SAFEGUARD || files.length <= MAX_BACKUPS) {
                console.log(`[Cleanup] Number of backups (${files.length}) is within the limit. No action needed.`)
            } else {
                const filesToDelete = files.slice(MAX_BACKUPS).map(file => file.name)
                
                const { error: deleteError } = await supabase
                    .storage
                    .from('database-backups')
                    .remove(filesToDelete)

                if (deleteError) {
                    console.error('[Cleanup] Error deleting backups:', deleteError)
                    errors.push('Failed to clean database backups in storage')
                } else {
                    deletedBackups = filesToDelete.length
                    console.log(`[Cleanup] Deleted ${deletedBackups} backup files to maintain the maximum of ${MAX_BACKUPS} backups.`)
                }
            }
        }

        if (deletedJobs > 0) {
            revalidatePath('/jobs/[id]', 'page')
            revalidatePath('/', 'page')
            revalidatePath('/sitemap.xml')
        }

        if (errors.length > 0) {
            return NextResponse.json({ 
                success: false, 
                message: 'Cleanup completed with errors', 
                errors,
                deletedJobs,
                deletedWeekly,
                deletedBackups
            }, { status: 500 })
        }

        return NextResponse.json({ 
            success: true, 
            message: 'Cleanup completed successfully',
            deletedJobs,
            deletedWeekly,
            deletedBackups
        })

    } catch (error) {
        console.error('[Cleanup] Internal Server Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}
