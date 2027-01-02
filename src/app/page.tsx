import { createPublicClient } from '@/lib/supabase/public'
import { HomeHeroActions } from '@/components/landing/HomeHeroActions'
import { HomeJobTeaser } from '@/components/landing/HomeJobTeaser'
import { BenefitsSection } from '@/components/landing/BenefitsSection'
import { PricingTable } from '@/components/landing/PricingTable'
import { TrustBar } from '@/components/landing/TrustBar'
import { FAQSection } from '@/components/landing/FAQSection'
import { makeSnippet, stripHtml } from '@/lib/jobs/text'
import { Job } from '@/lib/jobs/types'
import { Suspense } from 'react'

export const revalidate = 3600 // Cache homepage on Vercel CDN for 1 hour (0ms Node CPU for bots/guests)

export default async function Home() {
  const supabase = createPublicClient()
  const [{ count }, { data: rawJobs }] = await Promise.all([
    supabase.from('jobs').select('*', { count: 'planned', head: true }),
    supabase
      .from('jobs')
      .select('id, external_id, title, company_name, company_logo, location, salary_range, description, apply_url, tags, source, created_at')
      .order('created_at', { ascending: false })
      .limit(30),
  ])

  const roundedJobCount = count ? Math.round(count / 1000) * 1000 : 11000
  const formattedCount = new Intl.NumberFormat('en-US').format(roundedJobCount)

  const jobs: Job[] = (rawJobs || []).map((job: any) => ({
    id: job.external_id || job.id,
    title: stripHtml(job.title || ''),
    company: stripHtml(job.company_name || 'Unknown Company'),
    company_logo: job.company_logo || null,
    location: stripHtml(job.location || 'Remote'),
    category: [],
    job_type: null,
    salary: job.salary_range || null,
    description_snippet: makeSnippet(job.description || '', 220),
    description: '',
    apply_url: job.apply_url || '#',
    source_url: job.apply_url || '#',
    tags: Array.isArray(job.tags) ? job.tags : [],
    source: job.source || 'other',
    published_at: job.created_at,
  }))

  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-background flex flex-col">
      {/* Background Effects */}
      <div className="absolute inset-0 -z-10 h-full w-full bg-[linear-gradient(to_right,#80808012_1px,transparent_1px),linear-gradient(to_bottom,#80808012_1px,transparent_1px)] bg-[size:24px_24px]"></div>
      <div className="absolute left-0 right-0 top-0 -z-10 m-auto h-[310px] w-[310px] rounded-full bg-primary/20 opacity-20 blur-[100px]"></div>

      <div className="flex flex-col overflow-hidden pb-8 lg:pb-12">
        {/* Hero Section */}
        <div className="flex flex-col items-center justify-center pt-12 sm:pt-16 pb-8">
          <div className="mb-8">
            <div className="inline-flex space-x-6">
              <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold leading-6 text-primary ring-1 ring-inset ring-primary/20 glass-gleam">
                New Jobs Added Daily
              </span>
            </div>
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
          <HomeHeroActions formattedCount={formattedCount} />
          <p className="mt-6 text-sm font-medium text-muted-foreground">
            Trusted by <span className="text-foreground">1,000+</span> remote professionals
          </p>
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

