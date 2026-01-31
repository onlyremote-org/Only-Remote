
export async function cancelGumroadSubscription(subscriptionId: string) {
    if (!process.env.GUMROAD_ACCESS_TOKEN) {
        throw new Error('Missing GUMROAD_ACCESS_TOKEN')
    }

    // https://api.gumroad.com/v2/subscriptions/:id/cancelled
    const res = await fetch(`https://api.gumroad.com/v2/subscriptions/${subscriptionId}/cancelled`, {
        method: 'PUT',
        headers: {
            'Authorization': `Bearer ${process.env.GUMROAD_ACCESS_TOKEN}`,
            'Content-Type': 'application/json'
        }
    })

    if (!res.ok) {
        const error = await res.text()
        console.error('Gumroad Cancellation Error:', error)
        throw new Error('Failed to cancel subscription with Gumroad')
    }

    return res.json()
}
