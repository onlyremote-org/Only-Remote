'use client'

import { useState } from 'react'
import { User, Globe, Mail, Lock, Loader2, Eye, EyeOff, X, Trash2, AlertTriangle } from 'lucide-react'
import { updateProfile, updatePassword, deleteAccount } from './actions'

interface ProfileFormProps {
    user: {
        email: string
    }
    profile: {
        full_name: string | null
        website: string | null
        subscription_tier: string | null
        is_premium: boolean | null
    } | null
}

export default function ProfileForm({ user, profile }: ProfileFormProps) {
    const [isEditing, setIsEditing] = useState(false)
    const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false)
    const [isSaving, setIsSaving] = useState(false)
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null)

    // Password state
    const [showPassword, setShowPassword] = useState(false)
    const [passwordError, setPasswordError] = useState('')

    // Delete Account State
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
    const [deleteReason, setDeleteReason] = useState('')
    const [deleteFeedback, setDeleteFeedback] = useState('')
    const [isDeleting, setIsDeleting] = useState(false)

    const handleDeleteAccount = async (formData: FormData) => {
        setIsDeleting(true)
        const res = await deleteAccount(formData)
        if (res?.error) {
            setMessage({ type: 'error', text: res.error })
            setIsDeleting(false)
            setIsDeleteModalOpen(false)
        }
    }

    const handleProfileUpdate = async (formData: FormData) => {
        setIsSaving(true)
        setMessage(null)
        try {
            const result = await updateProfile(formData)
            if (result.error) {
                setMessage({ type: 'error', text: result.error })
            } else {
                setMessage({ type: 'success', text: 'Profile updated successfully' })
                setIsEditing(false)
            }
        } catch (error) {
            setMessage({ type: 'error', text: 'Failed to update profile' })
        } finally {
            setIsSaving(false)
        }
    }

    const handlePasswordUpdate = async (formData: FormData) => {
        setIsSaving(true)
        setPasswordError('')
        try {
            const result = await updatePassword(formData)
            if (result.error) {
                setPasswordError(result.error)
            } else {
                setMessage({ type: 'success', text: 'Password updated successfully' })
                setIsChangePasswordOpen(false)
            }
        } catch (error) {
            setPasswordError('Failed to update password')
        } finally {
            setIsSaving(false)
        }
    }

    return (
        <div className="bg-card border border-white/10 rounded-xl overflow-hidden shadow-lg relative">
            <div className="p-6 sm:p-8 space-y-8">
                {/* Profile Header */}
                <div className="flex items-center gap-6 pb-8 border-b border-white/10">
                    <div className="h-20 w-20 rounded-full bg-primary/10 flex items-center justify-center text-primary border border-primary/20">
                        <User className="h-10 w-10" />
                    </div>
                    <div>
                        <h3 className="text-xl font-semibold text-foreground">{profile?.full_name || 'User'}</h3>
                        <p className="text-sm text-muted-foreground">{user.email}</p>
                        <span className="inline-flex items-center rounded-full bg-green-400/10 px-2.5 py-0.5 text-xs font-medium text-green-400 mt-2 ring-1 ring-inset ring-green-400/20">
                            {profile?.is_premium ? 'Pro Member' : 'Free Plan'}
                        </span>
                    </div>
                </div>

                {message && (
                    <div className={`p-4 rounded-lg text-sm ${message.type === 'success' ? 'bg-green-500/10 text-green-500 border border-green-500/20' : 'bg-red-500/10 text-red-500 border border-red-500/20'}`}>
                        {message.text}
                    </div>
                )}

                {/* Profile Details Form */}
                <form action={handleProfileUpdate}>
                    <div className="grid gap-6 md:grid-cols-2">
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-muted-foreground">Full Name</label>
                            <div className="relative">
                                <User className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <input
                                    name="fullName"
                                    defaultValue={profile?.full_name || ''}
                                    disabled={!isEditing}
                                    className="w-full rounded-lg bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50 disabled:cursor-not-allowed"
                                    placeholder="Enter your full name"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-sm font-medium text-muted-foreground">Email Address</label>
                            <div className="relative">
                                <Mail className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <input
                                    value={user.email}
                                    disabled
                                    className="w-full rounded-lg bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-foreground opacity-75 cursor-not-allowed"
                                />
                            </div>
                        </div>

                        <div className="space-y-2 md:col-span-2">
                            <label className="text-sm font-medium text-muted-foreground">Website / Portfolio</label>
                            <div className="relative">
                                <Globe className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                                <input
                                    name="website"
                                    defaultValue={profile?.website || ''}
                                    disabled={!isEditing}
                                    className="w-full rounded-lg bg-white/5 border border-white/10 pl-10 pr-4 py-2.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 disabled:opacity-50 disabled:cursor-not-allowed"
                                    placeholder="https://your-portfolio.com"
                                />
                            </div>
                        </div>
                    </div>

                    {isEditing && (
                        <div className="mt-6 flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={() => setIsEditing(false)}
                                className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving}
                                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
                            >
                                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                                Save Changes
                            </button>
                        </div>
                    )}
                </form>
            </div>

            {!isEditing && (
                <div className="bg-white/5 px-6 py-4 border-t border-white/10 flex justify-between items-center">
                    <button
                        onClick={() => setIsChangePasswordOpen(true)}
                        className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-2 transition-colors"
                    >
                        <Lock className="h-4 w-4" />
                        Change Password
                    </button>
                    <button
                        onClick={() => setIsEditing(true)}
                        className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        Edit Profile
                    </button>
                </div>
            )}

            {/* Delete Account Section */}
            {!isEditing && (
                <div className="bg-red-500/5 px-6 py-4 border-t border-red-500/10 flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mt-8 rounded-b-xl">
                    <div className="max-w-lg">
                        <h4 className="text-red-400 font-medium flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4" />
                            Danger Zone
                        </h4>
                        <p className="text-xs text-red-400/70 mt-1">
                            Once you delete your account, there is no going back. Please be certain.
                        </p>
                    </div>
                    <button
                        onClick={() => setIsDeleteModalOpen(true)}
                        className="w-full sm:w-auto text-sm font-medium text-red-400 hover:text-red-300 flex items-center justify-center gap-2 transition-colors px-4 py-2 rounded-lg hover:bg-red-500/10 border border-red-500/20 whitespace-nowrap"
                    >
                        <Trash2 className="h-4 w-4" />
                        Delete Account
                    </button>
                </div>
            )}

            {/* Change Password Modal */}
            {isChangePasswordOpen && (
                <div className="fixed inset-0 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4 z-[100]">
                    <div className="bg-card border border-white/10 rounded-xl shadow-2xl w-full max-w-md p-6 relative">
                        <button
                            onClick={() => setIsChangePasswordOpen(false)}
                            className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground hover:bg-white/5 rounded-full transition-colors"
                        >
                            <X className="h-5 w-5" />
                        </button>
                        <h3 className="text-xl font-bold text-foreground mb-4">Change Password</h3>

                        <form action={handlePasswordUpdate} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-muted-foreground mb-1">New Password</label>
                                <div className="relative">
                                    <input
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        minLength={6}
                                        className="w-full rounded-lg bg-white/5 border border-white/10 px-4 py-2.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(!showPassword)}
                                        className="absolute right-3 top-3 text-muted-foreground hover:text-foreground"
                                    >
                                        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-muted-foreground mb-1">Confirm Password</label>
                                <div className="relative">
                                    <input
                                        name="confirmPassword"
                                        type={showPassword ? 'text' : 'password'}
                                        required
                                        minLength={6}
                                        className="w-full rounded-lg bg-white/5 border border-white/10 px-4 py-2.5 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50"
                                    />
                                </div>
                            </div>

                            {passwordError && (
                                <div className="text-sm text-red-500 bg-red-500/10 border border-red-500/20 p-3 rounded-lg">
                                    {passwordError}
                                </div>
                            )}

                            <div className="flex justify-end gap-3 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setIsChangePasswordOpen(false)}
                                    className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isSaving}
                                    className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
                                >
                                    {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                                    Update Password
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}

            {/* Delete Account Modal */}
            {isDeleteModalOpen && (
                <div className="fixed inset-0 bg-background/95 backdrop-blur-sm flex items-center justify-center p-4 z-[100]">
                    <div className="bg-card border border-red-500/20 rounded-xl shadow-2xl w-full max-w-lg p-6 relative">
                        <button
                            onClick={() => setIsDeleteModalOpen(false)}
                            className="absolute top-4 right-4 p-2 text-muted-foreground hover:text-foreground hover:bg-white/5 rounded-full transition-colors"
                        >
                            <X className="h-5 w-5" />
                        </button>

                        <div className="flex items-center gap-3 mb-6">
                            <div className="p-3 bg-red-500/10 rounded-full text-red-500">
                                <AlertTriangle className="h-6 w-6" />
                            </div>
                            <div>
                                <h3 className="text-xl font-bold text-foreground">Delete Account</h3>
                                <p className="text-sm text-muted-foreground">We're sorry to see you go.</p>
                            </div>
                        </div>

                        <form action={handleDeleteAccount} className="space-y-6">
                            <div className="space-y-4">
                                <label className="block text-sm font-medium text-foreground">
                                    Why are you leaving? <span className="text-red-400">*</span>
                                </label>
                                <div className="space-y-2">
                                    {[
                                        "Found a job! 🎉",
                                        "Too expensive",
                                        "Technical issues",
                                        "Don't like the website",
                                        "Other"
                                    ].map((reason) => (
                                        <label key={reason} className="flex items-center gap-3 p-3 rounded-lg border border-white/5 bg-white/5 hover:bg-white/10 cursor-pointer transition-colors">
                                            <input
                                                type="radio"
                                                name="reason"
                                                value={reason}
                                                checked={deleteReason === reason}
                                                onChange={(e) => setDeleteReason(e.target.value)}
                                                className="w-4 h-4 text-primary border-white/20 focus:ring-primary bg-transparent"
                                                required
                                            />
                                            <span className="text-sm text-foreground">{reason}</span>
                                        </label>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-2">
                                <label className="block text-sm font-medium text-foreground">
                                    Please explain further <span className="text-red-400">*</span>
                                </label>
                                <textarea
                                    name="feedback"
                                    value={deleteFeedback}
                                    onChange={(e) => setDeleteFeedback(e.target.value)}
                                    className="w-full rounded-lg bg-white/5 border border-white/10 p-3 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/50 h-24 resize-none"
                                    placeholder="Tell us what happened... (minimum 5 words)"
                                    required
                                />
                                <div className="flex justify-between items-center px-1">
                                    <p className={`text-[10px] ${deleteFeedback.trim().split(/\s+/).filter(w => w).length >= 5 ? 'text-green-400' : 'text-red-400/70'}`}>
                                        {deleteFeedback.trim().split(/\s+/).filter(w => w).length}/5 words minimum
                                    </p>
                                </div>
                            </div>

                            <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
                                <button
                                    type="button"
                                    onClick={() => setIsDeleteModalOpen(false)}
                                    className="px-4 py-2 text-sm font-medium text-foreground bg-white/5 hover:bg-white/10 rounded-lg transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={isDeleting || !deleteReason || deleteFeedback.trim().split(/\s+/).filter(w => w).length < 5}
                                    className="rounded-lg bg-red-500 px-4 py-2 text-sm font-semibold text-white hover:bg-red-600 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
                                >
                                    {isDeleting ? (
                                        <>
                                            <Loader2 className="h-4 w-4 animate-spin" />
                                            Deleting...
                                        </>
                                    ) : (
                                        <>
                                            Confirm Delete
                                        </>
                                    )}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    )
}
