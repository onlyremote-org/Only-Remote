
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAggregatedJobs } from '@/lib/jobs/aggregate';

// This is an Edge Function? No, probably Node.js due to supabase-admin usage (fs/etc?).
// Actually, fetchAggregatedJobs uses fetch, so it's likely Edge compatible.
// But createAdminClient might default to generic.
// Let's stick to default (Node.js) runtime to be safe with "fs" if any deps use it,
// though Vercel Cron supports both.
// Let's force dynamic.
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    // 1. Security Check
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        console.log('[Cron] Starting Weekly Job Fetch...');

        // 2. Fetch Jobs 
        // We fetch 300 to ensure we get enough new ones, even if many are duplicates.
        const { jobs } = await fetchAggregatedJobs({ limit: 300 });
        console.log(`[Cron] Fetched ${jobs.length} jobs from APIs.`);

        // 3. Validate Jobs
        const validJobs = jobs.filter(job => job.title && job.apply_url && job.id);

        if (validJobs.length === 0) {
            return NextResponse.json({ message: 'No valid jobs found to insert.' });
        }

        const supabase = createAdminClient();

        // 4a. UNIFIED UPSERT: Step 1 - Main `jobs` table
        // We sync our freshly fetched jobs into the main searchable database first.
        const mainDbJobs = validJobs.map(job => ({
            external_id: job.id,
            title: job.title,
            company_name: job.company,
            company_logo: job.company_logo || null,
            location: job.location || 'Remote',
            salary_range: job.salary || null,
            description: job.description_snippet || 'No description available.',
            apply_url: job.apply_url,
            tags: job.tags || [],
            source: job.source || 'aggregator',
            created_at: new Date().toISOString(),
            is_featured: false,
        }));

        const { error: mainDbError } = await supabase
            .from('jobs')
            .upsert(mainDbJobs, {
                onConflict: 'external_id',
                ignoreDuplicates: false, // Ensure any job details are updated, refreshing their presence
            });

        if (mainDbError) {
            console.error('[Cron] Error inserting into main jobs table:', mainDbError);
            // We log the error but allow the weekly digest queue to continue processing.
        } else {
            console.log(`[Cron] Inserted/Updated ${mainDbJobs.length} jobs in main 'jobs' table.`);
        }

        // 4b. UNIFIED UPSERT: Step 2 - `weekly_digest_jobs` queue
        // We map the same valid jobs to the schema needed for the weekly email batch.
        const weeklyJobs = validJobs.map(job => ({
            external_id: job.id,
            title: job.title,
            company: job.company,
            url: job.apply_url,
            tags: job.tags || [],
            logo_url: job.company_logo || null,
            source: job.source || 'aggregator',
            created_at: new Date().toISOString()
        }));

        const { error: weeklyError } = await supabase
            .from('weekly_digest_jobs')
            .upsert(weeklyJobs, {
                onConflict: 'external_id',
                ignoreDuplicates: false, // Update existing to refresh 'created_at' to now(), marking them as "recent" for emails
            });

        if (weeklyError) {
            console.error('[Cron] Error inserting into weekly_digest_jobs:', weeklyError);
            return NextResponse.json({ error: 'Failed to insert into weekly digest', details: weeklyError }, { status: 500 });
        }

        console.log(`[Cron] Successfully processed jobs for weekly digest.`);

        // 5. Cleanup Old Jobs (> 30 days)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const { error: deleteError } = await supabase
            .from('weekly_digest_jobs')
            .delete()
            .lt('created_at', thirtyDaysAgo.toISOString());

        if (deleteError) {
            console.error('[Cron] Error cleaning up old jobs:', deleteError);
        }

        return NextResponse.json({
            success: true,
            message: `Fetched ${jobs.length} jobs. Processed and cached new ones.`
        });

    } catch (error) {
        console.error('[Cron] Internal Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
