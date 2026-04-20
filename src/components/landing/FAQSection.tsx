'use client'

import { useState } from 'react'
import { Plus, Minus } from 'lucide-react'

const faqs = [
    {
        question: "How does the AI Resume Scanner work?",
        answer: "Our AI analyzes your resume against the specific job description you're interested in. It identifies missing keywords, assesses your formatting for ATS compatibility, and provides actionable suggestions to increase your matching score."
    },
    {
        question: "Is the subscription recurring?",
        answer: "Yes, our subscriptions are handled securely through Gumroad. You can cancel at any time through your dashboard or the link in your receipt email, and you'll retain access until the end of your billing period."
    },
    {
        question: "Are the remote jobs actually active and fresh?",
        answer: "Yes, to ensure you are only applying to legitimate, responsive companies, we automatically delete old job postings once they hit 60 days. This keeps the board fresh and prevents you from wasting time on ghost jobs."
    },
    {
        question: "Do you only feature tech jobs?",
        answer: "No! While we have a strong focus on tech roles, we curate remote opportunities in Design, Marketing, Operations, Sales, Customer Support, and more across all industries."
    },
    {
        question: "How does the H1-B Visa filtering work?",
        answer: "We scan job descriptions and company policies for explicit mentions of visa sponsorship. You can filter your search results to only show companies that have a history of sponsoring or explicitly state they offer H1-B support."
    },
    {
        question: "Can I cancel my plan easily?",
        answer: "Absolutely. No dark patterns here. You can cancel with two clicks from your 'Subscription' tab in the dashboard, or contact our support team if you need any assistance."
    }
]

export function FAQSection() {
    const [openIndex, setOpenIndex] = useState<number | null>(0)

    return (
        <div className="bg-background py-16 sm:py-24">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <div className="mx-auto max-w-4xl divide-y divide-border/50">
                    <h2 className="text-2xl font-bold leading-10 tracking-tight text-foreground text-center mb-12">
                        Frequently Asked Questions
                    </h2>
                    <dl className="mt-10 space-y-4 pt-10">
                        {faqs.map((faq, index) => (
                            <div key={index} className="bg-card/50 border border-border/50 rounded-2xl overflow-hidden hover:border-primary/30 transition-colors">
                                <dt>
                                    <button
                                        onClick={() => setOpenIndex(openIndex === index ? null : index)}
                                        className="flex w-full items-start justify-between p-6 text-left text-foreground"
                                    >
                                        <span className="text-base font-semibold leading-7">{faq.question}</span>
                                        <span className="ml-6 flex h-7 items-center">
                                            {openIndex === index ? (
                                                <Minus className="h-5 w-5 text-primary" aria-hidden="true" />
                                            ) : (
                                                <Plus className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                            )}
                                        </span>
                                    </button>
                                </dt>
                                {openIndex === index && (
                                    <dd className="px-6 pb-6 pr-12">
                                        <p className="text-base leading-7 text-muted-foreground animate-in fade-in slide-in-from-top-2 duration-300">
                                            {faq.answer}
                                        </p>
                                    </dd>
                                )}
                            </div>
                        ))}
                    </dl>
                </div>
            </div>
        </div>
    )
}
