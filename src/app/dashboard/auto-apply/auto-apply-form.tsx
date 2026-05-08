'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'
import { saveAutoApplyProfile, toggleAutoApply, triggerTestAutoApply } from './actions'
import { PipelineUserResult } from '@/lib/auto-apply/pipeline'

interface Resume {
    id: string
    file_name: string | null
    score: number | null
    created_at: string
}

interface AutoApplyFormProps {
    autoProfile: any | null
    resumes: Resume[]
    userEmail: string
    userFullName: string
}

function SubmitButton() {
    const { pending } = useFormStatus()
    return (
        <button
            type="submit"
            disabled={pending}
            className="w-full sm:w-auto px-8 py-3 rounded-lg bg-primary text-primary-foreground font-semibold hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
            {pending ? 'Saving...' : 'Save Settings'}
        </button>
    )
}

export function AutoApplyForm({ autoProfile, resumes, userEmail, userFullName }: AutoApplyFormProps) {
    const [enabled, setEnabled] = useState(autoProfile?.enabled ?? false)
    const [error, setError] = useState('')
    const [success, setSuccess] = useState(false)
    const [dailyLimit, setDailyLimit] = useState(autoProfile?.daily_limit ?? 5)
    const [minScore, setMinScore] = useState(autoProfile?.min_match_score ?? 70)
    const [isTesting, setIsTesting] = useState(false)
    const [testResult, setTestResult] = useState<PipelineUserResult | null>(null)

    async function handleTest() {
        if (!enabled) {
            setError('Please enable Auto-Apply first before testing.')
            return
        }
        setIsTesting(true)
        setError('')
        setTestResult(null)
        
        try {
            const result = await triggerTestAutoApply()
            if (result.error) {
                setError(result.error)
            } else {
                setTestResult(result.result || null)
                setSuccess(true)
                setTimeout(() => setSuccess(false), 5000)
            }
        } catch (e) {
            setError('An unexpected error occurred during testing.')
        } finally {
            setIsTesting(false)
        }
    }

    async function handleToggle() {
        const newState = !enabled
        setEnabled(newState)
        const result = await toggleAutoApply(newState)
        if (result.error) {
            setEnabled(!newState) // Revert
            setError(result.error)
        }
    }

    async function handleSubmit(formData: FormData) {
        setError('')
        setSuccess(false)
        formData.set('enabled', String(enabled))
        formData.set('daily_limit', String(dailyLimit))
        formData.set('min_match_score', String(minScore))

        const result = await saveAutoApplyProfile(formData)
        if (result.error) {
            setError(result.error)
        } else {
            setSuccess(true)
            setTimeout(() => setSuccess(false), 3000)
        }
    }

    return (
        <form action={handleSubmit} className="space-y-8">
            {/* Master Toggle */}
            <div className="flex items-center justify-between p-6 rounded-xl border border-border bg-card">
                <div>
                    <h3 className="text-lg font-semibold text-foreground">Enable Auto-Apply</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                        When enabled, our AI will apply to matching jobs on your behalf daily.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={handleToggle}
                    className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${enabled ? 'bg-primary' : 'bg-muted'
                        }`}
                >
                    <span
                        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform ${enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                    />
                </button>
            </div>

            {/* ═══ Section 1: Contact Information ═══ */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                <h3 className="text-lg font-semibold text-foreground border-b border-border pb-3">
                    Contact Information
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Full Name *</label>
                        <input name="full_name" required defaultValue={autoProfile?.full_name || userFullName} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Email *</label>
                        <input name="email" type="email" required defaultValue={autoProfile?.email || userEmail} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Phone</label>
                        <input name="phone" type="tel" defaultValue={autoProfile?.phone || ''} placeholder="(123) 456-7890" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Address</label>
                        <input name="address_line1" defaultValue={autoProfile?.address_line1 || ''} placeholder="123 Main St" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">City</label>
                        <input name="city" defaultValue={autoProfile?.city || ''} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">State</label>
                            <input name="state" maxLength={2} defaultValue={autoProfile?.state || ''} placeholder="CA" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Zip Code</label>
                            <input name="zip_code" maxLength={5} defaultValue={autoProfile?.zip_code || ''} placeholder="90210" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                        </div>
                    </div>
                </div>
            </div>

            {/* ═══ Section 2: Professional Links ═══ */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                <h3 className="text-lg font-semibold text-foreground border-b border-border pb-3">
                    Professional Links
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="sm:col-span-2">
                        <label className="block text-sm font-medium text-foreground mb-1">LinkedIn URL</label>
                        <input name="linkedin_url" type="url" defaultValue={autoProfile?.linkedin_url || ''} placeholder="https://linkedin.com/in/yourname" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Portfolio URL</label>
                        <input name="portfolio_url" type="url" defaultValue={autoProfile?.portfolio_url || ''} placeholder="https://yoursite.com" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">GitHub URL</label>
                        <input name="github_url" type="url" defaultValue={autoProfile?.github_url || ''} placeholder="https://github.com/yourname" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                </div>
            </div>

            {/* ═══ Section 3: Job Fit Questions ═══ */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                <h3 className="text-lg font-semibold text-foreground border-b border-border pb-3">
                    Job Fit
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Work Authorization</label>
                        <select name="work_authorization" defaultValue={autoProfile?.work_authorization || ''} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                            <option value="">Select...</option>
                            <option value="us_citizen">US Citizen</option>
                            <option value="green_card">Green Card Holder</option>
                            <option value="h1b_holder">H-1B Visa Holder</option>
                            <option value="need_sponsorship">Need Sponsorship</option>
                            <option value="other">Other</option>
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Years of Experience</label>
                        <input name="years_of_experience" type="number" min={0} max={50} defaultValue={autoProfile?.years_of_experience || ''} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Minimum Salary (USD/yr)</label>
                        <input name="salary_expectation_min" type="number" step={1000} defaultValue={autoProfile?.salary_expectation_min || ''} placeholder="50000" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Maximum Salary (USD/yr)</label>
                        <input name="salary_expectation_max" type="number" step={1000} defaultValue={autoProfile?.salary_expectation_max || ''} placeholder="120000" className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Earliest Start Date</label>
                        <input name="earliest_start_date" type="date" defaultValue={autoProfile?.earliest_start_date || ''} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary" />
                    </div>
                    <div className="flex items-center gap-3 pt-6">
                        <input name="willing_to_relocate" type="checkbox" value="true" defaultChecked={autoProfile?.willing_to_relocate || false} className="h-4 w-4 rounded border-border text-primary focus:ring-primary" />
                        <label className="text-sm text-foreground">Willing to relocate</label>
                    </div>
                </div>
            </div>

            {/* ═══ Section 4: Resume & Cover Letter ═══ */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                <h3 className="text-lg font-semibold text-foreground border-b border-border pb-3">
                    Resume & Cover Letter
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Active Resume</label>
                        {resumes.length > 0 ? (
                            <select name="active_resume_id" defaultValue={autoProfile?.active_resume_id || resumes[0]?.id} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                                {resumes.map(r => (
                                    <option key={r.id} value={r.id}>
                                        {r.file_name || 'Resume'} {r.score ? `(${r.score}%)` : ''}
                                    </option>
                                ))}
                            </select>
                        ) : (
                            <p className="text-sm text-muted-foreground">
                                No resumes uploaded. <a href="/dashboard/resume" className="text-primary hover:underline">Upload one first</a>.
                            </p>
                        )}
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-1">Cover Letter Tone</label>
                        <select name="cover_letter_tone" defaultValue={autoProfile?.cover_letter_tone || 'professional'} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                            <option value="professional">Professional</option>
                            <option value="casual">Casual & Friendly</option>
                            <option value="enthusiastic">Enthusiastic & Passionate</option>
                        </select>
                    </div>
                </div>
            </div>

            {/* ═══ Section 5: EEO Self-Identification (Voluntary) ═══ */}
            <details className="rounded-xl border border-border bg-card overflow-hidden group">
                <summary className="p-6 cursor-pointer select-none hover:bg-muted/50 transition-colors">
                    <div className="flex items-center justify-between">
                        <div>
                            <h3 className="text-lg font-semibold text-foreground inline">EEO Self-Identification</h3>
                            <span className="ml-2 inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Voluntary</span>
                        </div>
                    </div>
                    <p className="text-sm text-muted-foreground mt-2">
                        This information is voluntary and will only be used to complete legally required self-identification forms on job applications. It will never influence which jobs you are matched with.
                    </p>
                </summary>
                <div className="p-6 pt-0 border-t border-border">
                    <div className="bg-blue-500/5 border border-blue-500/20 rounded-lg p-3 mb-5">
                        <p className="text-xs text-blue-500">
                            <strong>Why is this asked?</strong> US employers are required by law (EEOC) to collect demographic data from applicants. This data is stored separately from your application and cannot influence hiring decisions. Selecting &quot;Prefer not to say&quot; is always a valid choice.
                        </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Gender</label>
                            <select name="gender" defaultValue={autoProfile?.gender || 'prefer_not_to_say'} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                                <option value="prefer_not_to_say">Prefer not to say</option>
                                <option value="male">Male</option>
                                <option value="female">Female</option>
                                <option value="non_binary">Non-binary</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Race / Ethnicity</label>
                            <select name="race_ethnicity" defaultValue={autoProfile?.race_ethnicity || 'prefer_not_to_say'} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                                <option value="prefer_not_to_say">Prefer not to say</option>
                                <option value="hispanic_latino">Hispanic or Latino</option>
                                <option value="white">White</option>
                                <option value="black_african_american">Black or African American</option>
                                <option value="asian">Asian</option>
                                <option value="native_american">American Indian or Alaska Native</option>
                                <option value="pacific_islander">Native Hawaiian or Pacific Islander</option>
                                <option value="two_or_more">Two or more races</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Veteran Status</label>
                            <select name="veteran_status" defaultValue={autoProfile?.veteran_status || 'prefer_not_to_say'} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                                <option value="prefer_not_to_say">Prefer not to say</option>
                                <option value="veteran">I am a protected veteran</option>
                                <option value="not_veteran">I am not a protected veteran</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-sm font-medium text-foreground mb-1">Disability Status</label>
                            <select name="disability_status" defaultValue={autoProfile?.disability_status || 'prefer_not_to_say'} className="w-full px-3 py-2 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary">
                                <option value="prefer_not_to_say">Prefer not to say</option>
                                <option value="yes">Yes, I have a disability</option>
                                <option value="no">No, I do not have a disability</option>
                            </select>
                        </div>
                    </div>
                </div>
            </details>

            {/* ═══ Section 6: Pipeline Settings ═══ */}
            <div className="rounded-xl border border-border bg-card p-6 space-y-5">
                <h3 className="text-lg font-semibold text-foreground border-b border-border pb-3">
                    Pipeline Settings
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                            Daily Application Limit: <span className="text-primary font-bold">{dailyLimit}</span>
                        </label>
                        <input
                            type="range"
                            min={1}
                            max={10}
                            value={dailyLimit}
                            onChange={(e) => setDailyLimit(parseInt(e.target.value))}
                            className="w-full accent-primary"
                        />
                        <div className="flex justify-between text-xs text-muted-foreground mt-1">
                            <span>1</span>
                            <span>10</span>
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-foreground mb-2">
                            Minimum Match Score: <span className="text-primary font-bold">{minScore}%</span>
                        </label>
                        <input
                            type="range"
                            min={50}
                            max={95}
                            step={5}
                            value={minScore}
                            onChange={(e) => setMinScore(parseInt(e.target.value))}
                            className="w-full accent-primary"
                        />
                        <div className="flex justify-between text-xs text-muted-foreground mt-1">
                            <span>50%</span>
                            <span>95%</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Feedback */}
            {error && (
                <div className="p-4 rounded-lg bg-red-500/10 border border-red-500/20 text-red-500 text-sm">
                    {error}
                </div>
            )}
            {success && (
                <div className="p-4 rounded-lg bg-green-500/10 border border-green-500/20 text-green-500 text-sm">
                    Settings saved successfully!
                </div>
            )}

            {/* Test Results */}
            {testResult && (
                <div className="p-6 rounded-xl border border-primary/20 bg-primary/5 space-y-3">
                    <div className="flex items-center gap-2 text-primary">
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                        </svg>
                        <h4 className="font-bold">Test Run Complete</h4>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
                        <div className="p-3 bg-background rounded-lg border border-border">
                            <div className="text-muted-foreground">Scored</div>
                            <div className="text-xl font-bold">{testResult.jobsScored}</div>
                        </div>
                        <div className="p-3 bg-background rounded-lg border border-border">
                            <div className="text-muted-foreground">Applied</div>
                            <div className="text-xl font-bold text-green-500">{testResult.jobsSubmitted}</div>
                        </div>
                        <div className="p-3 bg-background rounded-lg border border-border">
                            <div className="text-muted-foreground">Failed</div>
                            <div className="text-xl font-bold text-red-500">{testResult.jobsFailed}</div>
                        </div>
                        <div className="p-3 bg-background rounded-lg border border-border">
                            <div className="text-muted-foreground">Skipped</div>
                            <div className="text-xl font-bold">{testResult.jobsSkipped}</div>
                        </div>
                    </div>
                    <p className="text-xs text-muted-foreground">
                        Note: This was a real test run. Check your <a href="/dashboard/auto-apply/history" className="text-primary hover:underline">history</a> for details.
                    </p>
                </div>
            )}

            {/* Submit & Test */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <button
                    type="button"
                    onClick={handleTest}
                    disabled={isTesting || !enabled}
                    className="w-full sm:w-auto px-6 py-2 rounded-lg border border-primary text-primary font-medium hover:bg-primary/5 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                >
                    {isTesting ? (
                        <>
                            <svg className="animate-spin h-4 w-4 text-primary" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                            </svg>
                            Running Test...
                        </>
                    ) : 'Run Test Application Now'}
                </button>
                <SubmitButton />
            </div>
        </form>
    )
}
