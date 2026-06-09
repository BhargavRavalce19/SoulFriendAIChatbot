import { useState, useRef, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Mic, MicOff, ChevronDown, BookOpen, Loader2, AlertCircle, Volume2 } from 'lucide-react'
import { useStore } from '../store/index.js'
import FreeVoiceModal from './FreeVoiceModal.jsx'
import UserAvatar from './UserAvatar.jsx'

/* ── Language badge map ── */
const LANG_BADGE = { hindi:'🇮🇳 Hindi', gujarati:'🪔 Gujarati', english:'🌐 English', mixed:'🌐 Mixed' }

/* ── Single message bubble ── */
function Bubble({ msg, isLast }) {
  const lastSources = useStore(s => s.lastSources)
  const [open, setOpen] = useState(false)
  const isUser    = msg.role === 'user'
  const streaming = msg.streaming && !msg.content

  return (
    <motion.div initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }} transition={{ duration:.22 }}
      className={`flex items-end gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>

      {/* Avatar icon */}
      {isUser ? (
        <UserAvatar username={useStore.getState().user?.username} size={28} />
      ) : (
        <div className="shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-sm select-none"
          style={{
            background: 'rgba(112,96,255,0.1)',
            border: '1px solid rgba(112,96,255,0.2)',
            fontSize: 16,
            color: 'white',
            fontWeight: 700,
          }}>
          🙏
        </div>
      )}

      <div className={`flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`} style={{ maxWidth:'82%' }}>

        {/* Bubble */}
        <div className={isUser ? 'bubble-user' : 'bubble-ai'}>
          {streaming ? (
            <div className="flex items-center gap-2" style={{ color:'#4C4C78' }}>
              <Loader2 size={13} className="animate-spin" style={{ color:'#7060FF' }}/>
              Reflecting on your question…
            </div>
          ) : (
            <span className={isLast && !isUser && msg.streaming !== false ? 'cursor-blink' : ''}
              style={{ whiteSpace: 'pre-wrap' }}>
              {msg.content}
            </span>
          )}
        </div>

        {/* Language badge */}
        {!isUser && msg.lang && (
          <span className="text-xs px-2 py-0.5 rounded-full select-none"
            style={{ background:'rgba(112,96,255,0.08)', color:'#4C4C78', fontSize:10 }}>
            {LANG_BADGE[msg.lang] || msg.lang}
          </span>
        )}

        {/* Sources */}
        {!isUser && isLast && lastSources.length > 0 && msg.content && !msg.streaming && (
          <div className="w-full mt-0.5">
            <button onClick={() => setOpen(o => !o)}
              className="flex items-center gap-1.5 text-xs transition-colors"
              style={{ color:'#7060FF' }}>
              <BookOpen size={11}/>
              {lastSources.length} source{lastSources.length > 1 ? 's' : ''}
              <ChevronDown size={11} className={`transition-transform ${open ? 'rotate-180' : ''}`}/>
            </button>
            <AnimatePresence>
              {open && (
                <motion.div initial={{ opacity:0, height:0 }} animate={{ opacity:1, height:'auto' }}
                  exit={{ opacity:0, height:0 }} className="mt-2 space-y-2 overflow-hidden">
                  {lastSources.map((src, i) => (
                    <div key={i} className="rounded-xl p-3 text-xs space-y-1.5"
                      style={{ background:'rgba(28,28,52,0.7)', border:'1px solid rgba(44,44,80,0.6)' }}>
                      <p className="font-medium flex items-center gap-1.5" style={{ color:'#B0B0D0' }}>
                        <span>{src.badge}</span><span>{src.label}</span>
                      </p>
                      <p style={{ color:'#4C4C78', lineHeight:1.6 }}>{src.preview}</p>
                    </div>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </motion.div>
  )
}

/* ── Status bar ── */
function StatusBar() {
  const status = useStore(s => s.status)
  const MAP = {
    thinking:     { text:'Thinking…',         color:'#F0C040' },
    transcribing: { text:'Transcribing voice…',color:'#FF9020' },
    speaking:     { text:'Generating audio…', color:'#7060FF' },
    avatar:       { text:'Rendering avatar…', color:'#9333EA' },
  }
  const info = MAP[status]
  if (!info) return null
  return (
    <motion.div initial={{ opacity:0, y:4 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:4 }}
      className="flex items-center gap-2 px-4 py-1.5 text-xs" style={{ color:info.color }}>
      <motion.div className="w-1.5 h-1.5 rounded-full" style={{ background:info.color }}
        animate={{ opacity:[1,.2,1] }} transition={{ duration:.7, repeat:Infinity }}/>
      {info.text}
    </motion.div>
  )
}

/* ── Mic button (uses browser SpeechRecognition for accurate local transcription) ── */
function MicBtn({ onTranscript }) {
  const [active, setActive] = useState(false)
  const [secs, setSecs] = useState(0)
  const timer = useRef(null)
  const recRef = useRef(null)
  const transcriptRef = useRef('')

  function toggle() {
    if (active) {
      clearInterval(timer.current); setSecs(0)
      try { recRef.current?.stop() } catch {}
      setActive(false)
    } else {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition
      if (!SR) { onTranscript?.(''); return }
      const r = new SR()
      r.continuous = true
      r.interimResults = true
      r.lang = 'hi-IN' // supports Hindi, English, and mixed; Gujarati via fallback
      transcriptRef.current = ''

      r.onresult = (e) => {
        let text = ''
        for (let i = 0; i < e.results.length; i++) {
          text += e.results[i][0].transcript
        }
        transcriptRef.current = text
        onTranscript?.(text)
      }
      r.onerror = (e) => {
        if (e.error !== 'no-speech') console.warn('[MicBtn] error:', e.error)
      }
      r.onend = () => {
        clearInterval(timer.current); setSecs(0); setActive(false)
      }

      recRef.current = r
      r.start()
      setActive(true)
      setSecs(0)
      timer.current = setInterval(() => setSecs(s => s+1), 1000)
    }
  }

  useEffect(() => () => {
    clearInterval(timer.current)
    try { recRef.current?.stop() } catch {}
  }, [])

  return (
    <div className="relative">
      <motion.button whileTap={{ scale:.92 }} onClick={toggle}
        className="w-10 h-10 rounded-xl flex items-center justify-center transition-all"
        style={{
          background: active ? 'linear-gradient(135deg,#DC2626,#B91C1C)' : 'rgba(44,44,80,0.5)',
          border:     active ? '1px solid rgba(220,38,38,0.5)' : '1px solid rgba(44,44,80,0.8)',
          color:      active ? '#fff' : '#7070A0',
        }} title={active ? 'Stop' : 'Voice input'}>
        {active ? <MicOff size={15}/> : <Mic size={15}/>}
        {active && (
          <motion.div className="absolute inset-0 rounded-xl"
            style={{ border:'2px solid rgba(220,38,38,0.4)' }}
            animate={{ scale:[1,1.5], opacity:[0.5,0] }}
            transition={{ duration:.9, repeat:Infinity }}/>
        )}
      </motion.button>
      {active && secs > 0 && (
        <div className="absolute -top-5 left-1/2 -translate-x-1/2 text-xs whitespace-nowrap"
          style={{ color:'#DC2626' }}>{secs}s</div>
      )}
    </div>
  )
}

/* ── Empty state ── */
function Empty({ onExampleClick }) {
  const examples = [
    'I feel very lonely and lost in life',
    'मुझे क्रोध पर काबू कैसे पाएं?',
    'How to deal with failure?',
    'મારા મનમાં ઘણી ચિંતા છે, શું કરું?',
  ]
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-8 text-center">
      <motion.div animate={{ y:[0,-10,0] }} transition={{ duration:4, repeat:Infinity, ease:'easeInOut' }}
        className="text-6xl mb-5 select-none">🙏</motion.div>
      <h2 className="font-display text-xl mb-2 text-gradient">Namaste</h2>
      <p className="text-sm mb-8 max-w-xs leading-relaxed" style={{ color:'#4C4C78' }}>
        Share your life problems and receive guidance from sacred scriptures
      </p>
      <div className="w-full max-w-sm space-y-2">
        <p className="text-xs uppercase tracking-widest mb-3" style={{ color:'#3C3C60' }}>Try asking</p>
        {examples.map((q, i) => (
          <motion.button key={i} initial={{ opacity:0, x:-8 }} animate={{ opacity:1, x:0 }} transition={{ delay:i*.08 }}
            onClick={() => onExampleClick(q)}
            className="w-full px-4 py-2.5 rounded-xl text-sm text-left cursor-pointer hover:border-[rgba(112,96,255,0.4)] transition-all"
            style={{ background:'rgba(28,28,52,0.5)', border:'1px solid rgba(44,44,80,0.5)', color:'#7070A0' }}>
            "{q}"
          </motion.button>
        ))}
      </div>
    </div>
  )
}

/* ── MAIN ── */
export default function ChatPanel({ sendChat }) {
  const { messages, status, ttsOn, setTtsOn } = useStore()
  const [input, setInput] = useState('')
  const [wsErr, setWsErr] = useState('')
  const [showRealtime, setShowRealtime] = useState(false)
  const bottomRef         = useRef(null)
  const taRef             = useRef(null)

  /* Auto-scroll */
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior:'smooth' }) }, [messages])

  /* Transcription events from socket */
  useEffect(() => {
    const onT = e => { setInput(e.detail.text); taRef.current?.focus() }
    const onE = e => { setWsErr(e.detail); setTimeout(() => setWsErr(''), 6000) }
    window.addEventListener('sf:transcript', onT)
    window.addEventListener('sf:error',      onE)
    return () => { window.removeEventListener('sf:transcript',onT); window.removeEventListener('sf:error',onE) }
  }, [])

  const send = useCallback(() => {
    const q = input.trim()
    if (!q || status === 'thinking') return
    setInput('')
    if (taRef.current) taRef.current.style.height = 'auto'
    sendChat(q)
  }, [input, status, sendChat])

  const onKey = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }

  // Only block input during thinking/transcribing (waiting for text response)
  // Do NOT block during speaking/avatar — the text answer is already shown
  const busy = ['thinking','transcribing'].includes(status)
  const showStatusBar = ['thinking','transcribing','speaking','avatar'].includes(status)

  const handleExampleClick = (q) => {
    if (busy) return
    sendChat(q)
  }

  return (
    <div className="flex flex-col h-full" style={{ background:'#080810' }}>

      {/* Realtime voice modal */}
      <AnimatePresence>
        {showRealtime && <FreeVoiceModal onClose={() => setShowRealtime(false)} />}
      </AnimatePresence>

      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3.5 shrink-0"
        style={{ borderBottom:'1px solid #1C1C34' }}>
        <div>
          <h1 className="font-display text-sm font-bold tracking-widest text-gradient">SoulFriend</h1>
          <p className="text-xs mt-0.5" style={{ color:'#3C3C60' }}>Sacred scripture guidance • Hindi · Gujarati · English</p>
        </div>
        <div className="flex items-center gap-2">
          {/* Real-time voice button */}
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={() => setShowRealtime(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
            style={{
              background: 'linear-gradient(135deg, rgba(112,96,255,0.15), rgba(147,51,234,0.15))',
              color: '#A78BFA',
              border: '1px solid rgba(112,96,255,0.35)',
            }}
            title="Real-time voice mode (Claude/Gemini style)"
          >
            <Mic size={12} /> Live Voice
          </motion.button>
          {/* TTS toggle */}
          <button onClick={() => {
              const newState = !ttsOn
              setTtsOn(newState)
              if (!newState && window.__sfStopPlayback) window.__sfStopPlayback()
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium transition-all"
            style={{
              background: ttsOn ? 'rgba(32,212,160,0.1)' : 'rgba(44,44,80,0.3)',
              color:      ttsOn ? '#20D4A0' : '#4C4C78',
              border:     ttsOn ? '1px solid rgba(32,212,160,0.25)' : '1px solid rgba(44,44,80,0.6)',
            }}>
            <Volume2 size={12}/> {ttsOn ? 'Voice on' : 'Voice off'}
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        {messages.length === 0 ? (
          <Empty onExampleClick={handleExampleClick}/>
        ) : (
          <>
            {messages.map((m, i) => (
              <Bubble key={m.id ?? i} msg={m} isLast={i === messages.length - 1}/>
            ))}
          </>
        )}
        <div ref={bottomRef}/>
      </div>

      {/* Pipeline status */}
      <AnimatePresence>
        {showStatusBar && <div className="px-5"><StatusBar/></div>}
      </AnimatePresence>

      {/* Error */}
      <AnimatePresence>
        {wsErr && (
          <motion.div initial={{ opacity:0, y:6 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:6 }}
            className="mx-5 mb-2 flex items-center gap-2 px-3 py-2 rounded-xl text-xs"
            style={{ background:'rgba(220,38,38,0.08)', color:'#F87171', border:'1px solid rgba(220,38,38,0.18)' }}>
            <AlertCircle size={13}/> {wsErr}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Input row */}
      <div className="px-4 pb-4 pt-2 shrink-0" style={{ borderTop:'1px solid #1C1C34' }}>
        <div className="flex items-end gap-2">
          <textarea ref={taRef} value={input} onChange={e => setInput(e.target.value)}
            onKeyDown={onKey} disabled={busy} rows={1} placeholder="Share your life problem or spiritual question…"
            className="sf-input flex-1 resize-none leading-relaxed py-3"
            style={{ minHeight:46, maxHeight:120, overflow: input.split('\n').length > 3 ? 'auto' : 'hidden' }}
            onInput={e => { e.target.style.height='auto'; e.target.style.height = Math.min(e.target.scrollHeight,120)+'px' }}/>
          <MicBtn onTranscript={(text) => { setInput(text); taRef.current?.focus() }}/>
          <motion.button onClick={send} disabled={!input.trim() || busy}
            whileTap={{ scale:.92 }}
            className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-all"
            style={{
              background: input.trim() && !busy ? 'linear-gradient(135deg,#7060FF,#9333EA)' : 'rgba(44,44,80,0.4)',
              border:     '1px solid rgba(44,44,80,0.8)',
              color:      input.trim() && !busy ? '#fff' : '#4C4C78',
            }}>
            {busy ? <Loader2 size={14} className="animate-spin"/> : <Send size={14}/>}
          </motion.button>
        </div>
        <p className="text-center mt-2" style={{ color:'#2C2C50', fontSize:10 }}>
          English · हिंदी · ગુજરાતી — Powered by Groq + RAG
        </p>
      </div>
    </div>
  )
}
