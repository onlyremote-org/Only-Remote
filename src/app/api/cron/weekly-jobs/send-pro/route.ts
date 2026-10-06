
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendBrevoEmail } from '@/lib/email';
import { generateUnsubscribeToken } from '@/lib/unsubscribe-token';
import { Job } from '@/lib/jobs/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Max duration for Pro (try to keep below 60s)

export async function POST(req: Request) {
    // 1. Security Check
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const supabase = createAdminClient();

        // 2. Fetch Cached Jobs (Created in last 3 days to catch Monday drops)
        const threeDaysAgo = new Date();
        threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

        const { data: recentJobs, error: jobsError } = await supabase
            .from('weekly_digest_jobs')
            .select('*')
            .gte('created_at', threeDaysAgo.toISOString());

        if (jobsError || !recentJobs || recentJobs.length === 0) {
            console.error('[Cron Pro] No jobs found or error:', jobsError);
            return NextResponse.json({ message: 'No recent jobs found to send.' });
        }

        // 3. Fetch Pro Users (who have opted IN)
        const { data: users, error: usersError } = await supabase
            .from('profiles')
            .select('id, email, full_name, job_preferences')
            .eq('subscription_tier', 'pro')
            .eq('email_notifications', true)
            .not('email', 'is', null); // Ensure we have email

        if (usersError || !users) {
            console.error('[Cron Pro] Error fetching users:', usersError);
            return NextResponse.json({
                error: 'Failed to fetch users',
                details: usersError?.message
            }, { status: 500 });
        }

        // 4. Batch Send (Parallelized with a limit or using Promise.all if count is low)
        // Since we have only a few Pro users, Promise.all is fine. 
        // For larger sets, we should use a batching helper.
        const sendPromises = users.map(async (user) => {
            try {
                // A. Match Jobs
                let matchedJobs = filterJobsForUser(recentJobs, user.job_preferences);
                // B. Fallback if empty
                if (matchedJobs.length === 0) {
                    matchedJobs = getFallbackJobs(recentJobs);
                }
                // C. Limit to 10
                const finalJobs = matchedJobs.slice(0, 10);

                // D. Generate HTML
                const firstName = user.full_name ? user.full_name.split(' ')[0] : 'there';
                const unsubscribeUrl = `https://onlyremote.org/api/unsubscribe?id=${user.id}&token=${generateUnsubscribeToken(user.id)}`;
                const emailHtml = generateWeeklyEmailHtml(firstName, finalJobs, true, unsubscribeUrl);

                // E. Send
                return await sendBrevoEmail({
                    to: [{ email: user.email, name: user.full_name || firstName }],
                    subject: `🎯 10 New Remote Jobs for You`,
                    htmlContent: emailHtml,
                    unsubscribeUrl
                });
            } catch (err) {
                console.error(`[Cron Pro] Failed to send to ${user.email}:`, err);
                return null;
            }
        });

        const results = await Promise.all(sendPromises);
        const sentCount = results.filter(r => r !== null).length;

        return NextResponse.json({ success: true, sent_count: sentCount });

    } catch (error) {
        console.error('[Cron Pro] Internal Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// Helper: Filter Logic
function filterJobsForUser(jobs: any[], preferences: string[]): any[] {
    if (!preferences || preferences.length === 0) return [];

    // Normalize prefs
    const normalizedPrefs = preferences.map(p => p.toLowerCase());

    return jobs.filter(job => {
        const title = job.title.toLowerCase();
        const tags = (job.tags || []).map((t: string) => t.toLowerCase());

        // Check if title or tags match ANY preference
        return normalizedPrefs.some(pref => title.includes(pref) || tags.includes(pref));
    });
}

// Helper: Fallback (Top 10 \"Newest\" basically, since we fetched recent ones)
function getFallbackJobs(jobs: any[]): any[] {
    // Just return the first 10. They are likely sorted by creation or we can shuffle.
    // Let's return first 10 for consistency.
    return jobs.slice(0, 10);
}

// Helper: HTML Generator
function generateWeeklyEmailHtml(firstName: string, jobs: any[], isPro: boolean, unsubscribeUrl: string) {
    const jobsListHtml = jobs.map(job => `
        <div style=\"margin-bottom: 24px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; background-color: #ffffff;\">
            <h3 style=\"margin: 0 0 4px 0; font-size: 18px; font-weight: 600; color: #111827;\">${job.title}</h3>
            <p style=\"margin: 0 0 12px 0; font-size: 14px; color: #6b7280;\">${job.company}</p>
            <div style=\"margin-bottom: 16px;\">
                 ${(job.tags || []).slice(0, 3).map((tag: string) => `<span style=\"display: inline-block; margin-right: 8px; font-size: 12px; color: #6b7280; background: #f9fafb; padding: 2px 6px; border-radius: 4px; border: 1px solid #e5e7eb;\">${tag}</span>`).join('')}
            </div>
            <a href=\"${job.url}?source=weekly_email\" style=\"display: inline-block; background-color: #000000; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 500;\">Apply Now</a>
        </div>
    `).join('');

    return `
    <!DOCTYPE html>
    <html>
    <head>
        <meta charset=\"utf-8\">
    </head>
    <body style=\"font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.5; color: #374151; max-width: 600px; margin: 0 auto; padding: 20px;\">
        <div style=\"text-align: center; margin-bottom: 32px;\">
            <h1 style=\"color: #111827; font-size: 24px; font-weight: 800; margin-bottom: 8px;\">OnlyRemote</h1>
            <p style=\"color: #6b7280; font-size: 16px;\">Monday Weekly Drop</p>
        </div>
        
        <p style=\"margin-bottom: 24px;\">Hi ${firstName},</p>
        <p style=\"margin-bottom: 32px;\">Here are your top matched remote jobs for this week. As a Pro member, you are seeing these first!</p>
        
        <div style=\"margin-bottom: 32px;\">
            ${jobsListHtml}
        </div>
        
        <div style=\"text-align: center; padding-top: 32px; border-top: 1px solid #e5e7eb; color: #9ca3af; font-size: 12px;\">
            <p>&copy; ${new Date().getFullYear()} OnlyRemote. All rights reserved.</p>
            <p><a href="${unsubscribeUrl}" style=\"color: #9ca3af; text-decoration: underline;\">Unsubscribe from weekly emails</a> &middot; <a href=\"https://onlyremote.org/dashboard/preferences\" style=\"color: #9ca3af; text-decoration: underline;\">Manage Preferences</a></p>
            <p style=\"margin-top: 8px; color: #d1d5db;\">OnlyRemote &middot; United States</p>
        </div>
    </body>
    </html>
    `;
}
