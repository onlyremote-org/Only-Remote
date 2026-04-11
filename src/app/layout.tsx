import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CookieBanner from "@/components/cookie-banner";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL("https://onlyremote.org"),
  title: {
    default: "Only Remote - The Premier Remote Job Board for Tech & H1B Roles",
    template: "%s | Only Remote"
  },
  description: "Discover the best work-from-anywhere opportunities. Specializing in tech, design, marketing, and remote-first roles with H1B sponsorship support.",
  keywords: ["remote jobs", "work from home", "tech jobs", "H1B sponsorship", "software engineer", "design jobs", "remote career"],
  authors: [{ name: "Only Remote Team" }],
  creator: "Only Remote",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://onlyremote.org",
    siteName: "Only Remote",
    title: "Only Remote - The Best Remote Jobs with H1B Sponsorship",
    description: "Curated work-from-anywhere opportunities in tech, design, and marketing. Find your next global role today.",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "Only Remote Job Board",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Only Remote - Remote Jobs for the Global Workforce",
    description: "Find your next remote-first career opportunity. H1B sponsorship focused roles included.",
    images: ["/twitter-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  alternates: {
    canonical: "https://onlyremote.org",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  "name": "Only Remote",
  "url": "https://onlyremote.org",
  "logo": "https://nbreuvbfwqtsxwcpgdeb.supabase.co/storage/v1/object/sign/Logo/logo.png?token=eyJraWQiOiJzdG9yYWdlLXVybC1zaWduaW5nLWtleV8xYjM5MGE3Mi01ZmE3LTQ5OWYtYjdkMy1lYmI2ZGNjMjM2YjAiLCJhbGciOiJIUzI1NiJ9.eyJ1cmwiOiJMb2dvL2xvZ28ucG5nIiwiaWF0IjoxNzc1OTQ0NzQ1LCJleHAiOjQ4OTgwMDg3NDV9.IvaJXYoGY3YHGgUslAl0y9g6_PLn3Fj4lGKSCBZIHeA",
  "description": "Only Remote curates the best work-from-anywhere opportunities in tech, design, marketing, and more. Specializing in H1B sponsorship remote roles.",
  "sameAs": [
    "https://www.instagram.com/0nlyremote/",
    "https://linkedin.com/company/110536945"
  ]
};

import { ThemeProvider } from "@/components/theme-provider";

import Script from "next/script";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
      </head>
      <body className={inter.className}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          forcedTheme="dark"
          disableTransitionOnChange
        >
          <Navbar />
          <main>{children}</main>
          <Footer />
          <CookieBanner />
          {/* Gumroad Overlay Script */}
          <Script src="https://gumroad.com/js/gumroad.js" strategy="lazyOnload" />
        </ThemeProvider>
      </body>
    </html>
  );
}
