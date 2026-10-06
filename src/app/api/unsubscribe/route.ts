import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { verifyUnsubscribeToken } from '@/lib/unsubscribe-token';

export async function GET(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');
    const token = searchParams.get('token');

    if (!id || !token) {
        return new NextResponse('Missing required parameters.', { status: 400 });
    }

    const isValid = verifyUnsubscribeToken(id, token);

    if (!isValid) {
        return new NextResponse('Invalid or expired unsubscribe link.', { status: 403 });
    }

    const supabase = createAdminClient();

    const { error } = await supabase
        .from('profiles')
        .update({ email_notifications: false })
        .eq('id', id);

    if (error) {
        console.error('[Unsubscribe API] Failed to update profile:', error);
        return new NextResponse('An error occurred while processing your request.', { status: 500 });
    }

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://onlyremote.org';
    const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Unsubscribed Successfully</title>
        <style>
            body {
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
                background-color: #f9fafb;
                color: #111827;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                height: 100vh;
                margin: 0;
            }
            .container {
                background-color: white;
                padding: 40px;
                border-radius: 12px;
                box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
                text-align: center;
                max-width: 400px;
            }
            h1 {
                font-size: 24px;
                margin-bottom: 16px;
                color: #111827;
            }
            p {
                color: #4b5563;
                margin-bottom: 24px;
                line-height: 1.5;
            }
            .button {
                display: inline-block;
                background-color: #000000;
                color: white;
                padding: 10px 20px;
                border-radius: 6px;
                text-decoration: none;
                font-weight: 500;
                transition: opacity 0.2s;
            }
            .button:hover {
                opacity: 0.8;
            }
        </style>
    </head>
    <body>
        <div class="container">
            <h1>Unsubscribed Successfully</h1>
            <p>You have been unsubscribed from OnlyRemote weekly emails. You will no longer receive these notifications.</p>
            <p>If you did this by mistake, you can re-enable emails in your dashboard preferences.</p>
            <a href="${appUrl}/dashboard/preferences" class="button">Go to Preferences</a>
        </div>
    </body>
    </html>
    `;

    return new NextResponse(html, {
        status: 200,
        headers: {
            'Content-Type': 'text/html; charset=utf-8',
        },
    });
}

export async function POST(request: NextRequest) {
    const searchParams = request.nextUrl.searchParams;
    const id = searchParams.get('id');
    const token = searchParams.get('token');

    if (!id || !token) {
        return new NextResponse('Missing required parameters.', { status: 400 });
    }

    const isValid = verifyUnsubscribeToken(id, token);

    if (!isValid) {
        return new NextResponse('Invalid or expired unsubscribe link.', { status: 403 });
    }

    const supabase = createAdminClient();

    const { error } = await supabase
        .from('profiles')
        .update({ email_notifications: false })
        .eq('id', id);

    if (error) {
        console.error('[Unsubscribe API] Failed to update profile via POST:', error);
        return new NextResponse('Internal error', { status: 500 });
    }

    return new NextResponse('Unsubscribed', { status: 200 });
}
