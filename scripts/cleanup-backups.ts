import { createClient } from '@supabase/supabase-js'
import * as dotenv from 'dotenv'
import path from 'path'

// Load environment variables
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') })

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!
const BUCKET_NAME = 'database-backups'
const RETENTION_DAYS = 14

if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('Error: Missing Supabase environment variables.')
    process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

async function cleanupBackups() {
    console.log(`[Cleanup] Starting backup cleanup. Retention: ${RETENTION_DAYS} days.`)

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

    // 2. Identify files older than RETENTION_DAYS
    const now = new Date()
    const expirationDate = new Date(now.getTime() - (RETENTION_DAYS * 24 * 60 * 60 * 1000))
    
    const filesToDelete = files
        .filter(file => new Date(file.created_at) < expirationDate)
        .map(file => file.name)

    if (filesToDelete.length === 0) {
        console.log('[Cleanup] No expired files to delete.')
        return
    }

    console.log(`[Cleanup] Found ${filesToDelete.length} expired files. Deleting...`)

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
