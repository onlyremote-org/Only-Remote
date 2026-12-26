import { cache } from 'react'
import { createPublicClient } from '@/lib/supabase/public'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Calendar, Clock, User, ChevronLeft, Share2 } from 'lucide-react'
import { Metadata } from 'next'
import BlogImage from '@/components/blog/BlogImage'

export const revalidate = 3600

interface PostPageProps {
    params: {
        slug: string
    }
}

const getPost = cache(async (slug: string) => {
    const supabase = createPublicClient()
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .eq('slug', slug)
        .single()
    
    if (error || !data) return null
    return data
})

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
    const { slug } = await params
    const post = await getPost(slug)
    if (!post) return {}

    return {
        title: post.meta_title || post.title,
        description: post.meta_description || post.excerpt,
        openGraph: {
            title: post.title,
            description: post.excerpt,
            type: 'article',
            publishedTime: post.published_at,
            authors: [post.author],
            images: post.featured_image ? [{ url: post.featured_image }] : [],
        },
    }
}

export default async function BlogPostPage({ params }: PostPageProps) {
    const { slug } = await params
    const post = await getPost(slug)

    if (!post) {
        notFound()
    }

    return (
        <div className="min-h-screen bg-background pt-24 pb-16">
            <div className="mx-auto max-w-4xl px-6 lg:px-8">
                <Link 
                    href="/blog" 
                    className="flex items-center gap-2 text-muted-foreground hover:text-primary transition-colors text-sm mb-8 group"
                >
                    <ChevronLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
                    Back to Insights
                </Link>

                <article>
                    <header className="mb-12">
                        <div className="flex items-center gap-4 text-sm text-primary font-semibold mb-4 uppercase tracking-wider">
                            {post.category}
                        </div>
                        <h1 className="text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl mb-6">
                            {post.title}
                        </h1>
                        
                        <div className="flex flex-wrap items-center gap-6 text-sm text-muted-foreground border-y border-border/50 py-6">
                            <Link href="https://www.onlyremote.org" className="flex items-center gap-2 group/author">
                                <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center group-hover/author:bg-primary/20 transition-colors">
                                    <User className="h-4 w-4 text-primary" />
                                </div>
                                <span className="font-medium text-foreground group-hover/author:text-primary transition-colors">{post.author}</span>
                            </Link>
                            <div className="flex items-center gap-2">
                                <Calendar className="h-4 w-4" />
                                {new Date(post.published_at).toLocaleDateString(undefined, { dateStyle: 'long' })}
                            </div>
                            <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4" />
                                {post.reading_time || 5} min read
                            </div>
                        </div>
                    </header>

                    {post.featured_image && (
                        <div className="relative aspect-[21/9] w-full overflow-hidden rounded-3xl mb-12 shadow-2xl">
                            <BlogImage 
                                src={post.featured_image} 
                                alt={post.title} 
                                fill
                                priority
                                className="object-cover"
                                sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                            />
                        </div>
                    )}

                    <div className="prose prose-invert prose-primary max-w-none prose-h2:text-3xl prose-h2:font-bold prose-h2:mt-12 prose-h2:mb-6 prose-p:text-lg prose-p:leading-relaxed prose-p:text-muted-foreground prose-strong:text-foreground prose-a:text-primary hover:prose-a:underline">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {post.content}
                        </ReactMarkdown>
                    </div>

                    <footer className="mt-16 pt-8 border-t border-border/50">
                        <div className="flex flex-wrap gap-2">
                            {post.tags.map((tag: string) => (
                                <span key={tag} className="px-3 py-1 bg-muted rounded-full text-xs text-muted-foreground">
                                    #{tag}
                                </span>
                            ))}
                        </div>
                    </footer>
                </article>
            </div>
        </div>
    )
}
