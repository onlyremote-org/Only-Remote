export interface BlogPost {
    id: string;
    title: string;
    slug: string;
    content: string;
    excerpt: string;
    featured_image: string | null;
    author: string;
    published_at: string;
    meta_title: string | null;
    meta_description: string | null;
    reading_time: number | null;
    category: string;
    tags: string[];
    is_generated: boolean;
    created_at: string;
    updated_at: string;
}
