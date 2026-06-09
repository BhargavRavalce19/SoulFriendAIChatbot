import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  PlusCircle, Trash2, LogOut, Upload, FileText,
  MessageSquare, Video, Volume2, VolumeX, ChevronRight,
  RotateCcw, Users, UserCircle
} from 'lucide-react'
import { useStore } from '../store/index.js'
import { api }      from '../utils/api.js'
import UserAvatar   from './UserAvatar.jsx'

const BADGES = { hindi:'🇮🇳', gujarati:'🪔', english:'🌐', mixed:'🌐' }

function SessionItem({ s, active, onSelect, onDelete }) {
  return (
    <motion.div initial={{ opacity:0, x:-8 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-8 }}
      className="flex items-center gap-1 group">
      <button onClick={() => onSelect(s.id)}
        className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl text-left text-xs transition-all duration-150 truncate"
        style={{
          background: active ? 'rgba(112,96,255,0.14)' : 'transparent',
          color:      active ? '#E8E8F8' : '#7070A0',
          border:     active ? '1px solid rgba(112,96,255,0.22)' : '1px solid transparent',
        }}>
        <MessageSquare size={12} className="shrink-0 opacity-60"/>
        <span className="truncate">{s.title}</span>
        {active && <ChevronRight size={11} className="ml-auto shrink-0 opacity-50"/>}
      </button>
      <button onClick={e => { e.stopPropagation(); onDelete(s.id) }}
        className="opacity-0 group-hover:opacity-100 p-1.5 rounded-lg transition-all hover:text-red-400"
        style={{ color:'#4C4C78' }}>
        <Trash2 size={11}/>
      </button>
    </motion.div>
  )
}

export default function Sidebar({ onNewChat, onSelectSession }) {
  const {
    user, logout, sessions, setSessions, currentSid, removeSession,
    documents, setDocuments,
    ttsOn, setTtsOn, avatarOn, setAvatarOn, showAvatar, setShowAvatar,
    currentPage, setCurrentPage,
    setViewingProfile,
  } = useStore()

  const fileRef = useRef(null)
  const [uploading, setUploading]       = useState(false)
  const [uploadMsg, setUploadMsg]       = useState('')
  const [uploadingFile, setUploadingFile] = useState('')  // name of file being processed

  useEffect(() => {
    if (!user) return
    api.sessions(user.username).then(r => setSessions(r.sessions || [])).catch(() => {})
    api.documents(user.username).then(r => setDocuments(r.documents || [])).catch(() => {})
  }, [user])

  async function handleUpload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true); setUploadMsg(''); setUploadingFile(file.name)
    try {
      const r = await api.upload(file, user.username)
      setUploadMsg(r.message)
      const docs = await api.documents(user.username)
      setDocuments(docs.documents || [])
    } catch { setUploadMsg('Upload failed.') }
    finally { setUploading(false); setUploadingFile(''); e.target.value = '' }
  }

  async function handleDelete(id) {
    await api.delSession(id).catch(() => {})
    removeSession(id)
  }

  async function handleDeleteDoc(hash) {
    if (!hash || !user) return
    try {
      await api.delDocument(user.username, hash)
      const docs = await api.documents(user.username)
      setDocuments(docs.documents || [])
    } catch { /* ignore */ }
  }

  return (
    <div className="flex flex-col h-full" style={{ background:'#0E0E1A', borderRight:'1px solid #1C1C34' }}>

      {/* Header */}
      <div className="flex items-center justify-between px-4 py-4"
        style={{ borderBottom:'1px solid #1C1C34' }}>
        <button
          onClick={() => setViewingProfile(user?.username)}
          className="flex items-center gap-2.5 flex-1 min-w-0 text-left group"
          title="View my profile">
          <span className="text-2xl select-none">🙏</span>
          <div className="min-w-0">
            <p className="font-display text-xs font-bold tracking-widest text-gradient">SoulFriend</p>
            <p className="text-xs truncate group-hover:underline transition-all"
              style={{ color:'#4C4C78' }}>@{user?.username}</p>
          </div>
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={() => setViewingProfile(user?.username)}
            className="btn-ghost p-1 rounded-xl flex items-center justify-center" title="My profile">
            <UserAvatar username={user?.username} size={22} />
          </button>
          <button onClick={logout} className="btn-ghost p-2 rounded-xl flex items-center justify-center" title="Sign out">
            <LogOut size={14}/>
          </button>
        </div>
      </div>

      {/* Page nav: Chat ↔ Community */}
      <div className="px-3 pt-3 pb-2 flex gap-2">
        <button
          onClick={() => setCurrentPage('chat')}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium transition-all"
          style={{
            background: currentPage === 'chat' ? 'rgba(112,96,255,0.18)' : 'rgba(44,44,80,0.25)',
            color:      currentPage === 'chat' ? '#B0A0FF' : '#7070A0',
            border:     currentPage === 'chat' ? '1px solid rgba(112,96,255,0.3)' : '1px solid rgba(44,44,80,0.5)',
          }}>
          <MessageSquare size={12}/> Chat
        </button>
        <button
          onClick={() => setCurrentPage('community')}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium transition-all"
          style={{
            background: currentPage === 'community' ? 'rgba(32,212,160,0.14)' : 'rgba(44,44,80,0.25)',
            color:      currentPage === 'community' ? '#20D4A0' : '#7070A0',
            border:     currentPage === 'community' ? '1px solid rgba(32,212,160,0.25)' : '1px solid rgba(44,44,80,0.5)',
          }}>
          <Users size={12}/> Community
        </button>
      </div>

      {/* New chat (only visible in chat mode) */}
      {currentPage === 'chat' && (
      <div className="px-3 pb-2">
        <button onClick={onNewChat} className="btn-primary w-full py-2.5 text-sm">
          <PlusCircle size={14}/> New Chat
        </button>
      </div>
      )}

      {/* Mode toggles */}
      <div className="px-3 pb-3 flex gap-2">
        <button onClick={() => {
            const newState = !showAvatar
            setShowAvatar(newState)
            setAvatarOn(newState)
            // Stop any playing audio/video when turning off
            if (!newState && window.__sfStopPlayback) window.__sfStopPlayback()
          }}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium transition-all"
          style={{
            background: showAvatar ? 'rgba(112,96,255,0.18)' : 'rgba(44,44,80,0.3)',
            color:      showAvatar ? '#B0A0FF' : '#7070A0',
            border:     showAvatar ? '1px solid rgba(112,96,255,0.3)' : '1px solid rgba(44,44,80,0.6)',
          }}>
          <Video size={12}/> Avatar
        </button>
        <button onClick={() => {
            const newState = !ttsOn
            setTtsOn(newState)
            // Stop any playing audio when turning off voice
            if (!newState && window.__sfStopPlayback) window.__sfStopPlayback()
          }}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-medium transition-all"
          style={{
            background: ttsOn ? 'rgba(32,212,160,0.14)' : 'rgba(44,44,80,0.3)',
            color:      ttsOn ? '#20D4A0' : '#7070A0',
            border:     ttsOn ? '1px solid rgba(32,212,160,0.25)' : '1px solid rgba(44,44,80,0.6)',
          }}>
          {ttsOn ? <Volume2 size={12}/> : <VolumeX size={12}/>} Voice
        </button>
      </div>

      {/* Sessions */}
      <div className="flex-1 overflow-y-auto px-3 space-y-0.5 pb-2">
        <p className="text-xs uppercase tracking-widest px-1 mb-2 mt-1" style={{ color:'#3C3C60' }}>
          History
        </p>
        <AnimatePresence>
          {sessions.length === 0 && (
            <motion.p initial={{ opacity:0 }} animate={{ opacity:1 }}
              className="text-xs px-2 py-4 text-center" style={{ color:'#3C3C60' }}>
              No chats yet
            </motion.p>
          )}
          {sessions.map(s => (
            <SessionItem key={s.id} s={s}
              active={currentSid === s.id}
              onSelect={onSelectSession}
              onDelete={handleDelete}/>
          ))}
        </AnimatePresence>
      </div>

      {/* Documents */}
      <div className="px-3 py-3 space-y-2" style={{ borderTop:'1px solid #1C1C34' }}>
        <p className="text-xs uppercase tracking-widest px-1" style={{ color:'#3C3C60' }}>Documents</p>

        <button onClick={() => fileRef.current?.click()} disabled={uploading}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs transition-all"
          style={{
            background:'rgba(44,44,80,0.25)',
            border:'1px dashed rgba(44,44,80,0.8)',
            color: uploading ? '#3C3C60' : '#4C4C78',
            opacity: uploading ? 0.6 : 1,
          }}>
          <Upload size={12}/> Upload PDF
        </button>
        <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={handleUpload}/>

        <AnimatePresence>
          {uploadMsg && (
            <motion.div initial={{ opacity:0, height:0 }} animate={{ opacity:1, height:'auto' }} exit={{ opacity:0, height:0 }}
              className="overflow-hidden text-xs px-3 py-2 rounded-lg"
              style={{
                background: uploadMsg.includes('⚠️') ? 'rgba(240,192,64,0.08)' : 'rgba(32,212,160,0.08)',
                color:      uploadMsg.includes('⚠️') ? '#F0C040' : '#20D4A0',
              }}>
              {uploadMsg}
            </motion.div>
          )}
        </AnimatePresence>

        <div className="space-y-1 max-h-32 overflow-y-auto scrollbar-hide">
          {/* Show processing file in the document list */}
          <AnimatePresence>
            {uploading && uploadingFile && (
              <motion.div initial={{ opacity:0, height:0 }} animate={{ opacity:1, height:'auto' }} exit={{ opacity:0, height:0 }}
                className="flex items-center gap-2 px-2 py-1.5 rounded-lg overflow-hidden"
                style={{ background:'rgba(112,96,255,0.08)', border:'1px solid rgba(112,96,255,0.15)' }}>
                <motion.div
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                  style={{ width: 14, height: 14, border: '2px solid #7060FF', borderTopColor: 'transparent', borderRadius: '50%', flexShrink: 0 }}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs truncate" style={{ color:'#A78BFA' }}>{uploadingFile}</p>
                  <p className="text-xs" style={{ color:'#7060FF' }}>Processing…</p>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {documents.map((d, i) => (
            <div key={d.hash || i} className="flex items-center gap-2 px-2 py-1.5 rounded-lg group"
              style={{ background:'rgba(28,28,52,0.6)' }}>
              <span className="text-sm">{BADGES[d.language] || '📄'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-xs truncate" style={{ color:'#B0B0D0' }}>{d.file_name}</p>
                <p className="text-xs" style={{ color:'#3C3C60' }}>{d.chunks} chunks</p>
              </div>
              <button
                onClick={() => handleDeleteDoc(d.hash)}
                className="opacity-0 group-hover:opacity-100 p-1 rounded-lg transition-all hover:text-red-400"
                style={{ color:'#4C4C78' }}
                title="Remove document">
                <Trash2 size={11}/>
              </button>
            </div>
          ))}
          {documents.length === 0 && !uploading && (
            <p className="text-xs px-1" style={{ color:'#3C3C60' }}>No documents indexed</p>
          )}
        </div>
      </div>
    </div>
  )
}
