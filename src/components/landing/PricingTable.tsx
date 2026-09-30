'use client'

import Link from 'next/link'
import { Check } from 'lucide-react'
import { pricingTiers } from '@/lib/constants/pricing'

function classNames(...classes: string[]) {
    return classes.filter(Boolean).join(' ')
}

export function PricingTable() {
    return (
        <div className="isolate mx-auto mt-16 grid max-w-md grid-cols-1 gap-y-8 sm:mt-20 lg:mx-0 lg:max-w-none md:grid-cols-2 lg:grid-cols-3 lg:gap-x-4 xl:gap-x-6">
            {pricingTiers.map((tier) => (
                <div
                    key={tier.id}
                    className={classNames(
                        tier.mostPopular ? 'ring-2 ring-primary scale-105 z-10' : 'ring-1 ring-white/10',
                        'rounded-3xl p-6 bg-card flex flex-col'
                    )}
                >
                    <div className="flex items-center justify-between gap-x-4">
                        <h3
                            id={tier.id}
                            className={classNames(
                                tier.mostPopular ? 'text-primary' : 'text-foreground',
                                'text-lg font-semibold leading-8'
                            )}
                        >
                            {tier.name}
                        </h3>
                        {tier.badge ? (
                            <p className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-semibold leading-5 text-primary uppercase tracking-wider">
                                {tier.badge}
                            </p>
                        ) : null}
                    </div>
                    <p className="mt-4 text-sm leading-6 text-muted-foreground flex-grow">{tier.description}</p>
                    <div className="mt-6 flex flex-col gap-1">
                        <div className="flex items-baseline gap-x-1">
                            <span className="text-4xl font-bold tracking-tight text-foreground">{tier.priceLabel}</span>
                            <span className="text-sm font-semibold leading-6 text-muted-foreground">{tier.subLabel}</span>
                        </div>
                        {(tier as any).billingDetail && (
                            <p className="text-xs text-muted-foreground">
                                {(tier as any).billingDetail}
                            </p>
                        )}
                        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
                        {(tier as any).savingsLabel && (
                            <p className="text-xs font-bold text-primary mt-1">
                                ✨ {(tier as any).savingsLabel}
                            </p>
                        )}
                        {tier.bestValue && (
                            <p className="text-[10px] text-primary font-bold uppercase tracking-widest">
                                ✨ Lock In Price
                            </p>
                        )}
                    </div>
                    <Link
                        href={tier.href}
                        aria-describedby={tier.id}
                        className={classNames(
                            tier.mostPopular
                                ? 'glass-gleam-blue text-primary-foreground shadow-sm hover:opacity-90'
                                : 'bg-white/10 text-foreground hover:bg-white/20',
                            'mt-6 block rounded-md px-3 py-2 text-center text-sm font-semibold leading-6 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary transition-all ring-1 ring-inset ring-white/10'
                        )}
                    >
                        {tier.name === 'Free' ? 'Get started' : 'Subscribe Now'}
                    </Link>
                    {/* FTC Auto-Renewal Disclosure */}
                    {(tier as any).renewalDisclosure && (
                        <p className="mt-2 text-[10px] text-center text-muted-foreground/70 leading-tight">
                            {(tier as any).renewalDisclosure}
                        </p>
                    )}
                    <ul role="list" className="mt-8 space-y-3 text-sm leading-6 text-muted-foreground">
                        {tier.features.map((feature) => (
                            <li key={feature} className="flex gap-x-3">
                                <Check className="h-5 w-5 flex-none text-primary" aria-hidden="true" />
                                <span className="text-xs">{feature}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            ))}
        </div>
    )
}
