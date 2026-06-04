'use client'

import { useState } from 'react'
import Image from 'next/image'

interface BlogImageProps {
    src: string
    alt: string
    className?: string
    fill?: boolean
    priority?: boolean
    sizes?: string
}

const DEFAULT_FALLBACK = 'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&q=80&w=1200'

export default function BlogImage({ src, alt, className, fill, priority, sizes }: BlogImageProps) {
    const [imgSrc, setImgSrc] = useState(src)
    const [hasError, setHasError] = useState(false)

    const handleError = () => {
        if (!hasError) {
            setImgSrc(DEFAULT_FALLBACK)
            setHasError(true)
        }
    }

    // If using fill layout (for detail pages)
    if (fill) {
        return (
            <Image
                src={imgSrc}
                alt={alt}
                fill={fill}
                priority={priority}
                className={className}
                sizes={sizes}
                onError={handleError}
            />
        )
    }

    // Default image tag for general list views
    return (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
            src={imgSrc}
            alt={alt}
            className={className}
            onError={handleError}
        />
    )
}
