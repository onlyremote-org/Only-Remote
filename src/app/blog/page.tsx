import { createClient } from '@/lib/supabase/server'
import { BlogPost } from '@/lib/blog/types'
import Link from 'next/link'
import { Calendar, Clock, User, ArrowRight } from 'lucide-react'

export const metadata = {
    title: 'Blog | Only Remote Insights',
    description: 'Expert advice on remote work, job searching, and career growth in the global market.',
}

async function getPosts() {
    const supabase = await createClient()
    const { data, error } = await supabase
        .from('posts')
        .select('*')
        .order('published_at', { ascending: false })
    
    if (error) {
        console.error('Error fetching posts:', error)
        return []
    }
    return data as BlogPost[]
}

export default async function BlogPage() {
    const posts = await getPosts()

    return (
        <div className="min-h-screen bg-background pt-24 pb-16">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <div className="mx-auto max-w-2xl text-center mb-16">
                    <h1 className="text-4xl font-bold tracking-tight text-foreground sm:text-6xl">
                        Only Remote <span className="text-primary">Insights</span>
                    </h1>
                    <p className="mt-6 text-lg leading-8 text-muted-foreground">
                        Stay ahead in the global remote job market with our AI-curated guides, data-driven trends, and career strategy tips.
                    </p>
                </div>

                {posts.length === 0 ? (
                    <div className="text-center py-20 border border-dashed border-border rounded-3xl bg-card/30 backdrop-blur-sm">
                        <h2 className="text-2xl font-semibold text-foreground mb-2">The AI is typing...</h2>
                        <p className="text-muted-foreground">Our weekly insights are being calibrated. Check back soon for our first deep dive!</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                        {posts.map((post) => (
                            <Link 
                                key={post.id} 
                                href={`/blog/${post.slug}`}
                                className="group relative flex flex-col bg-card/50 backdrop-blur-sm border border-border/50 rounded-3xl overflow-hidden hover:border-primary/30 transition-all hover:-translate-y-1 hover:shadow-2xl shadow-primary/5"
                            >
                                <div className="aspect-[16/9] w-full overflow-hidden bg-muted">
                                    {post.featured_image ? (
                                        /* eslint-disable-next-line @next/next/no-img-element */
                                        <img 
                                            src={post.featured_image} 
                                            alt={post.title} 
                                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                                        />
                                    ) : (
                                        <div className="flex h-full w-full items-center justify-center bg-primary/5">
                                            <span className="text-primary/20 font-bold text-4xl">OR</span>
                                        </div>
                                    )}
                                </div>
                                
                                <div className="flex flex-col flex-1 p-8">
                                    <div className="flex items-center gap-4 text-xs text-muted-foreground mb-4">
                                        <span className="bg-primary/10 text-primary px-3 py-1 rounded-full font-semibold">
                                            {post.category}
                                        </span>
                                        <span className="flex items-center gap-1">
                                            <Calendar className="h-3 w-3" />
                                            {new Date(post.published_at).toLocaleDateString()}
                                        </span>
                                    </div>

                                    <h3 className="text-xl font-bold text-foreground leading-tight mb-4 group-hover:text-primary transition-colors">
                                        {post.title}
                                    </h3>

                                    <p className="text-muted-foreground text-sm line-clamp-3 mb-6 flex-1">
                                        {post.excerpt}
                                    </p>

                                    <div className="flex items-center justify-between pt-6 border-t border-border/50">
                                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                            <Clock className="h-3 w-3" />
                                            {post.reading_time || 5} min read
                                        </div>
                                        <div className="text-primary font-semibold text-sm flex items-center gap-1 group-hover:translate-x-1 transition-transform">
                                            Read More <ArrowRight className="h-4 w-4" />
                                        </div>
                                    </div>
                                </div>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}
