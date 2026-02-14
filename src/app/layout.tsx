import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import CookieBanner from "@/components/cookie-banner";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Only Remote - The Best Remote Jobs",
  description: "Find the best remote jobs in tech, marketing, design, and more.",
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
