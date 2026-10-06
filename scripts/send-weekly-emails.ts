import { createClient } from '@supabase/supabase-js';
import { fetchAggregatedJobs } from '../src/lib/jobs/aggregate';
import { sendSmartEmail } from '../src/lib/email';
import { generateUnsubscribeToken } from '../src/lib/unsubscribe-token';

// --- Type Definitions ---
interface Job {
    id: string;
    title: string;
    company: string;
    url: string;
    tags: string[];
    created_at: string;
}

interface User {
    id: string;
    email: string;
    full_name: string;
    job_preferences: string[];
}

// --- Configuration ---
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const BREVO_API_KEY = process.env.BREVO_API_KEY;
const RESEND_API_KEY = process.env.RESEND_API_KEY;
const SENDER_EMAIL = process.env.NEXT_PUBLIC_Support_Email || 'noreply@onlyremote.org';
const SENDER_NAME = 'Only Remote';

if (!SUPABASE_URL || !SUPABASE_KEY || (!BREVO_API_KEY && !RESEND_API_KEY)) {
    console.error('Missing required environment variables: SUPABASE_URL, SUPABASE_KEY, and at least one email provider key (BREVO_API_KEY or RESEND_API_KEY).');
    process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false }
});

// --- CLI Arguments ---
const args = process.argv.slice(2);
const actionArg = args.find(a => a.startsWith('--action='))?.split('=')[1] || 'send';
const tierArg = args.find(a => a.startsWith('--tier='))?.split('=')[1];

// --- Helper Functions ---
async function sendEmailWrapper(toEmail: string, toName: string, subject: string, htmlContent: string, unsubscribeUrl?: string) {
    const result = await sendSmartEmail({
        to: [{ email: toEmail, name: toName }],
        subject,
        html: htmlContent,
        sender: { name: SENDER_NAME, email: SENDER_EMAIL },
        unsubscribeUrl
    });

    if (!result.success) {
        throw new Error(`Email send failed: ${result.error instanceof Error ? result.error.message : JSON.stringify(result.error)}`);
    }
    return result.data;
}

function filterJobsForUser(jobs: Job[], preferences: string[]): Job[] {
    if (!preferences || preferences.length === 0) return [];
    const normalizedPrefs = preferences.map(p => p.toLowerCase());
    return jobs.filter(job => {
        const title = job.title.toLowerCase();
        const tags = (job.tags || []).map(t => t.toLowerCase());
        return normalizedPrefs.some(pref => title.includes(pref) || tags.includes(pref));
    });
}

function getFallbackJobs(jobs: Job[]): Job[] {
    return jobs.slice(0, 10);
}

function generateHtml(firstName: string, jobs: Job[], isPro: boolean, unsubscribeUrl: string) {
    const jobsListHtml = jobs.map(job => `
        <div style="margin-bottom: 24px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; background-color: #ffffff;">
            <h3 style="margin: 0 0 4px 0; font-size: 18px; font-weight: 600; color: #111827;">${job.title}</h3>
            <p style="margin: 0 0 12px 0; font-size: 14px; color: #6b7280;">${job.company}</p>
            <div style="margin-bottom: 16px;">
                 ${(job.tags || []).slice(0, 3).map((tag: string) => `<span style="display: inline-block; margin-right: 8px; font-size: 12px; color: #6b7280; background: #f9fafb; padding: 2px 6px; border-radius: 4px; border: 1px solid #e5e7eb;">${tag}</span>`).join('')}
            </div>
            <a href="${job.url}" style="display: inline-block; background-color: #000000; color: #ffffff; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 500;">Apply Now</a>
        </div>
    `).join('');

    const dayName = isPro ? 'Monday' : 'Wednesday';
    const introText = isPro 
        ? "Here are your top matched remote jobs for this week. As a Pro member, you are seeing these first!"
        : "Here are tailored remote jobs that match your profile:";

    let upsellHtml = '';
    if (!isPro) {
        upsellHtml = `
        <!-- UPSELL BANNER -->
        <div style="background-color: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 16px; margin-bottom: 32px; text-align: center;">
            <p style="margin: 0 0 8px 0; font-weight: 600; color: #1e40af;">Want these jobs 48 hours earlier?</p>
            <p style="margin: 0 0 16px 0; font-size: 14px; color: #1e3a8a;">Pro members saw these jobs on Monday. In remote work, speed is everything.</p>
            <a href="https://onlyremote.org/pricing" style="display: inline-block; background-color: #2563eb; color: #ffffff; padding: 8px 16px; border-radius: 6px; text-decoration: none; font-size: 14px; font-weight: 500;">Upgrade to Pro</a>
        </div>`;
    }

    return `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"></head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; line-height: 1.5; color: #374151; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="text-align: center; margin-bottom: 32px;">
            <h1 style="color: #111827; font-size: 24px; font-weight: 800; margin-bottom: 8px;">OnlyRemote</h1>
            <p style="color: #6b7280; font-size: 16px;">${dayName} Weekly Drop</p>
        </div>
        ${upsellHtml}
        <p style="margin-bottom: 24px;">Hi ${firstName},</p>
        <p style="margin-bottom: 32px;">${introText}</p>
        <div style="margin-bottom: 32px;">${jobsListHtml}</div>
        <div style="text-align: center; padding-top: 32px; border-top: 1px solid #e5e7eb; color: #9ca3af; font-size: 12px;">
            <p>&copy; ${new Date().getFullYear()} OnlyRemote. All rights reserved.</p>
            <p><a href="${unsubscribeUrl}" style="color: #9ca3af; text-decoration: underline;">Unsubscribe from weekly emails</a> &middot; <a href="https://onlyremote.org/dashboard/preferences" style="color: #9ca3af; text-decoration: underline;">Manage Preferences</a></p>
        </div>
    </body>
    </html>
    `;
}

// --- Action: Cleanup ---
async function handleCleanup() {
    console.log('[Janitor] Starting subscription cleanup check...');
    const now = new Date().toISOString();

    // 1. Fetch profiles where subscription period has passed
    const { data: expiredUsers, error: fetchError } = await supabase
        .from('profiles')
        .select('id, email, subscription_period_end')
        .or('subscription_tier.eq.pro,is_premium.eq.true')
        .not('subscription_period_end', 'is', null)
        .lt('subscription_period_end', now);

    if (fetchError) {
        console.error('[Janitor] Error fetching expired users:', fetchError);
    }

    // 2. Fetch profiles in a desynchronized state (free tier with is_premium=true and no period end)
    const { data: desyncedUsers, error: desyncError } = await supabase
        .from('profiles')
        .select('id, email, subscription_period_end')
        .eq('subscription_tier', 'free')
        .eq('is_premium', true)
        .is('subscription_period_end', null);

    if (desyncError) {
        console.error('[Janitor] Error fetching desynced users:', desyncError);
    }

    const allUsersToDowngrade = [
        ...(expiredUsers || []),
        ...(desyncedUsers || [])
    ];

    // Deduplicate by ID
    const uniqueUsersMap = new Map<string, typeof allUsersToDowngrade[0]>();
    allUsersToDowngrade.forEach(u => uniqueUsersMap.set(u.id, u));
    const targetUsers = Array.from(uniqueUsersMap.values());

    if (targetUsers.length === 0) {
        console.log('[Janitor] No expired or desynced Pro users found.');
        return;
    }

    console.log(`[Janitor] Found ${targetUsers.length} expired/desynced users. Downgrading to Free...`);

    const { error: updateError } = await supabase
        .from('profiles')
        .update({
            subscription_tier: 'free',
            subscription_plan: 'free',
            subscription_status: 'expired',
            is_premium: false,
            updated_at: new Date().toISOString()
        })
        .in('id', targetUsers.map(u => u.id));

    if (updateError) {
        console.error('[Janitor] Error during downgrade:', updateError);
    } else {
        targetUsers.forEach(u => console.log(`[Janitor] Downgraded: ${u.email} (End date: ${u.subscription_period_end || 'N/A'})`));
        console.log(`[Janitor] Successfully downgraded ${targetUsers.length} users.`);
    }
}

// --- Action: Send Emails ---
async function handleSend() {
    if (tierArg !== 'pro' && tierArg !== 'free') {
        console.error('Invalid or missing tier argument for send action. Use --tier=pro or --tier=free');
        process.exit(1);
    }

    console.log(`[Email Script] Starting run for ${tierArg} tier users...`);

    // Safeguard: Run cleanup before sending to make sure we don't send Pro emails to expired users
    if (tierArg === 'pro') {
        await handleCleanup();
    }

    // 1. Fetch Cached Jobs
    const lookbackDays = tierArg === 'pro' ? 3 : 7;
    const lookbackDate = new Date();
    lookbackDate.setDate(lookbackDate.getDate() - lookbackDays);

    const { data: recentJobs, error: jobsError } = await supabase
        .from('weekly_digest_jobs')
        .select('*')
        .gte('created_at', lookbackDate.toISOString());

    if (jobsError || !recentJobs || recentJobs.length === 0) {
        console.error('[Email Script] No jobs found or error:', jobsError);
        process.exit(0);
    }

    // 2. Fetch Users
    const { data: users, error: usersError } = await supabase
        .from('profiles')
        .select('id, email, full_name, job_preferences')
        .eq('subscription_tier', tierArg)
        .eq('email_notifications', true)
        .not('email', 'is', null);

    if (usersError || !users) {
        console.error('[Email Script] Error fetching users:', usersError);
        process.exit(1);
    }
    
    console.log(`[Email Script] Sending to ${users.length} active ${tierArg} subscribers.`);

    // 3. Batch Send
    const CHUNK_SIZE = 20;
    let sentCount = 0;

    for (let i = 0; i < users.length; i += CHUNK_SIZE) {
        const chunk = users.slice(i, i + CHUNK_SIZE);
        const results = await Promise.all(chunk.map(async (user) => {
            try {
                let matchedJobs = filterJobsForUser(recentJobs as Job[], user.job_preferences);
                if (matchedJobs.length === 0) matchedJobs = getFallbackJobs(recentJobs as Job[]);
                const finalJobs = matchedJobs.slice(0, 10);

                const firstName = user.full_name ? user.full_name.split(' ')[0] : 'there';
                const isPro = tierArg === 'pro';
                const unsubscribeUrl = `https://onlyremote.org/api/unsubscribe?id=${user.id}&token=${generateUnsubscribeToken(user.id)}`;
                const emailHtml = generateHtml(firstName, finalJobs, isPro, unsubscribeUrl);
                const subject = isPro ? `🎯 10 New Remote Jobs for You` : `🚀 Top 10 Remote Jobs for You`;

                await sendEmailWrapper(user.email, user.full_name || firstName, subject, emailHtml, unsubscribeUrl);
                return true;
            } catch (err) {
                console.error(`[Email Script] Failed to send to ${user.email}:`, err);
                return false;
            }
        }));
        sentCount += results.filter(Boolean).length;
    }
    console.log(`[Email Script] Completed! Sent ${sentCount} emails.`);
}

// --- Action: Fetch ---
async function handleFetch() {
    console.log('[Fetch] Starting Weekly Job Fetch...');
    try {
        // Fetch 300 to ensure we get enough new ones
        const { jobs } = await fetchAggregatedJobs({ limit: 300 });
        console.log(`[Fetch] Fetched ${jobs.length} jobs from APIs.`);

        const validJobs = jobs.filter(job => job.title && job.apply_url && job.id);
        if (validJobs.length === 0) {
            console.log('[Fetch] No valid jobs found to insert.');
            return;
        }

        // 1. Insert into main jobs table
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
                ignoreDuplicates: false,
            });

        if (mainDbError) {
            console.error('[Fetch] Error inserting into main jobs table:', mainDbError);
        } else {
            console.log(`[Fetch] Inserted/Updated ${mainDbJobs.length} jobs in main 'jobs' table.`);
        }

        // 2. Insert into weekly_digest_jobs queue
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
                ignoreDuplicates: false,
            });

        if (weeklyError) {
            console.error('[Fetch] Error inserting into weekly_digest_jobs:', weeklyError);
            throw weeklyError;
        }
        console.log(`[Fetch] Successfully processed ${weeklyJobs.length} jobs for weekly digest.`);

        // 3. Cleanup Old Jobs (> 30 days)
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        const { error: deleteError } = await supabase
            .from('weekly_digest_jobs')
            .delete()
            .lt('created_at', thirtyDaysAgo.toISOString());

        if (deleteError) {
            console.error('[Fetch] Error cleaning up old jobs:', deleteError);
        } else {
            console.log('[Fetch] Cleaned up jobs older than 30 days.');
        }

    } catch (error) {
        console.error('[Fetch] Fatal error during fetch action:', error);
        process.exit(1);
    }
}

// --- Main Runner ---
async function main() {
    if (actionArg === 'cleanup') {
        await handleCleanup();
    } else if (actionArg === 'send') {
        await handleSend();
    } else if (actionArg === 'fetch') {
        await handleFetch();
    } else {
        console.error(`Unknown action: ${actionArg}`);
        process.exit(1);
    }
}

main().catch(err => {
    console.error('[Script] Fatal error:', err);
    process.exit(1);
});
