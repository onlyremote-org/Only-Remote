'use client'

import { useState } from 'react'
import { useActionState } from 'react'
import { completeOnboarding } from './actions'
import { Check, Upload, ArrowRight, Loader2 } from 'lucide-react'

const JOB_PREFERENCES = [
    'Frontend Developer',
    'Backend Developer',
    'Customer Support',
    'Marketing',
    'Business Analyst',
    'Sales',
    'Human Resources',
    'Project Manager',
    'Finance',
    'Legal',
    'Operations',
    'Content Writing',
]

export default function OnboardingPage() {
    const [step, setStep] = useState(1)
    const [selectedPreferences, setSelectedPreferences] = useState<string[]>([])
    const [customPreference, setCustomPreference] = useState('')
    const [scanResult, setScanResult] = useState<any>(null)
    const [isScanning, setIsScanning] = useState(false)
    const [fileName, setFileName] = useState('')
    const [selectedPlan, setSelectedPlan] = useState<'free' | 'pro_monthly' | 'pro_quarterly' | 'pro_annual'>('pro_quarterly')
    const [resumeFile, setResumeFile] = useState<File | null>(null)
    const [scanError, setScanError] = useState<string>('')
    const [emailNotifications, setEmailNotifications] = useState(true)

    // Form state for final submission
    const [state, formAction, isPending] = useActionState(completeOnboarding, { error: '' })

    const handlePreferenceToggle = (pref: string) => {
        setSelectedPreferences(prev =>
            prev.includes(pref)
                ? prev.filter(p => p !== pref)
                : [...prev, pref]
        )
    }

    const addCustomPreference = (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
            e.preventDefault()
            if (customPreference.trim() && !selectedPreferences.includes(customPreference.trim())) {
                setSelectedPreferences([...selectedPreferences, customPreference.trim()])
                setCustomPreference('')
            }
        }
    }

    const removePreference = (pref: string) => {
        setSelectedPreferences(prev => prev.filter(p => p !== pref))
    }

    const handleResumeScan = async () => {
        if (!resumeFile) return

        setIsScanning(true)
        setScanError('')
        setScanResult(null) // Reset result

        const formData = new FormData()
        formData.append('file', resumeFile)

        try {
            const response = await fetch('/api/resume/analyze', {
                method: 'POST',
                body: formData,
            })

            const text = await response.text()

            // Handle HTTP Errors
            if (!response.ok) {
                console.error('Scan failed with status:', response.status, text)

                if (response.status === 413) {
                    throw new Error('File is too large for the server.')
                }
                if (response.status === 504) {
                    throw new Error('Analysis timed out. Please try a smaller file.')
                }

                // Try to parse error as JSON
                try {
                    const json = JSON.parse(text)
                    throw new Error(json.error?.message || `Server Error (${response.status})`)
                } catch (e) {
                    // If parsing failed, use the status text or raw text if short
                    throw new Error(`Server Error (${response.status})`)
                }
            }

            // Handle Success
            if (!text) {
                throw new Error('Empty response from server')
            }

            try {
                const result = await JSON.parse(text)
                if (result.success) {
                    setScanResult(result.data)
                } else {
                    throw new Error(result.error?.message || 'Unknown error occurred')
                }
            } catch (e) {
                throw new Error('Invalid response from server')
            }

        } catch (error) {
            console.error('Scan failed:', error)
            setScanError(error instanceof Error ? error.message : 'Failed to scan resume')
        } finally {
            setIsScanning(false)
        }
    }

    return (
        <div className="min-h-screen bg-background flex flex-col items-center justify-center py-12 px-4 sm:px-6 lg:px-8">
            <div className="w-full max-w-2xl space-y-8">
                {/* Progress Steps */}
                <div className="flex justify-center mb-8">
                    <div className="flex items-center space-x-4">
                        {[1, 2, 3].map((s) => (
                            <div key={s} className="flex items-center">
                                <div className={`w-8 h-8 rounded-full flex items-center justify-center border-2 
                                    ${step >= s ? 'border-primary bg-primary text-primary-foreground' : 'border-muted text-muted-foreground'}`}>
                                    {step > s ? <Check className="w-4 h-4" /> : s}
                                </div>
                                {s < 3 && <div className={`w-12 h-0.5 mx-2 ${step > s ? 'bg-primary' : 'bg-muted'}`} />}
                            </div>
                        ))}
                    </div>
                </div>

                <div className="bg-card border border-white/5 shadow-2xl rounded-xl p-8">
                    <form action={formAction}>
                        {/* Hidden inputs for multi-step data */}
                        <input type="hidden" name="preferences" value={JSON.stringify(selectedPreferences)} />
                        <input type="hidden" name="plan" value={selectedPlan === 'free' ? 'free' : 'pro'} />
                        <input 
                            type="hidden" 
                            name="permalink" 
                            value={
                                selectedPlan === 'pro_annual' ? 'gorgpm' : 
                                selectedPlan === 'pro_quarterly' ? 'uyuakn' : 
                                'eajxq'
                            } 
                        />
                        <input type="hidden" name="email_notifications" value={String(emailNotifications)} />

                        {step === 1 && (
                            <div className="space-y-6">
                                <div className="text-center">
                                    <h2 className="text-2xl font-bold text-foreground">Tell us about yourself</h2>
                                    <p className="text-muted-foreground mt-2">Help us personalize your experience</p>
                                </div>

                                <div className="space-y-4">
                                    {/* Personal details removed as per user request (collected at signup) */}

                                    <div>
                                        <label className="block text-sm font-medium text-foreground mb-1">Job Preferences</label>
                                        <p className="text-xs text-muted-foreground mb-3">
                                            Tip: Leave blank to see all jobs. Selecting preferences helps us recommend relevant roles.
                                        </p>
                                        <div className="grid grid-cols-2 gap-3 mb-3">
                                            {JOB_PREFERENCES.map((pref) => (
                                                <div
                                                    key={pref}
                                                    onClick={() => handlePreferenceToggle(pref)}
                                                    className={`cursor-pointer rounded-lg border p-3 text-sm transition-all
                                                        ${selectedPreferences.includes(pref)
                                                            ? 'border-primary bg-primary/10 text-primary'
                                                            : 'border-white/10 hover:border-white/20 text-muted-foreground'
                                                        }`}
                                                >
                                                    {pref}
                                                </div>
                                            ))}
                                        </div>

                                        {/* Custom Preference Input */}
                                        <div className="relative">
                                            <input
                                                type="text"
                                                value={customPreference}
                                                onChange={(e) => setCustomPreference(e.target.value)}
                                                onKeyDown={addCustomPreference}
                                                className="block w-full rounded-md border-0 bg-white/5 py-2 px-3 text-foreground shadow-sm ring-1 ring-inset ring-white/10 focus:ring-2 focus:ring-primary sm:text-sm"
                                                placeholder="Type other role and press Enter..."
                                            />
                                        </div>

                                        {/* Selected Custom Preferences */}
                                        <div className="flex flex-wrap gap-2 mt-3">
                                            {selectedPreferences.filter(p => !JOB_PREFERENCES.includes(p)).map(pref => (
                                                <span key={pref} className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-primary/20 text-primary border border-primary/30">
                                                    {pref}
                                                    <button
                                                        type="button"
                                                        onClick={() => removePreference(pref)}
                                                        className="ml-1.5 inline-flex items-center justify-center w-4 h-4 rounded-full hover:bg-primary/30 focus:outline-none"
                                                    >
                                                        &times;
                                                    </button>
                                                </span>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* Email Preferences */}
                                <div className="pt-4 border-t border-white/10">
                                    <label className="flex items-start space-x-3 cursor-pointer group">
                                        <div className="flex items-center h-5">
                                            <input
                                                type="checkbox"
                                                checked={emailNotifications}
                                                onChange={(e) => setEmailNotifications(e.target.checked)}
                                                className="h-4 w-4 rounded border-white/20 bg-white/5 text-primary focus:ring-primary focus:ring-offset-background"
                                            />
                                        </div>
                                        <div className="flex-1">
                                            <p className="text-sm font-medium text-foreground group-hover:text-primary transition-colors">
                                                Receive "Weekly Job Drops"
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-1">
                                                We'll send you the top 10 new jobs matching your preferences every Wednesday.
                                            </p>
                                        </div>
                                    </label>

                                    {/* Pro Upsell for Email */}
                                    {emailNotifications && (
                                        <div className="mt-3 ml-7 bg-blue-500/10 border border-blue-500/20 rounded-md p-3 text-xs">
                                            <p className="text-blue-200">
                                                <span className="font-bold">⚡ Pro Tip:</span> Pro members get these emails on <span className="text-white font-semibold">Monday (48h early access)</span>.
                                                <button type="button" onClick={() => setStep(3)} className="ml-1 underline hover:text-white transition-colors">
                                                    Upgrade at the end
                                                </button>
                                            </p>
                                        </div>
                                    )}
                                </div>

                                <button
                                    type="button"
                                    onClick={() => setStep(2)}
                                    className="w-full flex justify-center items-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary"
                                >
                                    Next Step <ArrowRight className="ml-2 w-4 h-4" />
                                </button>
                            </div>
                        )}

                        {step === 2 && (
                            <div className="space-y-6">
                                <div className="text-center">
                                    <h2 className="text-2xl font-bold text-foreground">Quick Resume Scan</h2>
                                    <p className="text-muted-foreground mt-2">Optional: Get instant AI feedback on your resume</p>
                                </div>

                                {/* Educational Content */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    {/* Card 1: The Bot Warning */}
                                    <div className="bg-gradient-to-br from-purple-500/10 to-blue-500/10 border border-purple-500/20 rounded-xl p-5 relative overflow-hidden group hover:border-purple-500/40 transition-colors">
                                        <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                                            <span className="text-6xl">🤖</span>
                                        </div>
                                        <div className="relative z-10">
                                            <h3 className="text-purple-400 font-bold text-lg mb-2 flex items-center gap-2">
                                                <span className="text-xl">🤖</span>
                                                <span className="overflow-hidden whitespace-nowrap border-r-2 border-purple-400 animate-typewriter font-mono inline-block">
                                                    The First Filter
                                                </span>
                                            </h3>
                                            <p className="text-sm text-foreground/90 leading-relaxed">
                                                Did you know? The first "person" to read your resume is usually a <strong>BOT</strong>.
                                            </p>
                                            <p className="text-xs text-muted-foreground mt-2">
                                                We optimize your resume keywords to pass the <strong>ATS</strong> so humans actually see it.
                                            </p>
                                        </div>
                                    </div>

                                    {/* Card 2: The Cover Letter Stat */}
                                    <div className="bg-gradient-to-br from-emerald-500/10 to-teal-500/10 border border-emerald-500/20 rounded-xl p-5 relative overflow-hidden group hover:border-emerald-500/40 transition-colors">
                                        <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-20 transition-opacity">
                                            <span className="text-6xl">📝</span>
                                        </div>
                                        <div className="relative z-10">
                                            <h3 className="text-emerald-400 font-bold text-lg mb-2 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-1000 fill-mode-forwards">
                                                <span className="text-xl">📈</span> +50% Callbacks
                                            </h3>
                                            <p className="text-sm text-foreground/90 leading-relaxed italic">
                                                "Candidates who submitted a tailored cover letter received interview callbacks at a <strong>50% higher rate</strong>."
                                            </p>
                                            <a
                                                href="https://coverlettercopilot.ai/blog/how-important-is-a-cover-letter?utm_source=chatgpt.com"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-[10px] text-emerald-400/60 hover:text-emerald-400 mt-2 block transition-colors"
                                            >
                                                Source: ResumeGo (via CoverLetterCopilot)
                                            </a>
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-4">
                                    <div className="border-2 border-dashed border-white/10 rounded-lg p-8 text-center hover:bg-white/5 transition-colors group">
                                        <input
                                            type="file"
                                            id="resume-upload"
                                            className="hidden"
                                            accept=".pdf,.docx"
                                            disabled={!!scanResult}
                                            onChange={(e) => {
                                                const file = e.target.files?.[0]
                                                if (file) {
                                                    // Validate size (4.5MB limit for Vercel)
                                                    if (file.size > 4.5 * 1024 * 1024) {
                                                        setResumeFile(null)
                                                        setFileName('')
                                                        setScanError('File is too large. Maximum size is 4.5MB.')
                                                        e.target.value = '' // Reset input
                                                        return
                                                    }

                                                    setResumeFile(file)
                                                    setFileName(file.name)
                                                    setScanResult(null)
                                                    setScanError('')
                                                }
                                            }}
                                        />
                                        <label htmlFor="resume-upload" className="cursor-pointer block w-full">
                                            <div className="flex flex-col items-center">
                                                <Upload className="w-10 h-10 text-muted-foreground mb-4 group-hover:text-primary transition-colors" />
                                                <p className="text-sm font-medium text-foreground">
                                                    {fileName ? 'Click to change file' : 'Click to upload resume'}
                                                </p>
                                                <p className="text-xs text-muted-foreground mt-1">PDF or DOCX (Max 5MB)</p>
                                                {fileName && <p className="text-xs text-green-400 mt-2 font-medium">Selected: {fileName}</p>}
                                            </div>
                                        </label>
                                    </div>

                                    {/* Disable re-upload message */}
                                    {scanResult && (
                                        <p className="text-xs text-center text-muted-foreground animate-in fade-in">
                                            Scan Complete. Analyzing your results...
                                        </p>
                                    )}

                                    {/* Scan Button - Now always visible at bottom logic */}
                                    {/* Error Message */}
                                    {scanError && (
                                        <div className="text-red-400 text-sm text-center bg-red-400/10 p-3 rounded border border-red-400/20 animate-in fade-in slide-in-from-top-2">
                                            Error: {scanError}
                                        </div>
                                    )}
                                </div>

                                {/* Results Section */}
                                {scanResult && (
                                    <div className="bg-white/5 rounded-lg p-6 border border-white/10 space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-500">
                                        <div className="flex items-center justify-between">
                                            <span className="font-medium text-foreground">ATS Score</span>
                                            <span className={`text-xl font-bold ${scanResult.overall_score >= 80 ? 'text-green-400' : scanResult.overall_score >= 60 ? 'text-yellow-400' : 'text-red-400'}`}>
                                                {scanResult.overall_score}/100
                                            </span>
                                        </div>

                                        <div className="space-y-2">
                                            <p className="text-sm text-muted-foreground">{scanResult.executive_summary}</p>
                                        </div>

                                        <div className="space-y-4">
                                            {/* TEASER: One Real Insight */}
                                            {scanResult.sections?.impact?.issues?.[0] && (
                                                <div className="bg-red-500/10 border border-red-500/20 rounded-lg p-4 animate-pulse">
                                                    <div className="flex items-start gap-3">
                                                        <div className="text-xl">⚠️</div>
                                                        <div>
                                                            <p className="text-sm font-semibold text-red-400">Critical Issue Found</p>
                                                            <p className="text-sm text-foreground mt-1">
                                                                "{scanResult.sections.impact.issues[0].original_text?.substring(0, 60)}..."
                                                            </p>
                                                            <p className="text-xs text-red-300/80 mt-1">
                                                                Problem: {scanResult.sections.impact.issues[0].issue}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </div>
                                            )}

                                            <div className="relative">
                                                {/* Blurred overlay for free users/during onboarding */}
                                                <div className="absolute inset-0 bg-background/60 backdrop-blur-md flex flex-col items-center justify-center z-10 rounded-lg border border-white/10">
                                                    <div className="bg-primary/20 p-3 rounded-full mb-3 shadow-[0_0_15px_rgba(var(--primary),0.3)]">
                                                        <Loader2 className="w-6 h-6 text-primary animate-spin" />
                                                    </div>
                                                    <h4 className="text-sm font-bold text-foreground mb-1">Detailed Analysis Locked</h4>
                                                    <p className="text-xs text-muted-foreground text-center max-w-[200px] mb-3">Upgrade to Pro to see how to fix this issue and {scanResult.sections?.impact?.issues?.length + scanResult.sections?.terminology?.issues?.length || 5} others.</p>
                                                    <button type="button" onClick={() => setStep(3)} className="bg-primary text-primary-foreground text-xs px-3 py-1.5 rounded-full font-medium hover:bg-primary/90 transition-colors">
                                                        Unlock Fixes
                                                    </button>
                                                </div>

                                                {/* Fake/Blurred content behind */}
                                                <div className="space-y-3 opacity-30 select-none pointer-events-none filter blur-[1px]">
                                                    <div className="bg-white/5 p-3 rounded border border-white/10">
                                                        <div className="h-4 w-3/4 bg-white/10 rounded mb-2"></div>
                                                        <div className="h-3 w-1/2 bg-white/5 rounded"></div>
                                                    </div>
                                                    <div className="bg-white/5 p-3 rounded border border-white/10">
                                                        <div className="h-4 w-2/3 bg-white/10 rounded mb-2"></div>
                                                        <div className="h-3 w-3/4 bg-white/5 rounded"></div>
                                                    </div>
                                                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                                                        <div className="bg-black/20 p-2 rounded">
                                                            <div className="text-muted-foreground mb-1">Impact</div>
                                                            <div className="font-bold text-foreground">{scanResult.sections?.impact?.score || 0}/100</div>
                                                        </div>
                                                        <div className="bg-black/20 p-2 rounded">
                                                            <div className="text-muted-foreground mb-1">Keywords</div>
                                                            <div className="font-bold text-foreground">{scanResult.sections?.terminology?.score || 0}/100</div>
                                                        </div>
                                                        <div className="bg-black/20 p-2 rounded">
                                                            <div className="text-muted-foreground mb-1">Structure</div>
                                                            <div className="font-bold text-foreground">{scanResult.sections?.structure?.score || 0}/100</div>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                )}

                                <div className="flex flex-col gap-3 pt-4 border-t border-white/5">
                                    {/* Main Scan Action */}
                                    {!scanResult && (
                                        <button
                                            type="button"
                                            onClick={handleResumeScan}
                                            disabled={isScanning || !resumeFile}
                                            className="w-full py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all"
                                        >
                                            {isScanning ? (
                                                <>
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                    Analyzing Resume...
                                                </>
                                            ) : (
                                                <>
                                                    Scan Resume (Free) <ArrowRight className="w-4 h-4" />
                                                </>
                                            )}
                                        </button>
                                    )}

                                    {/* Navigation Actions */}
                                    <div className="grid grid-cols-2 gap-4">
                                        <button
                                            type="button"
                                            onClick={() => setStep(1)}
                                            className="w-full py-2 px-4 border border-white/10 rounded-md text-sm font-medium text-foreground hover:bg-white/5 transition-colors"
                                        >
                                            Back
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setStep(3)}
                                            className={`w-full py-2 px-4 border rounded-md text-sm font-medium transition-colors
                                                ${scanResult
                                                    ? 'bg-primary border-transparent text-primary-foreground hover:bg-primary/90'
                                                    : 'border-white/10 text-muted-foreground hover:bg-white/5'
                                                }`}
                                        >
                                            {scanResult ? "Continue with Results" : "Skip / Next"}
                                        </button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {step === 3 && (
                            <div className="space-y-6">
                                <div className="text-center">
                                    <h2 className="text-2xl font-bold text-foreground">Choose your plan</h2>
                                    <p className="text-muted-foreground mt-2">Start with a 7-day free trial on Pro</p>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                    <div
                                        onClick={() => setSelectedPlan('free')}
                                        className={`cursor-pointer rounded-xl border p-6 transition-all h-full flex flex-col ${selectedPlan === 'free'
                                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                                            : 'border-white/10 hover:border-white/20'
                                            }`}
                                    >
                                        <h3 className="font-semibold text-foreground">Free</h3>
                                        <p className="text-2xl font-bold text-foreground mt-2">$0<span className="text-sm font-normal text-muted-foreground">/mo</span></p>
                                        <ul className="mt-4 space-y-2 text-[10px] text-muted-foreground flex-grow">
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Access to all jobs</li>
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Limited Resume Scan</li>
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Limited Cover Letter Generation</li>
                                        </ul>
                                    </div>

                                    <div
                                        onClick={() => setSelectedPlan('pro_monthly')}
                                        className={`cursor-pointer rounded-xl border p-6 transition-all h-full flex flex-col ${selectedPlan === 'pro_monthly'
                                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                                            : 'border-white/10 hover:border-white/20'
                                            }`}
                                    >
                                        <h3 className="font-semibold text-foreground">Pro Monthly</h3>
                                        <p className="text-2xl font-bold text-foreground mt-2">$5.99<span className="text-sm font-normal text-muted-foreground">/mo</span></p>
                                        <ul className="mt-4 space-y-2 text-[10px] text-muted-foreground flex-grow">
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Everything in Free</li>
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Unlimited AI Tools</li>
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Priority Support</li>
                                        </ul>
                                    </div>

                                    <div
                                        onClick={() => setSelectedPlan('pro_quarterly')}
                                        className={`cursor-pointer rounded-xl border p-6 transition-all h-full flex flex-col relative ${selectedPlan === 'pro_quarterly'
                                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                                            : 'border-white/10 hover:border-white/20'
                                            }`}
                                    >
                                        <div className="flex justify-between items-start">
                                            <h3 className="font-semibold text-foreground">Pro Quarterly</h3>
                                            <span className="bg-primary text-primary-foreground text-[8px] px-1.5 py-0.5 rounded-full uppercase font-bold">Most Popular</span>
                                        </div>
                                        <div className="mt-2">
                                            <p className="text-2xl font-bold text-foreground">$15.99<span className="text-sm font-normal text-muted-foreground">/3mo</span></p>
                                            <p className="text-[10px] text-primary font-bold mt-1">Saves 11%</p>
                                        </div>
                                        <ul className="mt-4 space-y-2 text-[10px] text-muted-foreground flex-grow">
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Perfect for one cycle</li>
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Full AI Suite Access</li>
                                        </ul>
                                    </div>

                                    <div
                                        onClick={() => setSelectedPlan('pro_annual')}
                                        className={`cursor-pointer rounded-xl border p-6 transition-all h-full flex flex-col relative ${selectedPlan === 'pro_annual'
                                            ? 'border-primary bg-primary/10 ring-1 ring-primary'
                                            : 'border-white/10 hover:border-white/20'
                                            }`}
                                    >
                                        <div className="flex justify-between items-start">
                                            <h3 className="font-semibold text-foreground">Pro Annual</h3>
                                            <span className="bg-emerald-500 text-white text-[8px] px-1.5 py-0.5 rounded-full uppercase font-bold">Best Value</span>
                                        </div>
                                        <div className="mt-2">
                                            <p className="text-2xl font-bold text-foreground">$59.99<span className="text-sm font-normal text-muted-foreground">/yr</span></p>
                                            <p className="text-[10px] text-emerald-400 font-bold mt-1">Saves 17%</p>
                                        </div>
                                        <ul className="mt-4 space-y-2 text-[10px] text-muted-foreground flex-grow">
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Long-term Career Boost</li>
                                            <li className="flex items-center"><Check className="w-3 h-3 mr-2 text-green-400" /> Best Price Guranteed</li>
                                        </ul>
                                    </div>
                                </div>

                                {/* Social Proof Ticker */}
                                <div className="text-center">
                                    <p className="text-xs text-muted-foreground animate-pulse">
                                        🚀 <span className="font-semibold text-foreground">14 people</span> upgraded to Pro in the last hour to boost their resume.
                                    </p>
                                </div>

                                {selectedPlan === 'pro' && (
                                    <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-3 text-sm text-blue-200 text-center">
                                        <span className="font-semibold">Note:</span> When subscribing via Gumroad, please use the <strong>same email address</strong> you used for OnlyRemote.
                                    </div>
                                )}

                                {state?.error && (
                                    <div className="text-red-500 text-sm text-center bg-red-500/10 p-2 rounded border border-red-500/20">
                                        {state.error}
                                    </div>
                                )}

                                <div className="flex gap-4">
                                    <button
                                        type="button"
                                        onClick={() => setStep(2)}
                                        className="flex-1 py-2 px-4 border border-white/10 rounded-md text-sm font-medium text-foreground hover:bg-white/5"
                                    >
                                        Back
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={isPending}
                                        className="flex-1 py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 disabled:opacity-50"
                                    >
                                        {isPending ? 'Completing Setup...' : 'Complete Setup'}
                                    </button>
                                </div>
                            </div>
                        )}
                    </form>
                </div >
            </div >
        </div >
    )
}
