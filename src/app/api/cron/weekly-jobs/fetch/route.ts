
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

        // 3. Transform to DB format
        const validJobs = jobs.filter(job => job.title && job.apply_url && job.id).map(job => ({
            external_id: job.id,
            title: job.title,
            company: job.company,
            url: job.apply_url,
            tags: job.tags || [],
            logo_url: job.company_logo || null,
            source: job.source,
            // We set created_at to NOW for new inserts.
            // For existing, we will IGNORE the update, so created_at remains old.
            created_at: new Date().toISOString()
        }));

        if (validJobs.length === 0) {
            return NextResponse.json({ message: 'No valid jobs found to insert.' });
        }

        // 4. Insert into DB (Ignore Duplicates to only flag NEW jobs)
        const supabase = createAdminClient();
        const { error, count } = await supabase
            .from('weekly_digest_jobs')
            .upsert(validJobs, {
                onConflict: 'external_id',
                ignoreDuplicates: false, // UPDATE existing jobs so 'created_at' refreshes to now(), keeping them "recent"
                count: 'exact'
            });

        if (error) {
            console.error('[Cron] Error inserting jobs:', error);
            return NextResponse.json({ error: 'Failed to insert jobs', details: error }, { status: 500 });
        }

        console.log(`[Cron] Successfully processed jobs. (Supabase doesn't return inserted count for ignoreDuplicates easily, but we assumed success)`);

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
