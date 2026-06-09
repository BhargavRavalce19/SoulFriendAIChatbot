/**
 * FreeVoiceModal.jsx — Real-time voice mode UI (100% free)
 *
 * Uses Browser SpeechRecognition + Groq streaming + Browser SpeechSynthesis
 * Achieves ~300-500ms latency — feels real-time
 */

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, AlertCircle, Mic, Volume2 } from 'lucide-react'
import { useFreeVoice } from '../hooks/useFreeVoice.js'
import { useStore } from '../store/index.js'
import DoodleBg from './DoodleBg.jsx'

/* ── Animated Orb ───────────────────────────────────────────────── */
function VoiceOrb({ state }) {
  // state: 'idle' | 'listening' | 'thinking' | 'speaking'
  const canvasRef = useRef(null)
  const rafRef    = useRef(null)
  const tRef      = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const S = 240
    canvas.width = canvas.height = S
    const cx = S / 2, cy = S / 2

    function draw() {
      tRef.current += 0.025
      const t = tRef.current
      ctx.clearRect(0, 0, S, S)

      const baseR = 72

      // ── Outer pulse rings ───────────────────────────────────────
      const rings = state === 'speaking' ? 5 : state === 'listening' ? 3 : 2
      const ringAmp = state === 'speaking' ? 22 : state === 'listening' ? 12 : 5

      for (let i = 0; i < rings; i++) {
        const phase = t * (0.5 + i * 0.18) + i * 1.2
        const r   = baseR + ringAmp * Math.sin(phase) + i * 10
        const a   = (0.07 - i * 0.012) * (state === 'speaking' ? 2.5 : state === 'listening' ? 1.8 : 1)

        const g = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r)
        if (state === 'speaking') {
          g.addColorStop(0, `rgba(168, 85, 247, ${a})`)
          g.addColorStop(1, `rgba(109, 40, 217, 0)`)
        } else if (state === 'listening') {
          g.addColorStop(0, `rgba(99, 102, 241, ${a})`)
          g.addColorStop(1, `rgba(79, 70, 229, 0)`)
        } else if (state === 'thinking') {
          g.addColorStop(0, `rgba(245, 158, 11, ${a})`)
          g.addColorStop(1, `rgba(217, 119, 6, 0)`)
        } else {
          g.addColorStop(0, `rgba(55, 48, 163, ${a * 0.6})`)
          g.addColorStop(1, 'rgba(55,48,163,0)')
        }
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fillStyle = g
        ctx.fill()
      }

      // ── Ripple waves when speaking ──────────────────────────────
      if (state === 'speaking') {
        for (let w = 0; w < 3; w++) {
          const progress = ((t * 0.7 + w * 0.33) % 1)
          const wr = baseR + progress * 70
          const wa = (1 - progress) * 0.4
          ctx.beginPath()
          ctx.arc(cx, cy, wr, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(192, 132, 252, ${wa})`
          ctx.lineWidth = 1.5
          ctx.stroke()
        }
      }

      // ── Core orb ────────────────────────────────────────────────
      const wobble = state === 'speaking'
        ? baseR + 5 * Math.sin(t * 3.5)
        : state === 'listening'
          ? baseR + 3 * Math.sin(t * 2)
          : baseR

      const cg = ctx.createRadialGradient(cx - 14, cy - 14, 6, cx, cy, wobble)
      if (state === 'speaking') {
        cg.addColorStop(0, '#E879F9')
        cg.addColorStop(0.45, '#A855F7')
        cg.addColorStop(1, '#6D28D9')
      } else if (state === 'listening') {
        cg.addColorStop(0, '#818CF8')
        cg.addColorStop(0.45, '#6366F1')
        cg.addColorStop(1, '#4338CA')
      } else if (state === 'thinking') {
        cg.addColorStop(0, '#FDE68A')
        cg.addColorStop(0.45, '#F59E0B')
        cg.addColorStop(1, '#B45309')
      } else {
        cg.addColorStop(0, '#4C4C80')
        cg.addColorStop(0.45, '#2C2C60')
        cg.addColorStop(1, '#1C1C40')
      }

      ctx.beginPath()
      ctx.arc(cx, cy, wobble, 0, Math.PI * 2)
      ctx.fillStyle = cg
      ctx.fill()

      // ── Emoji center ────────────────────────────────────────────
      ctx.font = '30px serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const emoji = state === 'speaking' ? '🙏' : state === 'thinking' ? '💭' : '🎙️'
      ctx.fillText(emoji, cx, cy)

      rafRef.current = requestAnimationFrame(draw)
    }

    draw()
    return () => cancelAnimationFrame(rafRef.current)
  }, [state])

  return <canvas ref={canvasRef} style={{ width: 240, height: 240 }} />
}

/* ── Waveform bars (listening indicator) ────────────────────────── */
function WaveBars({ active }) {
  const bars = 5
  return (
    <div style={{ display: 'flex', gap: 4, alignItems: 'center', height: 24 }}>
      {Array.from({ length: bars }, (_, i) => (
        <motion.div
          key={i}
          style={{ width: 3, borderRadius: 2, background: '#6366F1' }}
          animate={active
            ? { height: [4, 18, 6, 20, 4], opacity: [0.5, 1, 0.6, 1, 0.5] }
            : { height: 4, opacity: 0.3 }
          }
          transition={active ? {
            duration: 0.8,
            repeat: Infinity,
            delay: i * 0.12,
            ease: 'easeInOut',
          } : {}}
        />
      ))}
    </div>
  )
}

/* ── Main Modal ─────────────────────────────────────────────────── */
const LANG_OPTIONS = [
  { code: 'hi-IN', label: 'हिंदी', flag: '🇮🇳' },
  { code: 'en-US', label: 'English', flag: '🌐' },
  { code: 'gu-IN', label: 'ગુજરાતી', flag: '🪔' },
]

export default function FreeVoiceModal({ onClose }) {
  const user = useStore(s => s.user)
  const [orbState, setOrbState] = useState('idle')
  const [history, setHistory]   = useState([]) // [{role, text}]
  const [userText, setUserText] = useState('')
  const [aiText,   setAIText]   = useState('')
  const [voiceLang, setVoiceLang] = useState('hi-IN')

  const {
    isActive, isListening, isSpeaking, error, supported,
    liveTranscript, aiLive,
    start, stop, stopSpeaking,
  } = useFreeVoice({
    lang: voiceLang,
    onStatusChange: (s) => {
      setOrbState(s === 'idle' ? 'idle' : s)
    },
    onTranscript: (text) => {
      setUserText(text)
      setHistory(h => [...h.slice(-8), { role: 'user', text }])
    },
    onAIWord: () => {},
  })

  // Sync aiLive into history when done
  useEffect(() => {
    if (!isSpeaking && aiLive && !isListening) {
      setHistory(h => {
        const last = h[h.length - 1]
        if (last?.role === 'ai' && last.text === aiLive) return h
        return [...h.slice(-8), { role: 'ai', text: aiLive }]
      })
    }
  }, [isSpeaking, aiLive, isListening])

  // Auto-start
  useEffect(() => {
    // Small delay to let modal animate in
    const t = setTimeout(() => start(), 400)
    return () => { clearTimeout(t); stop() }
  }, [])

  // Prevent body scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  const statusLabel = {
    idle:      'Tap orb to start',
    connecting:'Connecting…',
    listening: 'Listening…',
    thinking:  'Thinking…',
    speaking:  'Speaking…',
    error:     'Error',
  }[orbState] ?? 'Ready'

  const statusColor = {
    idle:      '#3C3C78',
    listening: '#6366F1',
    thinking:  '#F59E0B',
    speaking:  '#A855F7',
    error:     '#EF4444',
  }[orbState] ?? '#6366F1'

  // Show last user + AI text
  const showUserText = liveTranscript || userText
  const showAIText   = aiLive || (history.filter(h => h.role === 'ai').at(-1)?.text)

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        background: 'rgba(4, 4, 20, 0.97)',
        backdropFilter: 'blur(24px)',
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', justifyContent: 'center',
      }}
      // Tap to interrupt AI
      onClick={() => { if (isSpeaking) stopSpeaking() }}
    >
      <DoodleBg opacity={0.08} seed={77} density={60} />

      {/* Top bar */}
      <div style={{
        position: 'absolute', top: 0, left: 0, right: 0,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '18px 20px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{
            width: 8, height: 8, borderRadius: '50%',
            background: isActive ? '#22C55E' : '#4C4C78',
            boxShadow: isActive ? '0 0 8px #22C55E' : 'none',
          }} />
          <span style={{ fontSize: 11, letterSpacing: '0.12em', color: '#4C4C78', fontWeight: 600 }}>
            SOULFRIEND LIVE
          </span>
          <span style={{
            fontSize: 10, padding: '2px 8px', borderRadius: 999,
            background: 'rgba(34,197,94,0.1)', color: '#22C55E',
            border: '1px solid rgba(34,197,94,0.2)',
          }}>
            FREE
          </span>
        </div>

        <button
          onClick={(e) => { e.stopPropagation(); stop(); onClose() }}
          style={{
            width: 36, height: 36, borderRadius: '50%',
            background: 'rgba(44,44,80,0.6)',
            border: '1px solid rgba(255,255,255,0.08)',
            color: '#7070A0', cursor: 'pointer',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}
        >
          <X size={16} />
        </button>
      </div>

      {/* Orb */}
      <motion.div
        animate={orbState === 'idle' ? {} : { scale: [1, 1.02, 1] }}
        transition={{ duration: 2, repeat: Infinity }}
        style={{ cursor: isSpeaking ? 'pointer' : 'default' }}
        title={isSpeaking ? 'Tap to interrupt' : ''}
      >
        <VoiceOrb state={orbState} />
      </motion.div>

      {/* Status pill */}
      <motion.div
        key={orbState}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 18px', borderRadius: 999,
          background: 'rgba(20,20,48,0.9)',
          border: `1px solid ${statusColor}28`,
          marginTop: 8, marginBottom: 28,
        }}
      >
        {orbState === 'listening' && <WaveBars active={true} />}
        {orbState !== 'listening' && (
          <motion.div
            style={{ width: 6, height: 6, borderRadius: '50%', background: statusColor }}
            animate={['thinking','speaking'].includes(orbState)
              ? { opacity: [1, 0.3, 1] } : {}}
            transition={{ duration: 0.7, repeat: Infinity }}
          />
        )}
        <span style={{ fontSize: 13, color: statusColor, fontWeight: 500 }}>
          {statusLabel}
        </span>
      </motion.div>

      {/* Transcript area */}
      <div style={{
        width: '90%', maxWidth: 400, minHeight: 110,
        display: 'flex', flexDirection: 'column',
        alignItems: 'center', gap: 16, textAlign: 'center',
      }}>
        <AnimatePresence mode="popLayout">

          {/* User speech */}
          {showUserText && (
            <motion.div key="user"
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
              <span style={{ fontSize: 10, color: '#6366F1', fontWeight: 700, letterSpacing: '0.1em' }}>
                YOU
              </span>
              <p style={{ fontSize: 15, color: '#C7D2FE', lineHeight: 1.6, maxWidth: 360 }}>
                {showUserText}
                {(orbState === 'listening' && liveTranscript) && (
                  <span style={{ opacity: 0.5 }}>▋</span>
                )}
              </p>
            </motion.div>
          )}

          {/* AI speech */}
          {showAIText && (
            <motion.div key="ai"
              initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'center' }}>
              <span style={{ fontSize: 10, color: '#A855F7', fontWeight: 700, letterSpacing: '0.1em' }}>
                SOULFRIEND
              </span>
              <p style={{ fontSize: 15, color: '#E9D5FF', lineHeight: 1.6, maxWidth: 360 }}>
                {showAIText}
                {isSpeaking && <span style={{ color: '#A855F7', opacity: 0.7 }}>▋</span>}
              </p>
            </motion.div>
          )}

        </AnimatePresence>
      </div>

      {/* Error */}
      {(error || !supported) && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            position: 'absolute', bottom: 90,
            display: 'flex', alignItems: 'flex-start', gap: 10,
            padding: '12px 16px', borderRadius: 12, maxWidth: 340,
            background: 'rgba(220,38,38,0.1)',
            border: '1px solid rgba(220,38,38,0.25)',
            color: '#FCA5A5', fontSize: 13, lineHeight: 1.5,
          }}
        >
          <AlertCircle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            {!supported
              ? 'Voice recognition requires Chrome or Edge browser. Firefox is not supported.'
              : error}
          </span>
        </motion.div>
      )}

      {/* Language selector */}
      <div style={{
        position: 'absolute', bottom: 70,
        display: 'flex', gap: 8, alignItems: 'center',
      }}>
        {LANG_OPTIONS.map(l => (
          <button key={l.code}
            onClick={(e) => { e.stopPropagation(); setVoiceLang(l.code) }}
            style={{
              padding: '5px 14px', borderRadius: 999, fontSize: 12, fontWeight: 500,
              cursor: 'pointer', transition: 'all 0.2s',
              background: voiceLang === l.code ? 'rgba(99,102,241,0.2)' : 'rgba(20,20,48,0.6)',
              color: voiceLang === l.code ? '#A78BFA' : '#4C4C78',
              border: voiceLang === l.code ? '1px solid rgba(99,102,241,0.4)' : '1px solid rgba(44,44,80,0.5)',
            }}>
            {l.flag} {l.label}
          </button>
        ))}
      </div>

      {/* Bottom hints */}
      <div style={{
        position: 'absolute', bottom: 28,
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
      }}>
        {isSpeaking && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            style={{ fontSize: 11, color: '#6D28D9' }}>
            Tap anywhere to interrupt
          </motion.p>
        )}
        {orbState === 'listening' && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            style={{ fontSize: 11, color: '#3C3C78' }}>
            Speak naturally — select your language above
          </motion.p>
        )}
        <p style={{ fontSize: 10, color: '#2C2C58', letterSpacing: '0.05em' }}>
          Powered by Groq + Browser Speech · 100% Free
        </p>
      </div>

    </motion.div>
  )
}
