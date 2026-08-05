import Link from 'next/link'
import Image from 'next/image'
import { AskAISection } from '@/components/landing/AskAISection'

const navigation = {
    product: [
        { name: 'Pricing', href: '/pricing' },
        { name: 'Blog', href: '/blog' },
    ],
    company: [
        { name: 'About', href: '/about' },
        { name: 'Contact', href: '/contact' },
        { name: 'Terms', href: '/terms' },
        { name: 'Privacy', href: '/privacy' },
    ],
    social: [
        {
            name: 'LinkedIn',
            href: 'https://www.linkedin.com/company/110536945',
            icon: (props: any) => (
                <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
                    <path
                        fillRule="evenodd"
                        d="M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z"
                        clipRule="evenodd"
                    />
                </svg>
            ),
        },
        {
            name: 'Instagram',
            href: 'https://www.instagram.com/0nlyremote/',
            icon: (props: any) => (
                <svg fill="currentColor" viewBox="0 0 24 24" {...props}>
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.791-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.209-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                </svg>
            ),
        },
    ],
}

export default function Footer() {
    return (
        <footer className="bg-background border-t border-white/10" aria-labelledby="footer-heading">
            <h2 id="footer-heading" className="sr-only">
                Footer
            </h2>
            <div className="border-b border-white/10">
                <AskAISection />
            </div>
            <div className="mx-auto max-w-7xl px-6 pb-8 pt-16 sm:pt-24 lg:px-8 lg:pt-32">
                <div className="flex flex-col items-center text-center gap-8">
                    <div className="space-y-8">
                        <div className="flex items-center justify-center gap-2">
                            <div className="relative h-12 w-auto md:h-16">
                                <Image
                                    src="/logo-v2.png"
                                    alt="Only Remote Logo"
                                    height={64}
                                    width={64}
                                    className="object-contain brightness-0 dark:invert"
                                    suppressHydrationWarning
                                />
                            </div>
                        </div>
                        <p className="text-sm leading-6 text-muted-foreground max-w-md mx-auto">
                            Connecting talent with the best remote opportunities worldwide.
                        </p>
                        <div className="flex justify-center space-x-6">
                            {navigation.social.map((item) => (
                                <a key={item.name} href={item.href} className="text-muted-foreground hover:text-foreground">
                                    <span className="sr-only">{item.name}</span>
                                    <item.icon className="h-6 w-6" aria-hidden="true" />
                                </a>
                            ))}
                        </div>
                    </div>
                    <div className="flex flex-row flex-wrap justify-center gap-x-8 gap-y-4">
                        {navigation.product.map((item) => (
                            <Link key={item.name} href={item.href} className="text-sm leading-6 text-muted-foreground hover:text-foreground">
                                {item.name}
                            </Link>
                        ))}
                        {navigation.company.map((item) => (
                            <Link key={item.name} href={item.href} className="text-sm leading-6 text-muted-foreground hover:text-foreground">
                                {item.name}
                            </Link>
                        ))}
                    </div>
                </div>
                <div className="mt-16 border-t border-white/10 pt-8 sm:mt-20 lg:mt-24 text-center">
                    <p className="text-xs leading-5 text-muted-foreground">
                        &copy; {new Date().getFullYear()} Only Remote, Inc. All rights reserved.
                    </p>
                    <p className="mt-4 text-xs leading-5 text-muted-foreground/60 max-w-2xl mx-auto">
                        Disclaimer: Job listings are aggregated from publicly available sources and third‑party APIs. We do not claim ownership of any job postings, and availability or accuracy of listings is not guaranteed.
                    </p>
                </div>
            </div>
        </footer>
    )
}
