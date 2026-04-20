'use client'

const companies = [
    { name: 'Stripe', logo: 'https://cdn.simpleicons.org/stripe/white' },
    { name: 'Airbnb', logo: 'https://cdn.simpleicons.org/airbnb/white' },
    { name: 'GitHub', logo: 'https://cdn.simpleicons.org/github/white' },
    { name: 'Discord', logo: 'https://cdn.simpleicons.org/discord/white' },
    { name: 'Vercel', logo: 'https://cdn.simpleicons.org/vercel/white' },
    { name: 'Shopify', logo: 'https://cdn.simpleicons.org/shopify/white' },
    { name: 'HubSpot', logo: 'https://cdn.simpleicons.org/hubspot/white' },
]

export function TrustBar() {
    return (
        <div className="w-full py-12 bg-background/50 border-y border-border/30 overflow-hidden">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <p className="text-center text-sm font-semibold leading-8 text-muted-foreground uppercase tracking-widest mb-8">
                    Companies hiring top remote talent
                </p>
                <div className="relative flex overflow-x-hidden">
                    {/* First continuous block */}
                    <div className="animate-marquee flex w-max shrink-0 items-center justify-start gap-24 pr-24 group">
                        {[...companies, ...companies].map((company, index) => (
                            <div key={`${company.name}-1-${index}`} className="flex shrink-0 items-center justify-center grayscale opacity-40 hover:grayscale-0 hover:opacity-100 transition-all duration-300">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    className="max-h-10 w-auto object-contain min-w-[100px]"
                                    src={company.logo}
                                    alt={company.name}
                                />
                            </div>
                        ))}
                    </div>
                    {/* Second continuous block (mirrored) */}
                    <div aria-hidden="true" className="animate-marquee flex w-max shrink-0 items-center justify-start gap-24 pr-24 group">
                        {[...companies, ...companies].map((company, index) => (
                            <div key={`${company.name}-2-${index}`} className="flex shrink-0 items-center justify-center grayscale opacity-40 hover:grayscale-0 hover:opacity-100 transition-all duration-300">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img
                                    className="max-h-10 w-auto object-contain min-w-[100px]"
                                    src={company.logo}
                                    alt={company.name}
                                />
                            </div>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}
