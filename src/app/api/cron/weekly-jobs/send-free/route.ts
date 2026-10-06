
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendBrevoEmail } from '@/lib/email';
import { generateUnsubscribeToken } from '@/lib/unsubscribe-token';

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // Max duration for Vercel Hobby (try to keep loop fast)

export async function POST(req: Request) {
    // 1. Security Check
    const authHeader = req.headers.get('authorization');
    if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const supabase = createAdminClient();

        // 2. Fetch Cached Jobs (Reuse same cache from Monday, or fresh if re-fetched)
        // We use jobs created in last 7 days to cover the week.
        const weekAgo = new Date();
        weekAgo.setDate(weekAgo.getDate() - 7);

        const { data: recentJobs, error: jobsError } = await supabase
            .from('weekly_digest_jobs')
            .select('*')
            .gte('created_at', weekAgo.toISOString());

        if (jobsError || !recentJobs || recentJobs.length === 0) {
            console.error('[Cron Free] No jobs found or error:', jobsError);
            return NextResponse.json({ message: 'No recent jobs found to send.' });
        }

        // 3. Fetch Free Users (who have opted IN)
        const { data: users, error: usersError } = await supabase
            .from('profiles')
            .select('id, email, full_name, job_preferences')
            .eq('subscription_tier', 'free')
            .eq('email_notifications', true)
            .not('email', 'is', null); // Ensure we have email

        if (usersError || !users) {
            console.error('[Cron Free] Error fetching users:', usersError);
            return NextResponse.json({
                error: 'Failed to fetch users',
                details: usersError?.message
            }, { status: 500 });
        }

        console.log(`[Cron Free] Sending to ${users.length} Free users. Pool Size: ${recentJobs.length} jobs.`);

        // 4. Batch Send (Chunked to avoid rate limits while remaining fast enough for 60s timeout)
        const CHUNK_SIZE = 20;
        let sentCount = 0;

        for (let i = 0; i < users.length; i += CHUNK_SIZE) {
            const chunk = users.slice(i, i + CHUNK_SIZE);
            const results = await Promise.all(chunk.map(async (user) => {
                try {
                    // A. Match Jobs
                    let matchedJobs = filterJobsForUser(recentJobs, user.job_preferences);
                    // B. Fallback
                    if (matchedJobs.length === 0) {
                        matchedJobs = getFallbackJobs(recentJobs);
                    }
                    // C. Limit to 10
                    const finalJobs = matchedJobs.slice(0, 10);

                    // D. Generate HTML with Upsell
                    const firstName = user.full_name ? user.full_name.split(' ')[0] : 'there';
                    const unsubscribeUrl = `https://onlyremote.org/api/unsubscribe?id=${user.id}&token=${generateUnsubscribeToken(user.id)}`;
                    const emailHtml = generateWeeklyFreeEmailHtml(firstName, finalJobs, unsubscribeUrl);

                    // E. Send
                    await sendBrevoEmail({
                        to: [{ email: user.email, name: user.full_name || firstName }],
                        subject: `🚀 Top 10 Remote Jobs for You`,
                        htmlContent: emailHtml,
                        unsubscribeUrl
                    });
                    return true;
                } catch (err) {
                    console.error(`[Cron Free] Failed to send to ${user.email}:`, err);
                    return false;
                }
            }));
            sentCount += results.filter(Boolean).length;
        }

        return NextResponse.json({ success: true, sent_count: sentCount });

    } catch (error) {
        console.error('[Cron Free] Internal Error:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}

// Logic Duplicated (Should clarify shared utility but inline is fine for separation)
function filterJobsForUser(jobs: any[], preferences: string[]): any[] {
    if (!preferences || preferences.length === 0) return [];

    const normalizedPrefs = preferences.map(p => p.toLowerCase());
    return jobs.filter(job => {
        const title = job.title.toLowerCase();
        const tags = (job.tags || []).map((t: string) => t.toLowerCase());
        return normalizedPrefs.some(pref => title.includes(pref) || tags.includes(pref));
    });
}

function getFallbackJobs(jobs: any[]): any[] {
    return jobs.slice(0, 10);
}

function generateWeeklyFreeEmailHtml(firstName: string, jobs: any[], unsubscribeUrl: string) {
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
            <p style=\"color: #6b7280; font-size: 16px;\">Wednesday Weekly Drop</p>
        </div>
        
        <!-- UPSELL BANNER -->
        <div style=\"background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 16px; margin-bottom: 32px; text-align: center;\">
            <p style=\"margin: 0 0 8px 0; font-weight: 600; color: #1e40af;\">Want these jobs 48 hours earlier?</p>
            <p style=\"margin: 0 0 16px 0; font-size: 14px; color: #1e3a8a;\">Pro members saw these jobs on Monday. In remote work, speed is everything.</p>
            <a href=\"https://onlyremote.org/pricing\" style=\"display: inline-block; background-color: #2563eb; color: #ffffff; padding: 8px 16px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 500;\">Upgrade to Pro</a>
        </div>
        
        <p style=\"margin-bottom: 24px;\">Hi ${firstName},</p>
        <p style=\"margin-bottom: 32px;\">Here are tailored remote jobs that match your profile:</p>
        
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
