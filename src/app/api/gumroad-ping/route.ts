import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'


async function createSupabaseAdmin() {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

    if (!supabaseServiceKey) {
        throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY for webhook')
    }

    return createSupabaseClient(supabaseUrl, supabaseServiceKey, {
        auth: {
            autoRefreshToken: false,
            persistSession: false
        }
    })
}

export async function POST(req: Request) {
    try {
        const formData = await req.formData()
        const seller_id = formData.get('seller_id') as string
        const email = formData.get('email') as string
        // Custom params are sent as url_params[key]
        const userId = formData.get('url_params[userid]') as string

        // 1. Verify Request
        if (seller_id !== process.env.GUMROAD_SELLER_ID) {
            console.error('Gumroad Verification Failed: Invalid Seller ID')
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 })
        }

        // 2. Determine Lifecycle State & Resource
        const resourceName = formData.get('resource_name') as string
        const isRefunded = formData.get('refunded') === 'true'

        // Gumroad sends 'cancellation' when they click cancel (period not over)
        // Gumroad sends 'subscription_ended' or 'subscription_failed' when access is truly over
        const isCancelled = formData.get('cancelled') === 'true' || resourceName === 'cancellation'
        const isEnded = resourceName === 'subscription_ended' || resourceName === 'subscription_failed'
        const isSaleOrUpdate = resourceName === 'sale' || resourceName === 'subscription_updated'

        // 3. Identify User
        const supabaseAdmin = await createSupabaseAdmin()
        let targetUserId = userId
        const subscriptionId = formData.get('subscription_id') as string

        // 3a. Lookup by Subscription ID (Most reliable for renewals)
        if (!targetUserId && subscriptionId) {
            console.log(`Gumroad Ping: Missing userid param, attempting subscription_id lookup for ${subscriptionId}`)
            const { data: user } = await supabaseAdmin
                .from('profiles')
                .select('id')
                .eq('gumroad_subscription_id', subscriptionId)
                .single()

            if (user) {
                targetUserId = user.id
                console.log(`Gumroad Ping: Found user ${targetUserId} by subscription_id`)
            }
        }

        // 3b. Lookup by Email (Fallback)
        if (!targetUserId && email) {
            console.log(`Gumroad Ping: Missing userid and sub_id, attempting email lookup for ${email}`)
            const { data: user } = await supabaseAdmin
                .from('profiles')
                .select('id')
                .eq('email', email)
                .single()

            if (user) {
                targetUserId = user.id
                console.log(`Gumroad Ping: Found user ${targetUserId} by email`)
            } else {
                console.warn(`Gumroad Ping: Could not find user by email ${email}`)
            }
        }


        if (targetUserId) {
            let updateData: any = {}

            if (isRefunded || isEnded) {
                console.log(`Processing Refund/End for user ${targetUserId}. Resource: ${resourceName}`)
                updateData = {
                    subscription_tier: 'free',
                    subscription_plan: 'free',
                    subscription_status: isRefunded ? 'refunded' : 'expired',
                    is_premium: false,
                    updated_at: new Date().toISOString(),
                    subscription_period_end: null,
                    cancel_at_period_end: false
                }
            } else if (isCancelled) {
                console.log(`Processing Cancellation for user ${targetUserId}`)
                // They cancelled, but period is not over yet. They stay premium.
                updateData = {
                    subscription_status: 'canceled',
                    cancel_at_period_end: true,
                    updated_at: new Date().toISOString()
                }
            } else if (isSaleOrUpdate) {
                // Active Sale / Recurring Charge
                console.log(`Processing Active Sale/Update for user ${targetUserId}`)
                const permalink = formData.get('permalink') as string

                // Determine Tier and Period based on Permalink
                let tier = 'pro_monthly'
                let daysToAdd = 31

                if (permalink === 'gorgpm') {
                    tier = 'pro_annual'
                    daysToAdd = 366
                } else if (permalink === 'uyuakn') {
                    tier = 'pro_quarterly'
                    daysToAdd = 93
                } else if (permalink === 'eajxq') {
                    tier = 'pro_monthly'
                    daysToAdd = 31
                }

                const periodEnd = new Date()
                periodEnd.setDate(periodEnd.getDate() + daysToAdd)

                updateData = {
                    subscription_tier: 'pro', // Legacy support
                    subscription_plan: tier,   // New multi-tier system
                    subscription_status: 'active',
                    is_premium: true,
                    updated_at: new Date().toISOString(),
                    gumroad_subscription_id: subscriptionId,
                    subscription_period_end: periodEnd.toISOString(),
                    subscription_renewal_date: periodEnd.toISOString(),
                    cancel_at_period_end: false
                }
            } else {
                console.log(`Ignoring unrecognized resource_name: ${resourceName} for user ${targetUserId}`)
                return NextResponse.json({ success: true, message: 'Ignored event type' })
            }

            const { error } = await supabaseAdmin
                .from('profiles')
                .update(updateData)
                .eq('id', targetUserId)

            if (error) {
                console.error('Database Update Failed:', error)
                return NextResponse.json({ error: 'Database update failed' }, { status: 500 })
            }

            console.log(`Success: Updated user ${targetUserId} status via Gumroad`)
        } else if (email) {
            console.error('Gumroad Ping Failed: No userid provided and cannot lookup by email without auth access.')
            return NextResponse.json({ message: 'User not found, but received' }, { status: 200 })
        }

        return NextResponse.json({ success: true })
    } catch (error) {
        console.error('Gumroad Webhook Error:', error)
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 })
    }
}

