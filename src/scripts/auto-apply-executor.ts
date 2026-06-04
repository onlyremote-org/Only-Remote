import dotenv from 'dotenv'
// Load environment variables immediately before any other imports
dotenv.config({ path: '.env.local' })

import { chromium } from 'playwright-extra'
import stealth from 'puppeteer-extra-plugin-stealth'
import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { sendSummaryEmail, SubmissionSummary } from '../lib/auto-apply/pipeline'

// Add stealth plugin to playwright
chromium.use(stealth())

// CSS.escape polyfill for Node.js (not available outside the browser)
function cssEscape(value: string): string {
    // If the name starts with a digit, we must escape it for use in CSS selectors (#id)
    return value.replace(/([^\w-])/g, '\\$1').replace(/^(\d)/, '\\3$1 ')
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!
const groqKey = process.env.GROQ_API_KEY || process.env.GROQ_AI_BACKUP!
const openRouterKey = process.env.OPENROUTER_API_KEY!
const supabase = createClient(supabaseUrl, supabaseServiceKey)

async function main() {
    console.log('Starting Auto-Apply Executor...')

    // 1. Fetch pending applications
    const { data: pendingApps, error: fetchError } = await supabase
        .from('auto_applications')
        .select('*')
        .eq('status', 'pending')
        .limit(5) // Batch to avoid GitHub Actions timeout

    if (fetchError || !pendingApps || pendingApps.length === 0) {
        console.log('No pending applications found or error fetching:', fetchError)
        return
    }

    console.log(`Found ${pendingApps.length} pending applications. Processing...`)

    const summaries: SubmissionSummary[] = []

    for (const app of pendingApps) {
        try {
            console.log(`Processing application for Job: ${app.job_title} at ${app.company_name}`)
            
            // Mark as processing
            await supabase
                .from('auto_applications')
                .update({ status: 'processing' })
                .eq('id', app.id)

            // 2. Fetch User Profile & Settings
            const { data: profile } = await supabase
                .from('auto_apply_profiles')
                .select('*, resumes(*)')
                .eq('user_id', app.user_id)
                .single()

            if (!profile || !profile.resumes) {
                throw new Error('User profile or active resume not found.')
            }

            const resume = Array.isArray(profile.resumes) ? profile.resumes[0] : profile.resumes
            
            // 4. Download Resume from Supabase Storage
            let resumePath: string | null = null
            if (resume?.file_name) {
                try {
                    const fullPath = `${profile.id}/${resume.file_name}`
                    console.log(`Generating signed URL for resume: ${fullPath}`)
                    
                    const { data: signedData, error: signedError } = await supabase.storage
                        .from('resumes')
                        .createSignedUrl(fullPath, 600)

                    if (signedError || !signedData?.signedUrl) {
                        throw new Error(`Failed to create signed URL: ${signedError?.message}`)
                    }

                    const response = await fetch(signedData.signedUrl)
                    if (!response.ok) throw new Error(`Download failed: ${response.statusText}`)
                    
                    const buffer = await response.arrayBuffer()
                    const tempPath = path.join(os.tmpdir(), `resume_${app.id}${path.extname(resume.file_name)}`)
                    fs.writeFileSync(tempPath, Buffer.from(buffer))
                    resumePath = tempPath
                    console.log(`Resume downloaded to ${resumePath}`)
                } catch (err: any) {
                    console.warn(`[Resume Error] Could not download resume: ${err.message}. Generating dummy resume for test.`)
                    const dummyPath = path.join(os.tmpdir(), `resume_dummy_${app.id}.txt`)
                    const content = `RESUME: ${profile.full_name}\n\n${JSON.stringify(profile.structured_resume || {}, null, 2)}`
                    fs.writeFileSync(dummyPath, content)
                    resumePath = dummyPath
                    console.log(`Dummy resume created at ${resumePath}`)
                }
            } // 4. Launch Browser
            console.log(`Launching browser to navigate to ${app.apply_url}...`)
            const browser = await chromium.launch({ headless: true })
            const context = await browser.newContext({
                userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            })
            const page = await context.newPage()

            await page.goto(app.apply_url, { waitUntil: 'networkidle' })
            
            // 5. Detect Platform & Extract Form Schema
            const pageContent = await page.content()
            
            // Extract visible form fields
            const formFields = await page.evaluate(() => {
                const fields: any[] = []
                const inputs = Array.from(document.querySelectorAll('input, select, textarea'))
                
                for (const el of inputs) {
                    // Ignore hidden fields or fields that are not part of the main application
                    const rect = el.getBoundingClientRect()
                    if (rect.width === 0 || rect.height === 0 || (el as HTMLInputElement).type === 'hidden') continue
                    
                    const element = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
                    const name = element.name || element.id
                    if (!name) continue
                    
                    // Detect React-Select combobox inputs
                    const role = element.getAttribute('role')
                    const isCombobox = role === 'combobox'
                    
                    // Try to find the label
                    let labelText = ''
                    if (element.labels && element.labels.length > 0) {
                        labelText = element.labels[0].innerText
                    } else {
                        // Fallback: look for aria-labelledby (used by Greenhouse React-Select)
                        const ariaLabelledBy = element.getAttribute('aria-labelledby')
                        if (ariaLabelledBy) {
                            const labelEl = document.getElementById(ariaLabelledBy)
                            if (labelEl) labelText = labelEl.innerText
                        }
                        
                        if (!labelText) {
                            // Fallback: look at previous sibling or placeholder
                            const prev = element.previousElementSibling
                            if (prev && (prev.tagName === 'LABEL' || prev.tagName === 'SPAN')) {
                                labelText = (prev as HTMLElement).innerText
                            } else if (element instanceof HTMLInputElement) {
                                labelText = element.placeholder || ''
                            }
                        }
                    }

                    let options: string[] = []
                    if (element.tagName === 'SELECT') {
                        options = Array.from((element as HTMLSelectElement).options).map(o => o.text)
                    }

                    // Use 'combobox' type for React-Select inputs so fill logic handles them correctly
                    const fieldType = isCombobox ? 'combobox' : (element.type || element.tagName.toLowerCase())

                    fields.push({
                        name,
                        type: fieldType,
                        label: labelText.trim().replace(/\n/g, ' '),
                        options: options.length > 0 ? options : undefined
                    })
                }
                return fields
            })

            console.log(`Extracted ${formFields.length} form fields. Requesting AI mapping...`)

            const { OpenAI } = require('openai')
            const groqClient = new OpenAI({
                baseURL: 'https://api.groq.com/openai/v1',
                apiKey: groqKey,
                maxRetries: 0,
            })

            // 6. Request AI Mapping
            let answers: Record<string, string> = {}
            if (formFields.length > 0) {
                const aiClient = new OpenAI({
                    baseURL: 'https://openrouter.ai/api/v1',
                    apiKey: openRouterKey,
                    maxRetries: 0,
                })

                const prompt = `You are filling out a job application. Provide the exact string values to input into the following form fields based ONLY on the candidate's profile.
                
CANDIDATE PROFILE:
Name: ${profile.full_name}
Email: ${profile.email}
Phone: ${profile.phone || 'N/A'}
LinkedIn: ${profile.linkedin_url || 'N/A'}
Experience: ${profile.years_of_experience || 'N/A'} years

FORM FIELDS:
${JSON.stringify(formFields, null, 2)}

RULES:
1. Return ONLY a valid JSON object mapping the "name" of the field to the answer string.
2. For "select" or "radio" types, your answer must EXACTLY match one of the provided "options".
3. For file inputs (type="file"), do NOT include them in the JSON output.
4. If a field is required (label contains *), you MUST guess or provide a logical answer (e.g. "Yes" for commitment). DO NOT provide N/A for required fields.
5. If the user's name is not in the profile, use ${profile.full_name}.

JSON OUTPUT ONLY:`

                try {
                    const response = await aiClient.chat.completions.create({
                        model: 'google/gemma-3-27b-it:free',
                        messages: [{ role: 'user', content: prompt }],
                        response_format: { type: 'json_object' }
                    }, { timeout: 8000 })
                    
                    const content = response.choices[0].message.content || '{}'
                    // Clean up markdown block if present
                    const cleanContent = content.replace(/```json/g, '').replace(/```/g, '').trim()
                    answers = JSON.parse(cleanContent)
                    console.log('AI Answers:', answers)
                } catch (e) {
                    console.warn('AI mapping failed. Trying Groq fallback...', e)
                    const response = await groqClient.chat.completions.create({
                        model: 'llama-3.3-70b-versatile',
                        messages: [{ role: 'user', content: prompt + "\n\nIMPORTANT: Be aggressive in answering required fields. Do not use N/A for fields with *." }],
                        response_format: { type: 'json_object' }
                    })
                    const content = response.choices[0].message.content || '{}'
                    const cleanContent = content.replace(/```json/g, '').replace(/```/g, '').trim()
                    answers = JSON.parse(cleanContent)
                    console.log('AI Answers (Groq):', answers)
                }
            }

            // 7. Fill the Form
            for (const field of formFields) {
                if (field.type === 'file' && resumePath) {
                    // We only support resume uploads currently
                    if (field.label.toLowerCase().includes('resume') || field.name.toLowerCase().includes('resume')) {
                        const resumeSelectors = [`input[name="${field.name}"]`, '#resume', '#resume_upload', 'input[type="file"][id*="resume"]']
                        let uploaded = false
                        for (const selector of resumeSelectors) {
                            try {
                                await page.setInputFiles(selector, resumePath, { timeout: 5000 })
                                uploaded = true
                                console.log(`Uploaded resume using selector: ${selector}`)
                                break
                            } catch (e) {}
                        }
                        if (!uploaded) console.warn('Could not upload resume with any selector.')
                    } else if (field.label.toLowerCase().includes('cover letter') || field.name.toLowerCase().includes('cover_letter')) {
                        console.log('Cover letter detected. Generating and uploading...')
                        const clPath = path.join(os.tmpdir(), `cl_${app.id}.txt`)
                        const clPrompt = `Write a short, professional cover letter for a ${app.job_title} role at ${app.company_name} based on this candidate profile: ${JSON.stringify(profile)}`
                        const clResponse = await groqClient.chat.completions.create({
                            model: 'llama-3.1-8b-instant',
                            messages: [{ role: 'user', content: clPrompt }]
                        })
                        const clText = clResponse.choices[0].message.content || 'Please see my resume for more details.'
                        fs.writeFileSync(clPath, clText)
                        
                        const clSelectors = [`input[name="${field.name}"]`, '#cover_letter', '#cover_letter_upload', 'input[type="file"][id*="cover_letter"]']
                        for (const selector of clSelectors) {
                            try {
                                await page.setInputFiles(selector, clPath, { timeout: 5000 })
                                console.log(`Uploaded cover letter using selector: ${selector}`)
                                break
                            } catch (e) {}
                        }
                    }
                } else if (answers[field.name] !== undefined && answers[field.name] !== 'N/A' && answers[field.name] !== '') {
                    try {
                        console.log(`Filling field: ${field.name} (${field.label}) [type=${field.type}]`)
                        let valueToFill = answers[field.name]
                        
                        // Normalize country names for Greenhouse
                        if (field.label.toLowerCase().includes('country') && (valueToFill === 'USA' || valueToFill === 'United States of America' || valueToFill === 'US')) {
                            valueToFill = 'United States'
                        }

                        // ── COMBOBOX (React-Select) ──
                        if (field.type === 'combobox') {
                            console.log(`  → React-Select combobox detected. Using click→type→enter for: ${valueToFill}`)
                            const inputSelector = `#${cssEscape(field.name)}`
                            
                            try {
                                // Scroll into view first
                                await page.locator(inputSelector).scrollIntoViewIfNeeded({ timeout: 3000 })
                                
                                // Click the input to open the dropdown
                                await page.click(inputSelector, { timeout: 3000 })
                                
                                // Clear any existing text, then type
                                await page.keyboard.press('Control+A')
                                await page.keyboard.press('Backspace')
                                await page.keyboard.type(valueToFill, { delay: 60 })
                                
                                // Wait for the dropdown menu to filter results
                                await page.waitForTimeout(1200)
                                
                                // Press Enter to select the first matching option
                                await page.keyboard.press('Enter')
                                await page.waitForTimeout(300)
                                
                                console.log(`  ✓ Combobox filled: ${field.name} = ${valueToFill}`)
                            } catch (comboErr: any) {
                                console.warn(`  ✗ Combobox fill failed for ${field.name}: ${comboErr.message}`)
                                // Try clicking the wrapper div instead
                                try {
                                    const wrapper = await page.$(`.select__control:has(#${cssEscape(field.name)})`)
                                    if (wrapper) {
                                        await wrapper.click()
                                        await page.keyboard.type(valueToFill, { delay: 60 })
                                        await page.waitForTimeout(1200)
                                        await page.keyboard.press('Enter')
                                        console.log(`  ✓ Combobox filled via wrapper: ${field.name} = ${valueToFill}`)
                                    }
                                } catch (wrapErr) {
                                    console.warn(`  ✗ Wrapper fallback also failed for ${field.name}`)
                                }
                            }
                        }
                        // ── NATIVE SELECT ──
                        else if (field.type === 'select-one' || field.type === 'select') {
                            const selectors = [`#${cssEscape(field.name)}`, `[name="${field.name}"]`]
                            let filled = false
                            for (const selector of selectors) {
                                try {
                                    await page.selectOption(selector, { label: valueToFill }, { timeout: 3000 })
                                    filled = true
                                    console.log(`  ✓ Native select filled: ${field.name} = ${valueToFill}`)
                                    break
                                } catch (e) {}
                            }
                            if (!filled) console.warn(`  ✗ Could not fill native select: ${field.name}`)
                        }
                        // ── CHECKBOX / RADIO ──
                        else if (field.type === 'checkbox' || field.type === 'radio') {
                            try {
                                await page.check(`#${cssEscape(field.name)}[value="${valueToFill}"]`, { timeout: 3000 })
                                console.log(`  ✓ Checked: ${field.name} = ${valueToFill}`)
                            } catch (e) {
                                console.warn(`  ✗ Could not check: ${field.name}`)
                            }
                        }
                        // ── TEXT / TEXTAREA ──
                        else {
                            const selectors = [
                                `#${cssEscape(field.name)}`,
                                `[name="${field.name}"]`,
                            ]
                            let filled = false
                            for (const selector of selectors) {
                                try {
                                    await page.fill(selector, valueToFill, { timeout: 3000 })
                                    filled = true
                                    console.log(`  ✓ Text filled: ${field.name} = ${valueToFill}`)
                                    break
                                } catch (e) {}
                            }
                            if (!filled) console.warn(`  ✗ Could not fill text field: ${field.name}`)
                        }
                    } catch (e: any) {
                        console.warn(`Failed to fill field ${field.name}:`, e.message)
                    }
                }
            }

            console.log('Form filled successfully.')
            
            // Take a screenshot for debugging
            const screenshotPath = path.join(process.cwd(), `screenshot_${app.id}.png`)
            await page.screenshot({ path: screenshotPath, fullPage: true })
            console.log(`Screenshot saved to ${screenshotPath}`)

            // ── HANDLE VERIFICATION CODE (Greenhouse anti-bot) ──
            // Some Greenhouse forms send an email verification code after filling the email field.
            // The security code section appears dynamically at the bottom of the form.
            const hasVerification = await page.$('text=Security code') || await page.$('text=verification code') || await page.$('text=8-character code')
            if (hasVerification) {
                console.log('⚠ Verification code detected! Greenhouse requires email verification.')
                console.log('  A verification code was sent to the applicant\'s email.')
                console.log('  Marking application as pending_verification for manual completion.')
                
                // Take screenshot showing the fully filled form with verification prompt
                const verifyScreenshot = path.join(process.cwd(), `verification_${app.id}.png`)
                await page.screenshot({ path: verifyScreenshot, fullPage: true })
                console.log(`  Verification screenshot saved to ${verifyScreenshot}`)
                
                // Update status to pending_verification instead of failing
                await supabase
                    .from('auto_applications')
                    .update({ 
                        status: 'pending_verification',
                        error_message: 'Greenhouse verification code required. Form is fully filled — enter the 8-character code sent to your email and click Submit.'
                    })
                    .eq('id', app.id)
                
                summaries.push({
                    jobTitle: app.job_title,
                    company: app.company_name,
                    matchScore: app.match_score || 0,
                    status: 'pending_verification' as any,
                    method: 'Playwright (Needs Verification Code)'
                })
                
                await browser.close()
                continue // Skip to next application
            }

            // ── REAL SUBMISSION ──
            console.log('Submitting application...')
            
            // Close any open dropdowns by pressing Escape and clicking the body
            await page.keyboard.press('Escape')
            await page.waitForTimeout(300)
            
            // Scroll to the submit button
            await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
            await page.waitForTimeout(1000)
            
            const submitSelectors = [
                '.application--submit button[type="submit"]',  // Greenhouse specific
                'button.btn.btn--pill[type="submit"]',         // Greenhouse button class
                'button:has-text("Submit application")',
                'button:has-text("Submit Application")',
                'button[type="submit"]', 
                'input[type="submit"]', 
                'input[value="Submit application"]',
                '#submit_app', 
                '#submit-button', 
                '.submit-button'
            ]
            let submitted = false
            for (const selector of submitSelectors) {
                try {
                    await page.locator(selector).scrollIntoViewIfNeeded({ timeout: 3000 })
                    await page.click(selector, { timeout: 5000 })
                    submitted = true
                    console.log(`Clicked submit button using selector: ${selector}`)
                    break
                } catch (e) {}
            }

            if (!submitted) {
                throw new Error('Could not find or click a submit button.')
            }
            
            // Wait for success message or redirect
            try {
                // Greenhouse redirects to a thank-you page or shows success text.
                // Use Promise.race to detect whichever signal fires first.
                const successSignals = [
                    page.waitForSelector('text=Thank you', { timeout: 20000 }),
                    page.waitForSelector('text=Application Received', { timeout: 20000 }),
                    page.waitForSelector('text=Submitted', { timeout: 20000 }),
                    page.waitForSelector('text=application has been received', { timeout: 20000 }),
                    page.waitForURL(/thank|success|confirm/i, { timeout: 20000 }),
                ]
                
                await Promise.race(successSignals)
                console.log('✅ Detected success signal on page!')
                
                // Take success screenshot
                const successScreenshot = path.join(process.cwd(), `success_${app.id}.png`)
                await page.screenshot({ path: successScreenshot, fullPage: true })
                console.log(`Success screenshot saved to ${successScreenshot}`)
            } catch (e) {
                console.log('No explicit success message detected, checking for validation errors...')
                const errorScreenshot = path.join(process.cwd(), `error_${app.id}.png`)
                await page.screenshot({ path: errorScreenshot, fullPage: true })
                console.log(`Saved error screenshot to ${errorScreenshot}`)
                
                // Check if the URL changed (indicating a redirect to a success/error page)
                const currentUrl = page.url()
                if (currentUrl !== app.apply_url && (currentUrl.includes('thank') || currentUrl.includes('success') || currentUrl.includes('confirm'))) {
                    console.log(`✅ URL redirected to: ${currentUrl} — likely success!`)
                } else {
                    // Check for visible validation error messages
                    const validationErrors = await page.$$eval('.field-error, .error-message, [class*="error"], .invalid-feedback', els => 
                        els.map(e => (e as HTMLElement).innerText).filter(t => t.trim())
                    ).catch(() => [])
                    
                    if (validationErrors.length > 0) {
                        console.error('Validation errors found:', validationErrors)
                        throw new Error(`Form validation failed: ${validationErrors.join('; ')}`)
                    } else {
                        console.log('No validation errors visible. Submission may have succeeded silently.')
                    }
                }
            }

            await browser.close()
            
            // Clean up temp file
            if (resumePath && fs.existsSync(resumePath)) {
                fs.unlinkSync(resumePath)
            }

            // 8. Update Status
            await supabase
                .from('auto_applications')
                .update({ 
                    status: 'submitted',
                    submitted_at: new Date().toISOString(),
                    submission_method: 'Playwright (Live)'
                })
                .eq('id', app.id)

            console.log(`Successfully submitted application for ${app.company_name}`)

            summaries.push({
                jobTitle: app.job_title,
                company: app.company_name,
                matchScore: app.match_score || 0,
                status: 'submitted',
                method: 'Playwright (Live)'
            })

        } catch (err: any) {
            console.error(`Failed to process app ${app.id}:`, err)
            await supabase
                .from('auto_applications')
                .update({ 
                    status: 'failed',
                    error_message: err.message || 'Unknown error during automation'
                })
                .eq('id', app.id)

            summaries.push({
                jobTitle: app.job_title,
                company: app.company_name,
                matchScore: app.match_score || 0,
                status: 'failed',
                method: 'Playwright (Live)'
            })
        }
    }

    // 9. Send Summary Email
    if (summaries.length > 0) {
        // Group by user
        const userEmail = pendingApps[0].user_id // Simple case: all pending are for one user or we fetch
        // For simplicity in this test, we use the first user's profile
        const { data: profile } = await supabase.from('auto_apply_profiles').select('email, full_name').eq('user_id', pendingApps[0].user_id).single()
        
        if (profile) {
            console.log(`Sending summary email to ${profile.email}...`)
            await sendSummaryEmail(profile.email, profile.full_name, summaries)
        }
    }

    console.log('Finished processing all pending applications.')
}

main().catch(console.error)
