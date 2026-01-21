
'use client'

// import { createPremiumCheckout } from "@/app/actions/payment";
import { Button } from "@/components/ui/button";
import { Loader2, Sparkles } from "lucide-react";
import { useState } from "react";

export function PremiumButton({ userId, gumroadProductId }: { userId: string; gumroadProductId: string }) {
    if (!userId || !gumroadProductId) return null;

    return (
        <a
            href={`https://gum.co/${gumroadProductId}?wanted=true&userid=${userId}`}
            className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 h-10 px-4 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white border-0"
        >
            <Sparkles className="mr-2 h-4 w-4" />
            Upgrade to Premium
        </a>
    );
}
