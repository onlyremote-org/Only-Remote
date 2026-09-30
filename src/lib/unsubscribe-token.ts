import crypto from 'crypto';

const getSecret = () => process.env.CRON_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || 'fallback-secret-for-dev';

export function generateUnsubscribeToken(userId: string): string {
    const secret = getSecret();
    return crypto.createHmac('sha256', secret).update(userId).digest('hex');
}

export function verifyUnsubscribeToken(userId: string, token: string): boolean {
    const expectedToken = generateUnsubscribeToken(userId);
    return expectedToken === token;
}
