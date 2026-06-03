import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import path from 'path'

// Load environment variables
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

let SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const SUPABASE_PROJECT_ID = process.env.SUPABASE_PROJECT_ID
const BUCKET_NAME = 'database-backups'
const MAX_BACKUPS = 5
const MIN_BACKUPS_SAFEGUARD = 2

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

async function cleanupBackups() {
    console.log(`[Cleanup] Starting backup cleanup. Max backups to keep: ${MAX_BACKUPS}.`)

    // 1. List all files in the bucket
    const { data: files, error: listError } = await supabase
        .storage
        .from(BUCKET_NAME)
        .list('', {
            limit: 100,
            sortBy: { column: 'created_at', order: 'desc' }
        })

    if (listError) {
        console.error('[Cleanup] Error listing files:', listError)
        return
    }

    if (!files || files.length === 0) {
        console.log('[Cleanup] No files found in bucket.')
        return
    }

    // 2. Identify files to delete (keep MAX_BACKUPS, ensure at least MIN_BACKUPS_SAFEGUARD are kept)
    if (files.length <= MIN_BACKUPS_SAFEGUARD) {
        console.log(`[Cleanup] Only ${files.length} backups exist. Keeping all due to minimum safeguard of ${MIN_BACKUPS_SAFEGUARD}.`)
        return
    }

    if (files.length <= MAX_BACKUPS) {
        console.log(`[Cleanup] Number of backups (${files.length}) is within the limit of ${MAX_BACKUPS}. No action needed.`)
        return
    }

    // Files are already sorted newest first by the API query.
    // The files from index 0 to MAX_BACKUPS - 1 are kept.
    const filesToDelete = files.slice(MAX_BACKUPS).map(file => file.name)

    console.log(`[Cleanup] Found ${filesToDelete.length} extra files. Deleting...`)

    // 3. Delete the files
    const { data: deleteData, error: deleteError } = await supabase
        .storage
        .from(BUCKET_NAME)
        .remove(filesToDelete)

    if (deleteError) {
        console.error('[Cleanup] Error deleting files:', deleteError)
    } else {
        console.log(`[Cleanup] Successfully deleted ${filesToDelete.length} files.`)
        filesToDelete.forEach(name => console.log(` - Deleted: ${name}`))
    }
}

cleanupBackups().catch(err => {
    console.error('[Cleanup] Fatal error:', err)
    process.exit(1)
})
