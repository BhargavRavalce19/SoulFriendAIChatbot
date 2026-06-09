import { useEffect, useState, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Menu, X, PanelRightOpen, PanelRightClose, PanelLeftOpen, PanelLeftClose, Loader2 } from 'lucide-react'
import Sidebar        from '../components/Sidebar.jsx'
import ChatPanel      from '../components/ChatPanel.jsx'
import AvatarPanel    from '../components/AvatarPanel.jsx'
import CommunityPage  from './CommunityPage.jsx'
import ProfilePage    from './ProfilePage.jsx'
import { useStore }   from '../store/index.js'
import { useSocket }  from '../hooks/useSocket.js'
import { api }        from '../utils/api.js'

export default function MainApp() {
  const {
    user, sessions, setSessions, currentSid, setCurrentSid,
    setMessages, showAvatar, setShowAvatar, sidebarOpen, setSidebarOpen,
    ttsAudio, setTtsAudio, isSpeaking, setIsSpeaking, ttsOn,
    currentPage, viewingProfile, setViewingProfile,
  } = useStore()

  /* ── Global TTS audio player (works even when avatar panel is hidden) ── */
  const globalAudioRef = useRef(null)

  useEffect(() => {
    if (!ttsAudio || !globalAudioRef.current) return
    // Only play here if avatar panel is NOT shown (AvatarPanel handles its own playback)
    if (showAvatar) return
    if (!ttsOn) { setTtsAudio(null); return }

    const audio = globalAudioRef.current
    audio.src = `data:audio/mp3;base64,${ttsAudio}`
    audio.onended = () => setIsSpeaking(false)
    audio.onerror = () => setIsSpeaking(false)
    audio.play().catch(() => setIsSpeaking(false))
    setIsSpeaking(true)
    setTtsAudio(null)

    return () => { audio.onended = null; audio.onerror = null }
  }, [ttsAudio])

  /* Expose global stop function */
  useEffect(() => {
    const prev = window.__sfStopPlayback
    window.__sfStopPlayback = () => {
      if (globalAudioRef.current) {
        globalAudioRef.current.pause()
        globalAudioRef.current.currentTime = 0
        globalAudioRef.current.src = ''
      }
      setIsSpeaking(false)
      prev?.()
    }
    return () => { window.__sfStopPlayback = prev }
  }, [])

  /* Initialise WebSocket ONCE here — pass sendChat/sendAudio down as props */
  const { sendChat, sendAudio } = useSocket()

  const [loadingMsgs, setLoadingMsgs] = useState(false)

  /* Load sessions once */
  useEffect(() => {
    if (!user) return
    api.sessions(user.username)
      .then(r => setSessions(r.sessions || []))
      .catch(() => {})
  }, [user])

  /* Load messages when session changes — but NOT during active streaming */
  const statusRef = useRef('idle')
  statusRef.current = useStore.getState().status

  useEffect(() => {
    if (!currentSid) { setMessages([]); return }
    const busy = ['thinking', 'transcribing', 'speaking', 'avatar'].includes(statusRef.current)
    if (busy) return

    setLoadingMsgs(true)
    api.messages(currentSid)
      .then(r => {
        const msgs = (r.messages || []).map((m, i) => ({
          id: i, role: m.role, content: m.content,
          lang: m.language, refused: m.refused,
        }))
        setMessages(msgs)
      })
      .catch(() => setMessages([]))
      .finally(() => setLoadingMsgs(false))
  }, [currentSid])

  function handleNewChat() { setCurrentSid(null); setMessages([]) }
  function handleSelect(id) { setCurrentSid(id) }

  const isCommunity = currentPage === 'community'

  return (
    <div className="flex h-screen overflow-hidden" style={{ background:'#080810' }}>

      {/* ── Sidebar ── */}
      <AnimatePresence>
        {sidebarOpen && (
          <>
            {/* Mobile backdrop */}
            <motion.div className="fixed inset-0 z-20 lg:hidden"
              style={{ background:'rgba(0,0,0,0.6)' }}
              initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
              onClick={() => setSidebarOpen(false)}/>

            <motion.aside
              initial={{ x:-264 }} animate={{ x:0 }} exit={{ x:-264 }}
              transition={{ type:'spring', damping:28, stiffness:260 }}
              className="fixed lg:relative z-30 lg:z-auto h-full shrink-0"
              style={{ width:264 }}>
              <Sidebar onNewChat={handleNewChat} onSelectSession={handleSelect}/>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ── Main column ── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        {/* Mobile topbar */}
        <div className="flex items-center gap-3 px-4 py-3 lg:hidden shrink-0"
          style={{ borderBottom:'1px solid #1C1C34' }}>
          <button onClick={() => setSidebarOpen(v => !v)} className="btn-ghost p-2 rounded-xl">
            {sidebarOpen ? <X size={16}/> : <Menu size={16}/>}
          </button>
          <span className="font-display text-xs tracking-widest text-gradient">SoulFriend</span>
        </div>

        {/* ── Page content (Community OR Chat+Avatar) ── */}
        <div className="flex-1 overflow-hidden">
          <AnimatePresence mode="wait">
            {isCommunity ? (

              /* ── Community Page ── */
              <motion.div key="community"
                initial={{ opacity:0, x:20 }} animate={{ opacity:1, x:0 }}
                exit={{ opacity:0, x:20 }}
                transition={{ duration:.22, ease:[.22,1,.36,1] }}
                className="h-full">
                <CommunityPage />
              </motion.div>

            ) : (

              /* ── Chat + Avatar ── */
              <motion.div key="chat"
                initial={{ opacity:0, x:-20 }} animate={{ opacity:1, x:0 }}
                exit={{ opacity:0, x:-20 }}
                transition={{ duration:.22, ease:[.22,1,.36,1] }}
                className="h-full flex overflow-hidden">

                {/* Chat area */}
                <div className="flex-1 flex flex-col overflow-hidden">
                  {loadingMsgs ? (
                    <div className="flex-1 flex items-center justify-center gap-3">
                      <Loader2 size={20} className="animate-spin" style={{ color:'#7060FF' }}/>
                      <span className="text-sm" style={{ color:'#3C3C60' }}>Loading conversation…</span>
                    </div>
                  ) : (
                    <ChatPanel sendChat={sendChat}/>
                  )}
                </div>

                {/* Avatar panel (right) */}
                <AnimatePresence>
                  {showAvatar && (
                    <motion.div
                      initial={{ width:0, opacity:0 }} animate={{ width:300, opacity:1 }}
                      exit={{ width:0, opacity:0 }}
                      transition={{ type:'spring', damping:28, stiffness:220 }}
                      className="hidden lg:flex flex-col shrink-0 overflow-hidden"
                      style={{ borderLeft:'1px solid #1C1C34', background:'#0E0E1A' }}>
                      <AvatarPanel/>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Global TTS audio (plays when avatar panel is hidden) */}
      <audio ref={globalAudioRef} style={{ display:'none' }}/>

      {/* ── Desktop floating sidebar toggle (top-left, when sidebar is closed) ── */}
      {!sidebarOpen && (
        <div className="hidden lg:flex absolute left-4 top-4 z-40">
          <button onClick={() => setSidebarOpen(true)}
            className="btn-ghost p-2 rounded-xl"
            title="Show sidebar"
            style={{ background:'rgba(14,14,26,0.9)', border:'1px solid rgba(44,44,80,0.7)' }}>
            <PanelLeftOpen size={15}/>
          </button>
        </div>
      )}

      {/* ── Profile overlay (appears over everything) ── */}
      <AnimatePresence>
        {viewingProfile && (
          <ProfilePage
            key={viewingProfile}
            username={viewingProfile}
            onClose={() => setViewingProfile(null)}
          />
        )}
      </AnimatePresence>

      {/* ── Desktop floating controls (top-right) — hidden in community mode ── */}
      {!isCommunity && (
        <div className="hidden lg:flex flex-col gap-2 absolute right-4 top-4 z-40">
          <button onClick={() => setSidebarOpen(!sidebarOpen)}
            className="btn-ghost p-2 rounded-xl"
            title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
            style={{ color: sidebarOpen ? '#7060FF' : undefined, background: sidebarOpen ? 'rgba(112,96,255,0.1)' : undefined }}>
            {sidebarOpen ? <PanelLeftClose size={15}/> : <PanelLeftOpen size={15}/>}
          </button>
          <button onClick={() => {
              const next = !showAvatar
              setShowAvatar(next)
              if (!next && window.__sfStopPlayback) window.__sfStopPlayback()
            }}
            className="btn-ghost p-2 rounded-xl"
            title="Toggle avatar"
            style={{ color: showAvatar ? '#7060FF' : undefined, background: showAvatar ? 'rgba(112,96,255,0.1)' : undefined }}>
            {showAvatar ? <PanelRightClose size={15}/> : <PanelRightOpen size={15}/>}
          </button>
        </div>
      )}
    </div>
  )
}
