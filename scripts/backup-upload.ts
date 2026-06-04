import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import path from 'path'
import fs from 'fs'
import zlib from 'zlib'

// Load environment variables
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

let SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const SUPABASE_PROJECT_ID = process.env.SUPABASE_PROJECT_ID
const BUCKET_NAME = 'database-backups'

if ((!SUPABASE_URL || SUPABASE_URL.trim() === '') && SUPABASE_PROJECT_ID && SUPABASE_PROJECT_ID.trim() !== '') {
    SUPABASE_URL = `https://${SUPABASE_PROJECT_ID.trim()}.supabase.co`
}

if (!SUPABASE_URL || !SUPABASE_KEY || SUPABASE_URL.trim() === '') {
    console.error('Error: Missing Supabase environment variables.')
    console.error('SUPABASE_URL:', SUPABASE_URL)
    console.error('SUPABASE_KEY:', SUPABASE_KEY ? 'Set' : 'Not Set')
    console.error('SUPABASE_PROJECT_ID:', SUPABASE_PROJECT_ID ? 'Set' : 'Not Set')
    process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

function getCleanContent(filePath: string): string {
    const fileBuffer = fs.readFileSync(filePath)
    const decompressed = filePath.endsWith('.gz')
        ? zlib.gunzipSync(fileBuffer).toString('utf-8')
        : fileBuffer.toString('utf-8')
        
    const lines = decompressed.split('\n')
    const outLines: string[] = []
    
    let inCopyBlock = false
    let currentTable = ''

    // Tables that change frequently but don't represent meaningful data changes
    const volatileTables = new Set([
        'auth.sessions',
        'auth.refresh_tokens',
        'auth.flow_state',
        'auth.mfa_amr_claims',
        'auth.audit_log_entries'
    ])

    for (const rawLine of lines) {
        const line = rawLine.trim()
        
        // Skip empty lines and comments
        if (line.length === 0 || line.startsWith('--')) {
            continue
        }
        
        // Strip volatile tokens
        if (line.startsWith('\\restrict') || line.startsWith('\\unrestrict')) {
            continue
        }

        // Handle COPY block start
        if (line.startsWith('COPY ')) {
            inCopyBlock = true
            const parts = line.split(' ')
            if (parts.length > 1) {
                currentTable = parts[1]
            }
        }
        
        // Filter volatile tables' copy blocks
        if (inCopyBlock && volatileTables.has(currentTable)) {
            if (line === '\\.') {
                inCopyBlock = false
                currentTable = ''
            }
            continue
        }

        // Filter self-referential storage.objects rows
        if (inCopyBlock && currentTable === 'storage.objects') {
            if (line.includes('database-backups') && line.includes('backup_')) {
                continue
            }
        }
        
        // Handle COPY block end for non-volatile tables
        if (inCopyBlock && line === '\\.') {
            inCopyBlock = false
            currentTable = ''
        }

        // Filter volatile sequences
        if (line.startsWith("SELECT pg_catalog.setval('auth.")) {
            continue
        }

        outLines.push(line)
    }
    
    return outLines.join('\n')
}

async function uploadBackup() {
    const fileName = process.env.FILENAME
    if (!fileName) {
        console.error('Error: FILENAME environment variable is not set.')
        process.exit(1)
    }

    const localFilePath = path.resolve(process.cwd(), fileName)
    if (!fs.existsSync(localFilePath)) {
        console.error(`Error: Local file ${localFilePath} does not exist.`)
        process.exit(1)
    }

    console.log(`[Backup Upload] Preparing to process ${fileName}...`)

    // 1. List files to find the latest backup
    const { data: files, error: listError } = await supabase
        .storage
        .from(BUCKET_NAME)
        .list('', {
            limit: 1,
            sortBy: { column: 'created_at', order: 'desc' }
        })

    if (listError) {
        console.error('[Backup Upload] Error listing files:', listError)
        process.exit(1)
    }

    let shouldUpload = true

    if (files && files.length > 0) {
        const latestBackup = files[0]
        console.log(`[Backup Upload] Latest backup found: ${latestBackup.name}. Downloading for comparison...`)

        // 2. Download the latest backup
        const { data: downloadData, error: downloadError } = await supabase
            .storage
            .from(BUCKET_NAME)
            .download(latestBackup.name)

        if (downloadError) {
            console.error('[Backup Upload] Error downloading latest backup:', downloadError)
            // Proceed with upload if download fails as a fallback
        } else if (downloadData) {
            // 3. Compare contents ignoring comments
            console.log(`[Backup Upload] Comparing files...`)
            
            // Write downloaded data to temp file (keep .gz if the file is gzipped)
            const isLatestGzipped = latestBackup.name.endsWith('.gz')
            const tempFilePath = path.resolve(process.cwd(), `temp_downloaded_backup${isLatestGzipped ? '.sql.gz' : '.sql'}`)
            
            const arrayBuffer = await downloadData.arrayBuffer()
            const buffer = Buffer.from(arrayBuffer)
            fs.writeFileSync(tempFilePath, buffer)
            
            const oldContent = getCleanContent(tempFilePath)
            const newContent = getCleanContent(localFilePath)
            
            // Clean up temp file
            fs.unlinkSync(tempFilePath)
            
            if (oldContent === newContent) {
                console.log(`[Backup Upload] 🟢 No changes detected in the database since ${latestBackup.name}.`)
                console.log(`[Backup Upload] Skipping upload to save storage space.`)
                shouldUpload = false
            } else {
                console.log(`[Backup Upload] 🟡 Database changes detected. Proceeding with upload.`)
                const oldLines = oldContent.split('\n')
                const newLines = newContent.split('\n')
                console.log(`[Backup Upload] Difference analysis (Old: ${oldLines.length} lines, New: ${newLines.length} lines):`)
                let diffCount = 0
                for (let i = 0; i < Math.max(oldLines.length, newLines.length); i++) {
                    if (oldLines[i] !== newLines[i]) {
                        console.log(`Line ${i + 1} differs:`)
                        console.log(`  Old: "${oldLines[i] !== undefined ? oldLines[i] : '<EOF>'}"`)
                        console.log(`  New: "${newLines[i] !== undefined ? newLines[i] : '<EOF>'}"`)
                        diffCount++
                        if (diffCount >= 10) {
                            console.log(`... and more differences.`)
                            break
                        }
                    }
                }
            }
        }
    } else {
        console.log(`[Backup Upload] No previous backups found in bucket. Proceeding with upload.`)
    }

    // 4. Upload if necessary
    if (shouldUpload) {
        console.log(`[Backup Upload] Uploading ${fileName} to Supabase...`)
        const fileBuffer = fs.readFileSync(localFilePath)
        const contentType = fileName.endsWith('.gz') ? 'application/gzip' : 'application/x-sql'
        const { data: uploadData, error: uploadError } = await supabase
            .storage
            .from(BUCKET_NAME)
            .upload(fileName, fileBuffer, {
                contentType: contentType,
                duplex: 'half'
            })
            
        if (uploadError) {
            console.error('[Backup Upload] Error uploading file:', uploadError)
            process.exit(1)
        }
        
        console.log(`[Backup Upload] Successfully uploaded ${fileName}.`)
    }
}

uploadBackup().catch(err => {
    console.error('[Backup Upload] Fatal error:', err)
    process.exit(1)
})
