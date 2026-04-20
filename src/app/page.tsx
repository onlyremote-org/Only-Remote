import Link from 'next/link'
import { searchJobsInDB } from '@/lib/jobs/db-search'
import { HomeJobTeaser } from '@/components/landing/HomeJobTeaser'
import { BenefitsSection } from '@/components/landing/BenefitsSection'
import { PricingTable } from '@/components/landing/PricingTable'
import { TrustBar } from '@/components/landing/TrustBar'
import { FAQSection } from '@/components/landing/FAQSection'
import { Suspense } from 'react'

export default async function Home(props: { searchParams: Promise<{ [key: string]: string | string[] | undefined }> }) {
  const searchParams = await props.searchParams
  const q = typeof searchParams.q === 'string' ? searchParams.q : undefined
  const location = typeof searchParams.location === 'string' ? searchParams.location : undefined
  const jobType = typeof searchParams.job_type === 'string' ? searchParams.job_type : undefined

  // Fetch only 3 latest jobs for the teaser
  const { jobs } = await searchJobsInDB({
    limit: 3,
    page: 1,
    q,
    location,
    job_type: jobType,
  })

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-background flex flex-col">
      {/* Background Effects */}
      <div className="absolute inset-0 -z-10 h-full w-full bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]"></div>
      <div className="absolute left-0 right-0 top-0 -z-10 m-auto h-[310px] w-[310px] rounded-full bg-primary/20 opacity-20 blur-[100px]"></div>

      <div className="flex flex-col overflow-hidden pb-8 lg:pb-12">
        {/* Hero Section */}
        <div className="flex flex-col items-center justify-center pt-12 sm:pt-16 pb-8">
          <div className="mb-8">
            <a href="/jobs" className="inline-flex space-x-6">
              <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold leading-6 text-primary ring-1 ring-inset ring-primary/20 glass-gleam">
                New Jobs Added Daily
              </span>
            </a>
          </div>
          <h1 className="text-4xl font-semibold text-foreground text-center">
            Find your next <br />
            <span className="text-4xl md:text-[6rem] font-bold mt-1 leading-none text-primary">
              Remote Career
            </span>
          </h1>
          <p className="mt-6 text-lg leading-8 text-muted-foreground max-w-2xl mx-auto text-center px-4">
            Only Remote curates the best work-from-anywhere opportunities in tech, design, marketing, and more. No commute, no boundaries.
          </p>
          <div className="mt-10 flex flex-col sm:flex-row items-center gap-6">
            <Link
              href="#teaser"
              className="rounded-full bg-primary px-8 py-3.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Browse Open Roles
            </Link>
            <Link href="/signup" className="text-sm font-semibold leading-6 text-foreground hover:text-primary transition-colors">
              Create Profile <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>

        {/* Global Trust Bar */}
        <TrustBar />

        {/* Dynamic Job Teaser Section */}
        <div id="teaser" className="w-full bg-card/30 border-y border-border/50">
          <Suspense fallback={<div className="h-96 flex items-center justify-center text-muted-foreground animate-pulse">Loading preview...</div>}>
            <HomeJobTeaser jobs={jobs} />
          </Suspense>
        </div>

        {/* Benefits Section */}
        <div className="border-b border-border/50">
            <BenefitsSection />
        </div>

        {/* Pricing Section */}
        <div className="pt-12 pb-12 sm:pt-16 sm:pb-16">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <div className="mx-auto max-w-4xl text-center mb-16">
                    <h2 className="text-base font-semibold leading-7 text-primary">Transparent Pricing</h2>
                    <p className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                        Invest in your remote career
                    </p>
                    <p className="mt-6 text-lg leading-8 text-muted-foreground">
                        Unlock powerful AI tools and access to all remote jobs.
                    </p>
                </div>
                <PricingTable />
            </div>
        </div>

        {/* FAQ Section */}
        <div className="border-t border-border/30">
            <FAQSection />
        </div>
      </div>
    </div>
  )
}
