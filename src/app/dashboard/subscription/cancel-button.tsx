'use client'

import { useState } from 'react'
import { cancelSubscription } from './actions'
import { Loader2 } from 'lucide-react'

export function CancelSubscriptionButton() {
    const [isLoading, setIsLoading] = useState(false)
    const [showConfirm, setShowConfirm] = useState(false)
    const [error, setError] = useState('')

    const handleCancel = async () => {
        setIsLoading(true)
        setError('')
        try {
            const result = await cancelSubscription()
            if (result.error) {
                setError(result.error)
            } else {
                // Success - UI will update via revalidatePath
                setShowConfirm(false)
            }
        } catch (e) {
            setError('An unexpected error occurred')
        } finally {
            setIsLoading(false)
        }
    }

    if (showConfirm) {
        return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <div className="w-full max-w-sm rounded-lg bg-card p-6 shadow-xl ring-1 ring-border">
                    <h3 className="text-lg font-semibold text-foreground">Cancel Subscription?</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                        Are you sure you want to cancel? You will lose access to Pro features immediately.
                    </p>

                    {error && (
                        <p className="mt-3 text-sm text-red-500">{error}</p>
                    )}

                    <div className="mt-6 flex justify-end gap-3">
                        <button
                            onClick={() => setShowConfirm(false)}
                            disabled={isLoading}
                            className="rounded-md px-3 py-2 text-sm font-semibold text-muted-foreground hover:bg-muted"
                        >
                            Keep Subscription
                        </button>
                        <button
                            onClick={handleCancel}
                            disabled={isLoading}
                            className="inline-flex items-center gap-2 rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                        >
                            {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
                            {isLoading ? 'Canceling...' : 'Confirm Cancel'}
                        </button>
                    </div>
                </div>
            </div>
        )
    }

    return (
        <button
            onClick={() => setShowConfirm(true)}
            className="mt-3 block w-full rounded-md bg-red-500/10 px-3 py-2 text-center text-sm font-semibold text-red-500 hover:bg-red-500/20 transition-colors"
        >
            Cancel Subscription
        </button>
    )
}
