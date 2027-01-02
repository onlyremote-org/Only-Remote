import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getJob } from '@/lib/api/jobs'
import { Metadata } from 'next'

export const revalidate = 86400 // Cache individual job pages for 24h to slash crawler CPU

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const job = await getJob(id)

  if (!job) {
    return { title: 'Job Not Found' }
  }

  return {
    title: `${job.title} at ${job.company_name} - Remote Job`,
    description: `Apply for ${job.title} at ${job.company_name}. ${job.location || 'Remote'} position. ${job.salary_range ? `Salary: ${job.salary_range}.` : ''} Found on Only Remote.`,
    openGraph: {
      title: `${job.title} at ${job.company_name}`,
      description: `${job.location || 'Remote'} role at ${job.company_name}. Apply now on Only Remote.`,
      url: `https://onlyremote.org/jobs/${id}`,
      type: 'article',
    },
    alternates: {
      canonical: `https://onlyremote.org/jobs/${id}`,
    },
  }
}

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const job = await getJob(id)

  if (!job) {
    notFound()
  }

  // JobPosting JSON-LD for AI and search engines
  const jobJsonLd = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    "title": job.title,
    "description": job.description,
    "datePosted": job.created_at,
    "hiringOrganization": {
      "@type": "Organization",
      "name": job.company_name,
      ...(job.company_logo ? { "logo": job.company_logo } : {}),
    },
    "jobLocation": {
      "@type": "Place",
      "address": {
        "@type": "PostalAddress",
        "addressLocality": job.location || "Remote",
      },
    },
    "jobLocationType": "TELECOMMUTE",
    "applicantLocationRequirements": {
      "@type": "Country",
      "name": "Worldwide",
    },
    "employmentType": "FULL_TIME",
    ...(job.salary_range ? { "baseSalary": { "@type": "MonetaryAmount", "currency": "USD", "value": { "@type": "QuantitativeValue", "value": job.salary_range } } } : {}),
    "url": `https://onlyremote.org/jobs/${id}`,
    "directApply": true,
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jobJsonLd) }}
      />
      <div className="bg-background py-24 sm:py-32">
        <div className="mx-auto max-w-7xl px-6 lg:px-8">
          <div className="mx-auto max-w-2xl lg:mx-0">
            <Link href="/jobs" className="text-sm font-semibold leading-6 text-primary hover:text-primary/80">
              ← Back to Jobs
            </Link>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              {job.title}
            </h1>
            <p className="mt-2 text-lg leading-8 text-muted-foreground">
              {job.company_name} • {job.location || 'Remote'}
            </p>
          </div>
          <div className="mx-auto mt-10 max-w-2xl gap-x-8 gap-y-16 border-t border-border pt-10 sm:mt-16 sm:pt-16 lg:mx-0 lg:max-w-none">
            <div className="prose prose-lg prose-invert text-muted-foreground max-w-none">
              <p className="whitespace-pre-wrap">{job.description}</p>
            </div>
            <div className="mt-10">
              <a
                href={job.apply_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-full bg-primary px-8 py-3.5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/25 transition-all hover:bg-primary/90 hover:shadow-primary/40"
              >
                Apply for this job
              </a>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}
