import { getCurrentUser } from '@/lib/supabase/auth'
import { redirect } from 'next/navigation'
import { JobsSidebarLayout } from '@/components/jobs-sidebar-layout'

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const user = await getCurrentUser()

    if (!user) {
        redirect('/login')
    }

    return (
        <JobsSidebarLayout user={user}>
            {children}
        </JobsSidebarLayout>
    )
}
