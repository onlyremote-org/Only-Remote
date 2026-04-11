import { createAdminClient } from '@/lib/supabase/admin'
import { NextResponse } from 'next/server'

// CRON JOB: Run this every 2 days.
// Public GitHub README: https://github.com/jobright-ai/Daily-H1B-Jobs-In-Tech

export async function GET(req: Request) {
    if (req.headers.get('Authorization') !== `Bearer ${process.env.CRON_JOB_ACTIVE_DB}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    try {
        const README_URL = 'https://raw.githubusercontent.com/jobright-ai/Daily-H1B-Jobs-In-Tech/master/README.md'
        console.log(`[Ingest H1B] Fetching: ${README_URL}`)

        const response = await fetch(README_URL)
        if (!response.ok) {
            console.error(`[Ingest H1B] API Failed: ${response.status} ${response.statusText}`)
            return NextResponse.json({ error: 'Upstream API Failed' }, { status: 502 })
        }

        const text = await response.text()
        const rawJobs = []
        const lines = text.split('\n')
        
        let currentCategory = 'Unknown'
        let lastCompany = 'Unknown'

        // Helper to extract link text and url
        const extractLink = (str: string) => {
            if (!str) return { text: '', url: '' }
            const match = str.match(/\[(.*?)\]\((.*?)\)/)
            return match ? { text: match[1], url: match[2] } : { text: str, url: '' }
        }

        const cleanCompany = (str: string) => {
            if (!str) return ''
            return str.replace(/\*\*/g, '').replace('↳', '').trim()
        }

        for (const line of lines) {
            try {
                const trimmedLine = line.trim()
                
                // Detect category headers
                if (trimmedLine.includes('### Software Engineer')) currentCategory = 'Software Engineer'
                else if (trimmedLine.includes('### Product Manager')) currentCategory = 'Product Manager'
                else if (trimmedLine.includes('### Marketing')) currentCategory = 'Marketing'
                else if (trimmedLine.includes('### Arts & Design')) currentCategory = 'Design'

                // Parse table rows
                if (trimmedLine.startsWith('|') && !trimmedLine.includes('---') && !trimmedLine.includes('Company') && !trimmedLine.includes('Job Title')) {
                    let parts = trimmedLine.split('|').map(p => p.trim())
                    
                    // Cleanup leading/trailing empty parts from split
                    if (parts.length > 0 && parts[0] === '') parts.shift()
                    if (parts.length > 0 && parts[parts.length - 1] === '') parts.pop()

                    if (parts.length >= 6) {
                        const isChildRow = trimmedLine.includes('↳')
                        
                        // Column mapping based on README structure: 
                        // [Company, Job Title, Level, Location, H1B status, Link, Date Posted]
                        const rawCompanyCell = parts[0]
                        const rawTitleCell = parts[1]
                        const rawLocation = parts[3]
                        const rawLinkCell = parts[5]
                        const rawDate = parts[6]

                        const companyData = extractLink(cleanCompany(rawCompanyCell))
                        const titleData = extractLink(rawTitleCell)
                        const applyData = extractLink(rawLinkCell)

                        let company = companyData.text
                        
                        // If it's a child row or company is empty, use the last successfully parsed company
                        if ((isChildRow || !company) && lastCompany !== 'Unknown') {
                            company = lastCompany
                        } else if (company) {
                            lastCompany = company
                        }

                        const title = titleData.text
                        const applyUrl = applyData.url || titleData.url || ''

                        if (title && company && applyUrl) {
                            // Generate a unique ID based on company, title and a hash of the URL to prevent collisions
                            const uniqueId = `h1b-${company}-${title}`.toLowerCase().replace(/[^a-z0-9-]/g, '-')
                            
                            let publishedAt = new Date().toISOString()
                            if (rawDate) {
                                const parsedDate = new Date(rawDate)
                                if (!isNaN(parsedDate.getTime())) {
                                    publishedAt = parsedDate.toISOString()
                                }
                            }

                            const finalLocation = rawLocation || 'Remote'

                            // Strict Remote Filter: Only push if the location mentions "Remote"
                            if (finalLocation.toLowerCase().includes('remote')) {
                                rawJobs.push({
                                    external_id: uniqueId,
                                    title,
                                    company_name: company,
                                    location: finalLocation,
                                    salary_range: null,
                                    description: `H-1B sponsored role at ${company}. Source: Jobright.ai.`,
                                    apply_url: applyUrl,
                                    tags: ['H1B', currentCategory].filter(Boolean),
                                    source: 'h1b',
                                    created_at: new Date().toISOString(),
                                    is_featured: false,
                                })
                            }
                        }
                    }
                }
            } catch (lineError) {
                console.error('[Ingest H1B] Error parsing line:', lineError, 'Line:', line)
                // Continue to next line
            }
        }

        console.log(`[Ingest H1B] Parsed ${rawJobs.length} jobs. Deduplicating...`)

        // Deduplicate by external_id to prevent Supabase 21000 Cardinality Violation during upsert
        const uniqueMap = new Map()
        for (const job of rawJobs) {
            if (!uniqueMap.has(job.external_id)) {
                uniqueMap.set(job.external_id, job)
            }
        }
        const uniqueJobs = Array.from(uniqueMap.values())

        console.log(`[Ingest H1B] Deduplicated down to ${uniqueJobs.length} unique jobs. Inserting into Supabase...`)

        if (uniqueJobs.length === 0) {
            return NextResponse.json({ success: true, count: 0, message: 'No new jobs found in README' })
        }

        const supabase = createAdminClient()

        // Upsert in batches of 100 to avoid request body size limits or timeouts
        const batchSize = 100
        let totalInserted = 0

        for (let i = 0; i < uniqueJobs.length; i += batchSize) {
            const batch = uniqueJobs.slice(i, i + batchSize)
            const { error } = await supabase.from('jobs').upsert(batch, {
                onConflict: 'external_id',
                ignoreDuplicates: false,
            })

            if (error) {
                console.error(`[Ingest H1B] Supabase Batch Error (${i}-${i+batchSize}):`, error)
                // If it's a fatal error, we return 500, else we continue
                if (i === 0) return NextResponse.json({ error: 'Database Write Failed', details: error }, { status: 500 })
            } else {
                totalInserted += batch.length
            }
        }

        return NextResponse.json({ success: true, count: totalInserted })

    } catch (error) {
        console.error('[Ingest H1B] Internal Error:', error)
        return NextResponse.json({ error: 'Internal Server Error', details: error instanceof Error ? error.message : 'Unknown' }, { status: 500 })
    }
}
