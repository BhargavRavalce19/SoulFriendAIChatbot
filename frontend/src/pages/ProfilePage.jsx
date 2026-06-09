/**
 * ProfilePage.jsx — User profile (own + public view)
 *
 * Shown as a full-screen overlay slide-in panel.
 * Own profile  → editable (bio, username, photo, AI bio suggest)
 * Other profile → read-only (photo, bio, badges, communities, posts)
 */

import { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  X, Edit3, Save, Camera, Sparkles, ChevronLeft,
  Users, MessageSquare, Crown, Check, AlertTriangle,
  Loader2, RefreshCw, Shield,
} from 'lucide-react'
import { useStore } from '../store/index.js'
import { api } from '../utils/api.js'

// ── Helpers ───────────────────────────────────────────────────────────────────

function timeAgo(dateStr) {
  if (!dateStr) return ''
  const diff = (Date.now() - new Date(dateStr + (dateStr.endsWith('Z') ? '' : 'Z'))) / 1000
  if (diff < 60)    return 'just now'
  if (diff < 3600)  return `${Math.floor(diff / 60)}m ago`
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`
  return `${Math.floor(diff / 86400)}d ago`
}

function hueFor(name) {
  return [...(name || 'A')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
}

// ── Profile photo component ───────────────────────────────────────────────────
function ProfilePhoto({ username, size = 80, editable = false, onUpload }) {
  const [src, setSrc]         = useState(null)
  const [failed, setFailed]   = useState(false)
  const [hovering, setHovering] = useState(false)
  const fileRef               = useRef(null)
  const hue                   = hueFor(username)

  // Try to load the photo; fallback to generated avatar
  useEffect(() => {
    setSrc(null); setFailed(false)
    const url = api.profilePhotoUrl(username) + `?t=${Date.now()}`
    const img = new Image()
    img.onload  = () => setSrc(url)
    img.onerror = () => setFailed(true)
    img.src = url
  }, [username])

  async function handleFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    const r = await api.uploadProfilePhoto(file, username)
    if (r.success) {
      // Force refresh
      const url = api.profilePhotoUrl(username) + `?t=${Date.now()}`
      setSrc(url); setFailed(false)
      onUpload?.()
    }
  }

  const initial = (username || '?')[0].toUpperCase()

  return (
    <div
      className="relative select-none"
      style={{ width: size, height: size }}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}>

      {/* Photo or generated avatar */}
      {src && !failed ? (
        <img
          src={src} alt={username}
          className="rounded-full object-cover w-full h-full"
          style={{ border: `3px solid hsl(${hue},55%,38%)` }}
        />
      ) : (
        <div className="rounded-full w-full h-full flex items-center justify-center font-bold"
          style={{
            background: `linear-gradient(135deg,hsl(${hue},55%,32%),hsl(${hue + 40},55%,28%))`,
            border: `3px solid hsl(${hue},55%,38%)`,
            fontSize: size * 0.38,
            color: '#fff',
          }}>
          {initial}
        </div>
      )}

      {/* Camera overlay for own profile */}
      {editable && (
        <>
          <AnimatePresence>
            {hovering && (
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                onClick={() => fileRef.current?.click()}
                className="absolute inset-0 rounded-full flex items-center justify-center cursor-pointer"
                style={{ background: 'rgba(0,0,0,0.55)' }}>
                <Camera size={size * 0.28} color="#fff" />
              </motion.div>
            )}
          </AnimatePresence>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp"
            className="hidden" onChange={handleFile} />
        </>
      )}
    </div>
  )
}

// ── Badge pill ────────────────────────────────────────────────────────────────
function Badge({ emoji, label, desc }) {
  const [tip, setTip] = useState(false)
  return (
    <div className="relative">
      <button
        onMouseEnter={() => setTip(true)}
        onMouseLeave={() => setTip(false)}
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium"
        style={{ background: 'rgba(112,96,255,0.12)', border: '1px solid rgba(112,96,255,0.2)', color: '#A78BFA' }}>
        <span>{emoji}</span> {label}
      </button>
      <AnimatePresence>
        {tip && (
          <motion.div
            initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="absolute bottom-full left-1/2 mb-2 px-2 py-1 rounded-lg text-xs whitespace-nowrap z-50"
            style={{ transform: 'translateX(-50%)', background: '#1C1C34', color: '#A0A0C0', border: '1px solid #2C2C50' }}>
            {desc}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Edit Profile Modal ────────────────────────────────────────────────────────
function EditModal({ profile, onClose, onSaved }) {
  const currentUser = useStore(s => s.user?.username)
  const setUser     = useStore(s => s.setUser)

  const [bio, setBio]               = useState(profile.bio || '')
  const [newUsername, setNewUsername] = useState(profile.username)
  const [unameStatus, setUnameStatus] = useState(null) // null | 'checking' | 'ok' | 'taken' | 'invalid'
  const [saving, setSaving]         = useState(false)
  const [aiLoading, setAiLoading]   = useState(false)
  const [error, setError]           = useState('')
  const [success, setSuccess]       = useState('')
  const debounceRef                 = useRef(null)

  // Real-time username availability
  useEffect(() => {
    const trimmed = newUsername.trim().toLowerCase()
    if (trimmed === profile.username.toLowerCase()) { setUnameStatus(null); return }
    if (!trimmed || trimmed.length < 3) { setUnameStatus('invalid'); return }
    if (!/^[a-z0-9_]{3,30}$/.test(trimmed)) { setUnameStatus('invalid'); return }

    setUnameStatus('checking')
    clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      try {
        const r = await api.getProfile(trimmed)
        // If profile exists with that username → taken
        setUnameStatus(r.username ? 'taken' : 'ok')
      } catch {
        setUnameStatus('ok') // assume available on error
      }
    }, 600)
    return () => clearTimeout(debounceRef.current)
  }, [newUsername])

  async function handleAIBio() {
    setAiLoading(true)
    try {
      const r = await api.suggestBio(profile.username)
      if (r.bio) setBio(r.bio)
    } catch {}
    setAiLoading(false)
  }

  async function handleSave(e) {
    e.preventDefault()
    if (unameStatus === 'taken') { setError('That username is already taken'); return }
    if (unameStatus === 'invalid') { setError('Username must be 3-30 characters, letters/numbers/underscores only'); return }
    if (unameStatus === 'checking') { setError('Please wait while we check username availability'); return }

    setSaving(true); setError(''); setSuccess('')
    try {
      const r = await api.updateProfile(profile.username, bio, newUsername.trim())
      if (!r.success) {
        const msgs = Object.values(r.results || {}).map(v => v.msg).filter(Boolean)
        setError(msgs.join(' · ') || 'Update failed')
        setSaving(false); return
      }
      // If username changed, update Zustand + localStorage
      if (r.new_username && r.new_username !== currentUser) {
        setUser({ username: r.new_username })
      }
      setSuccess('Profile saved!')
      setTimeout(() => { onSaved(r.new_username || profile.username) }, 900)
    } catch { setError('Server error. Please try again.') }
    setSaving(false)
  }

  const unchanged = newUsername.trim().toLowerCase() === profile.username.toLowerCase()

  return (
    <motion.div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)' }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}>

      <motion.div
        initial={{ scale: 0.92, opacity: 0, y: 20 }}
        animate={{ scale: 1, opacity: 1, y: 0 }}
        exit={{ scale: 0.92, opacity: 0, y: 20 }}
        className="w-full max-w-md rounded-2xl overflow-hidden"
        style={{ background: '#0E0E1A', border: '1px solid #1C1C34' }}>

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4"
          style={{ borderBottom: '1px solid #1C1C34' }}>
          <h2 className="font-display font-bold text-gradient text-base">Edit Profile</h2>
          <button onClick={onClose} className="btn-ghost p-1.5 rounded-xl"><X size={15} /></button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">

          {/* Photo */}
          <div className="flex flex-col items-center gap-2">
            <ProfilePhoto username={profile.username} size={72} editable onUpload={() => {}} />
            <p className="text-xs" style={{ color: '#3C3C60' }}>Click photo to change</p>
          </div>

          {/* Username */}
          <div>
            <label className="block text-xs font-medium uppercase tracking-widest mb-1.5" style={{ color: '#4C4C78' }}>
              Username
            </label>
            <div className="relative">
              <input
                className="sf-input pr-8"
                value={newUsername}
                onChange={e => setNewUsername(e.target.value)}
                maxLength={30}
                placeholder="your_username"
              />
              <div className="absolute right-3 top-1/2 -translate-y-1/2">
                {unameStatus === 'checking' && <Loader2 size={13} className="animate-spin" style={{ color: '#4C4C78' }} />}
                {unameStatus === 'ok'       && <Check size={13} style={{ color: '#20D4A0' }} />}
                {unameStatus === 'taken'    && <AlertTriangle size={13} style={{ color: '#F87171' }} />}
                {unameStatus === 'invalid'  && <X size={13} style={{ color: '#F87171' }} />}
              </div>
            </div>
            {unameStatus === 'taken'   && <p className="text-xs mt-1" style={{ color: '#F87171' }}>Username already taken</p>}
            {unameStatus === 'invalid' && <p className="text-xs mt-1" style={{ color: '#F87171' }}>3-30 chars, letters/numbers/underscores only</p>}
            {unameStatus === 'ok' && !unchanged && <p className="text-xs mt-1" style={{ color: '#20D4A0' }}>Username available!</p>}
            {!unchanged && (
              <p className="text-xs mt-1.5 flex items-center gap-1" style={{ color: '#F0A030' }}>
                <Shield size={11} /> Username change updates all your posts and communities
              </p>
            )}
          </div>

          {/* Bio */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium uppercase tracking-widest" style={{ color: '#4C4C78' }}>
                Bio
              </label>
              <button type="button" onClick={handleAIBio} disabled={aiLoading}
                className="flex items-center gap-1 text-xs px-2 py-0.5 rounded-lg transition-all"
                style={{ color: '#A78BFA', background: 'rgba(112,96,255,0.1)', border: '1px solid rgba(112,96,255,0.2)' }}>
                {aiLoading
                  ? <Loader2 size={11} className="animate-spin" />
                  : <Sparkles size={11} />}
                AI Suggest
              </button>
            </div>
            <textarea
              className="sf-input resize-none w-full"
              placeholder="Share your spiritual journey in a few words…"
              rows={3} value={bio}
              onChange={e => setBio(e.target.value.slice(0, 150))}
              style={{ lineHeight: '1.5' }}
            />
            <p className="text-xs text-right mt-0.5" style={{ color: bio.length >= 140 ? '#F0A030' : '#3C3C60' }}>
              {bio.length}/150
            </p>
          </div>

          {/* Alerts */}
          <AnimatePresence>
            {error && (
              <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="text-xs px-3 py-2 rounded-lg overflow-hidden"
                style={{ background: 'rgba(248,113,113,0.1)', color: '#F87171' }}>
                {error}
              </motion.p>
            )}
            {success && (
              <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="text-xs px-3 py-2 rounded-lg overflow-hidden flex items-center gap-2"
                style={{ background: 'rgba(32,212,160,0.1)', color: '#20D4A0' }}>
                <Check size={12} /> {success}
              </motion.p>
            )}
          </AnimatePresence>

          <button type="submit" className="btn-primary w-full" disabled={saving || unameStatus === 'taken' || unameStatus === 'invalid'}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            {saving ? 'Saving…' : 'Save Profile'}
          </button>
        </form>
      </motion.div>
    </motion.div>
  )
}

// ── Community mini-card ───────────────────────────────────────────────────────
function CommunityMini({ c, onOpen }) {
  return (
    <button onClick={() => onOpen(c)}
      className="w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-xl transition-all"
      style={{ background: 'rgba(14,14,26,0.8)', border: '1px solid #1C1C34' }}
      onMouseEnter={e => e.currentTarget.style.borderColor = c.banner_color + '55'}
      onMouseLeave={e => e.currentTarget.style.borderColor = '#1C1C34'}>
      <div className="w-8 h-8 rounded-xl shrink-0 flex items-center justify-center"
        style={{ background: `linear-gradient(135deg,${c.banner_color}BB,${c.banner_color}44)` }}>
        🕉️
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold truncate" style={{ color: '#E8E8F8' }}>{c.name}</p>
        <div className="flex items-center gap-2 text-xs" style={{ color: '#3C3C60' }}>
          <Users size={9} /> {c.member_count}
          {c.role === 'admin' && (
            <><span>·</span><Crown size={9} style={{ color: '#F0A030' }} /><span style={{ color: '#F0A030' }}>Admin</span></>
          )}
          <span>·</span>
          <span>Joined {timeAgo(c.joined_at)}</span>
        </div>
      </div>
    </button>
  )
}

// ── Post mini-card ────────────────────────────────────────────────────────────
function PostMini({ post, onClick }) {
  return (
    <button onClick={onClick}
      className="w-full text-left px-3 py-2.5 rounded-xl transition-all cursor-pointer block"
      style={{ background: 'rgba(14,14,26,0.8)', border: '1px solid #1C1C34' }}
      onMouseEnter={e => e.currentTarget.style.borderColor = (post.banner_color || '#7060FF') + '55'}
      onMouseLeave={e => e.currentTarget.style.borderColor = '#1C1C34'}>
      <div className="flex items-center gap-1.5 mb-1">
        <div className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ background: post.banner_color || '#7060FF' }} />
        <span className="text-xs font-medium truncate" style={{ color: '#4C4C78' }}>{post.community_name}</span>
        <span className="text-xs ml-auto shrink-0" style={{ color: '#2A2A48' }}>{timeAgo(post.created_at)}</span>
      </div>
      <p className="text-sm leading-relaxed line-clamp-2" style={{ color: '#C8C8E8' }}>{post.content}</p>
    </button>
  )
}

// ── Main ProfilePage ──────────────────────────────────────────────────────────
export default function ProfilePage({ username, onClose }) {
  const currentUser            = useStore(s => s.user?.username)
  const setViewingProfile      = useStore(s => s.setViewingProfile)
  const setCurrentPage         = useStore(s => s.setCurrentPage)
  const setSelectedCommunityId = useStore(s => s.setSelectedCommunityId)
  const setSelectedPostId      = useStore(s => s.setSelectedPostId)
  const isOwn                  = username?.toLowerCase() === currentUser?.toLowerCase()

  const [profile, setProfile]   = useState(null)
  const [loading, setLoading]   = useState(true)
  const [tab, setTab]           = useState('communities')
  const [editing, setEditing]   = useState(false)
  const [photoKey, setPhotoKey] = useState(0) // bump to re-render photo

  const loadProfile = useCallback(async (u = username) => {
    setLoading(true)
    try {
      const data = await api.getProfile(u)
      setProfile(data)
    } catch { setProfile(null) }
    setLoading(false)
  }, [username])

  useEffect(() => { loadProfile() }, [loadProfile])

  function handleSaved(newUsername) {
    setEditing(false)
    setPhotoKey(k => k + 1)
    loadProfile(newUsername)
    // If own profile and username changed, re-load page with new name
    if (isOwn && newUsername !== username) {
      setViewingProfile(newUsername)
    }
  }

  function handleOpenCommunity(c) {
    onClose()
    setSelectedCommunityId(c.id)
    setSelectedPostId(null)
    setCurrentPage('community')
  }

  function handleOpenPost(p) {
    onClose()
    setSelectedCommunityId(p.community_id)
    setSelectedPostId(p.id)
    setCurrentPage('community')
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center"
        style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(6px)' }}>
        <Loader2 size={28} className="animate-spin" style={{ color: '#7060FF' }} />
      </div>
    )
  }

  if (!profile) {
    return (
      <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4"
        style={{ background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(6px)' }}>
        <p style={{ color: '#F87171' }}>Profile not found</p>
        <button onClick={onClose} className="btn-ghost px-4 py-2 rounded-xl">Go back</button>
      </div>
    )
  }

  const badges = profile.badges || []
  const communities = profile.communities || []
  const posts = profile.recent_posts || []
  const stats = profile.stats || {}

  return (
    <>
      {/* Backdrop */}
      <motion.div
        className="fixed inset-0 z-50"
        style={{ background: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)' }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        onClick={onClose}
      />

      {/* Panel — slides in from right */}
      <motion.div
        className="fixed top-0 right-0 bottom-0 z-50 flex flex-col overflow-hidden"
        style={{
          width: '100%', maxWidth: 420,
          background: '#0A0A18',
          borderLeft: '1px solid #1C1C34',
          boxShadow: '-20px 0 60px rgba(0,0,0,0.5)',
        }}
        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 28, stiffness: 260 }}>

        {/* ── Top bar ── */}
        <div className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid #1C1C34', background: 'rgba(8,8,16,0.8)' }}>
          <button onClick={onClose}
            className="btn-ghost flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-xl"
            style={{ color: '#4C4C78' }}>
            <ChevronLeft size={14} /> Back
          </button>
          <span className="text-xs font-bold uppercase tracking-widest" style={{ color: '#3C3C60' }}>
            {isOwn ? 'My Profile' : 'Profile'}
          </span>
          {isOwn ? (
            <button onClick={() => setEditing(true)}
              className="btn-ghost flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-xl"
              style={{ color: '#7060FF', background: 'rgba(112,96,255,0.1)', border: '1px solid rgba(112,96,255,0.2)' }}>
              <Edit3 size={12} /> Edit
            </button>
          ) : (
            <div style={{ width: 60 }} />
          )}
        </div>

        {/* ── Scrollable content ── */}
        <div className="flex-1 overflow-y-auto">

          {/* Profile hero */}
          <div className="px-6 pt-6 pb-4"
            style={{ background: 'linear-gradient(180deg,rgba(112,96,255,0.05) 0%,transparent 100%)' }}>
            <div className="flex items-start gap-4">
              <ProfilePhoto key={photoKey} username={profile.username} size={80}
                editable={isOwn} onUpload={() => setPhotoKey(k => k + 1)} />

              <div className="flex-1 min-w-0 pt-1">
                <h2 className="font-bold text-xl" style={{ color: '#F0F0FF' }}>
                  {profile.username}
                  {isOwn && <span className="ml-2 text-xs font-normal px-1.5 py-0.5 rounded-full"
                    style={{ background: 'rgba(112,96,255,0.15)', color: '#7060FF' }}>you</span>}
                </h2>
                <p className="text-sm leading-relaxed mt-1"
                  style={{ color: profile.bio ? '#9090B8' : '#3C3C60', fontStyle: profile.bio ? 'normal' : 'italic' }}>
                  {profile.bio || 'No bio yet'}
                </p>

                {/* Stats row */}
                <div className="flex items-center gap-4 mt-2.5">
                  {[
                    { label: 'Posts', value: stats.posts || 0 },
                    { label: 'Communities', value: stats.communities || 0 },
                  ].map(s => (
                    <div key={s.label} className="text-center">
                      <p className="text-sm font-bold" style={{ color: '#E8E8F8' }}>{s.value}</p>
                      <p className="text-xs" style={{ color: '#3C3C60' }}>{s.label}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Badges */}
            {badges.length > 0 && (
              <div className="flex flex-wrap gap-2 mt-4">
                {badges.map((b, i) => <Badge key={i} {...b} />)}
              </div>
            )}
          </div>

          {/* ── Tabs ── */}
          <div className="flex gap-1 px-4 mb-3" style={{ borderBottom: '1px solid #1C1C34', paddingBottom: 8 }}>
            {[
              ['communities', <Users size={12} />, `Communities (${communities.length})`],
              ['posts',       <MessageSquare size={12} />, `Posts (${stats.posts || 0})`],
            ].map(([t, icon, label]) => (
              <button key={t} onClick={() => setTab(t)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
                style={{
                  background: tab === t ? 'rgba(112,96,255,0.15)' : 'transparent',
                  color:      tab === t ? '#A78BFA' : '#4C4C78',
                  border:     `1px solid ${tab === t ? 'rgba(112,96,255,0.3)' : 'transparent'}`,
                }}>
                {icon} {label}
              </button>
            ))}
          </div>

          {/* ── Tab content ── */}
          <div className="px-4 pb-6 space-y-2">
            <AnimatePresence mode="wait">
              {tab === 'communities' ? (
                <motion.div key="comm" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }} className="space-y-2">
                  {communities.length === 0 ? (
                    <div className="flex flex-col items-center py-10 text-center">
                      <div className="text-3xl mb-2">🕉️</div>
                      <p className="text-sm" style={{ color: '#3C3C60' }}>No communities joined yet</p>
                    </div>
                  ) : communities.map(c => (
                    <CommunityMini key={c.id} c={c} onOpen={handleOpenCommunity} />
                  ))}
                </motion.div>
              ) : (
                <motion.div key="posts" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }} className="space-y-2">
                  {posts.length === 0 ? (
                    <div className="flex flex-col items-center py-10 text-center">
                      <div className="text-3xl mb-2">📿</div>
                      <p className="text-sm" style={{ color: '#3C3C60' }}>No posts yet</p>
                    </div>
                  ) : posts.map(p => <PostMini key={p.id} post={p} onClick={() => handleOpenPost(p)} />)}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </motion.div>

      {/* Edit modal */}
      <AnimatePresence>
        {editing && (
          <EditModal
            profile={profile}
            onClose={() => setEditing(false)}
            onSaved={handleSaved}
          />
        )}
      </AnimatePresence>
    </>
  )
}
