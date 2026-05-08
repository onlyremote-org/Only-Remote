'use client'

import Link from 'next/link'

const AI_PROMPT = "I'm considering using OnlyRemote (onlyremote.org) and want to understand exactly what I'll get. Can you walk me through the experience step by step? Explain who it's for, what I receive, how it could help me get an advantage over other job seekers and what kind of guidance and support I get."
const encodedPrompt = encodeURIComponent(AI_PROMPT)

const aiPlatforms = [
    {
        name: 'ChatGPT',
        url: `https://chatgpt.com/?q=${encodedPrompt}`,
        icon: '/chatgpt.svg',
        darkIcon: '/chatgpt.svg',
        invertDark: true
    },
    {
        name: 'Claude',
        url: `https://claude.ai/new?q=${encodedPrompt}`,
        icon: 'https://cdn.simpleicons.org/claude/black',
        darkIcon: 'https://cdn.simpleicons.org/claude/white'
    },
    {
        name: 'Gemini',
        // Gemini uses 'prompt=' instead of 'q='
        url: `https://gemini.google.com/app?prompt=${encodedPrompt}`,
        icon: 'https://cdn.simpleicons.org/googlegemini/black',
        darkIcon: 'https://cdn.simpleicons.org/googlegemini/white'
    },
    {
        name: 'Perplexity',
        url: `https://www.perplexity.ai/search?q=${encodedPrompt}`,
        icon: 'https://cdn.simpleicons.org/perplexity/black',
        darkIcon: 'https://cdn.simpleicons.org/perplexity/white'
    }
]

import { useState } from 'react'

export function AskAISection() {
    const [copied, setCopied] = useState(false)

    const handleAIClick = () => {
        navigator.clipboard.writeText(AI_PROMPT)
        setCopied(true)
        setTimeout(() => setCopied(false), 3000)
    }

    return (
        <div className="w-full bg-background pt-8 pb-16">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <div className="flex justify-start mb-4">
                    <Link href="/blog" className="text-primary font-medium flex items-center gap-1 hover:underline">
                        See all <span className="text-xs">❯</span>
                    </Link>
                </div>
                
                <div className="border-t border-border/40 mb-12"></div>

                <div className="flex flex-col items-center">
                    <div className="flex flex-col items-center gap-2 mb-8">
                        <h3 className="text-xl italic font-medium text-foreground">
                            Ask AI about OnlyRemote
                        </h3>
                        {copied && (
                            <span className="text-xs text-primary animate-pulse font-medium">
                                Prompt copied to clipboard! Paste it in the chat.
                            </span>
                        )}
                    </div>

                    <div className="flex flex-wrap justify-center items-center gap-8 md:gap-12">
                        {aiPlatforms.map((platform) => (
                            <Link
                                key={platform.name}
                                href={platform.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="group transition-transform hover:scale-110"
                                title={`Ask ${platform.name}`}
                                onClick={handleAIClick}
                            >
                                <div className="relative h-7 w-7 opacity-70 group-hover:opacity-100 transition-opacity flex items-center justify-center text-foreground">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={platform.icon}
                                        alt={platform.name}
                                        className="dark:hidden h-full w-full object-contain"
                                    />
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                        src={platform.darkIcon}
                                        alt={platform.name}
                                        className={`hidden dark:block h-full w-full object-contain ${
                                            (platform as any).invertDark ? 'brightness-0 invert' : ''
                                        }`}
                                    />
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    )
}

