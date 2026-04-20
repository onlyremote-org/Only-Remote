import { PricingTable } from '@/components/landing/PricingTable'

export default function PricingPage() {
    return (
        <div className="bg-background py-24 sm:py-32">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <div className="mx-auto max-w-4xl text-center">
                    <h2 className="text-base font-semibold leading-7 text-primary">Pricing</h2>
                    <p className="mt-2 text-4xl font-bold tracking-tight text-foreground sm:text-5xl">
                        Invest in your remote career
                    </p>
                </div>
                <p className="mx-auto mt-6 max-w-2xl text-center text-lg leading-8 text-muted-foreground">
                    Choose the plan that fits your job search needs. Cancel anytime.
                </p>
                
                <PricingTable />

                <div className="mx-auto mt-24 max-w-2xl">
                    <h2 className="text-2xl font-bold leading-10 tracking-tight text-foreground mb-6">Frequently asked questions</h2>
                    <dl className="space-y-8">
                        <div>
                            <dt className="text-base font-semibold leading-7 text-foreground">How do I cancel my subscription?</dt>
                            <dd className="mt-2 text-base leading-7 text-muted-foreground">
                                You can cancel anytime directly from your Dashboard. We use <strong>Gumroad</strong> for secure payment processing, so you will manage your billing (cancellations, card updates, receipts) via your specialized Gumroad Library link.
                            </dd>
                        </div>
                        <div>
                            <dt className="text-base font-semibold leading-7 text-foreground">Is my credit card information safe?</dt>
                            <dd className="mt-2 text-base leading-7 text-muted-foreground">
                                Yes. <strong>We do not see or store your credit card details.</strong> All payments are encrypted and processed securely by Gumroad.
                            </dd>
                        </div>
                        <div>
                            <dt className="text-base font-semibold leading-7 text-foreground">What happens when I cancel?</dt>
                            <dd className="mt-2 text-base leading-7 text-muted-foreground">
                                Your subscription will be cancelled immediately, and you will not be charged again. You can always resubscribe later with a single click.
                            </dd>
                        </div>
                    </dl>
                </div>
            </div>
        </div>
    )
}
