import { 
    Briefcase, 
    FileText, 
    Wand2, 
    Globe, 
    Trash2, 
    Bot 
} from 'lucide-react'

const features = [
    {
        name: 'Daily Curated Jobs',
        description:
            'Fresh remote opportunities added every 24 hours from top tech companies, ensuring you never miss a great role.',
        icon: Briefcase,
    },
    {
        name: 'AI Resume Scanner',
        description:
            'Optimize your resume with our advanced AI to beat Applicant Tracking Systems (ATS) and get noticed.',
        icon: FileText,
    },
    {
        name: 'AI Cover Letter Generator',
        description:
            'Instantly generate tailored cover letters for each specific job application using the context of your resume.',
        icon: Wand2,
    },
    {
        name: 'H1-B Filtering',
        description:
            'Easily filter and find roles that explicitly offer H1-B visa sponsorship, saving you hours of frustration.',
        icon: Globe,
    },
    {
        name: 'Freshness Guaranteed',
        description:
            'We automatically delete old jobs after 60 days so you are only applying to active, responsive companies.',
        icon: Trash2,
    },
    {
        name: 'Auto-Apply (Coming Soon)',
        description:
            'Set your preferences and let our bots automatically apply to the best matching jobs for you while you sleep.',
        icon: Bot,
    },
]

export function BenefitsSection() {
    return (
        <div className="bg-background pt-12 pb-16 sm:pt-16 sm:pb-20">
            <div className="mx-auto max-w-7xl px-6 lg:px-8">
                <div className="mx-auto max-w-2xl lg:text-center">
                    <h2 className="text-base font-semibold leading-7 text-primary">Everything you need</h2>
                    <p className="mt-2 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                        A complete toolkit for remote job hunting
                    </p>
                    <p className="mt-6 text-lg leading-8 text-muted-foreground">
                        We provide more than just a list of jobs. Only Remote gives you the AI-powered tools you need to stand out from the competition.
                    </p>
                </div>
                <div className="mx-auto mt-16 max-w-2xl sm:mt-20 lg:mt-24 lg:max-w-4xl">
                    <dl className="grid max-w-xl grid-cols-1 gap-x-8 gap-y-10 lg:max-w-none lg:grid-cols-2 lg:gap-y-16">
                        {features.map((feature) => (
                            <div key={feature.name} className="relative pl-16">
                                <dt className="text-base font-semibold leading-7 text-foreground">
                                    <div className="absolute left-0 top-[-2px] flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 ring-1 ring-inset ring-primary/20">
                                        <feature.icon className="h-6 w-6 text-primary" aria-hidden="true" />
                                    </div>
                                    {feature.name}
                                </dt>
                                <dd className="mt-2 text-base leading-7 text-muted-foreground">
                                    {feature.description}
                                </dd>
                            </div>
                        ))}
                    </dl>
                </div>
            </div>
        </div>
    )
}
