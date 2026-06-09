/**
 * RealtimeVoiceModal.jsx — Claude/Gemini-style real-time voice UI
 *
 * Full-screen modal with:
 * - Animated orb that pulses when AI speaks
 * - Live transcript display (what user said / what AI is saying)
 * - Tap anywhere to interrupt AI
 * - Status indicator
 */

import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Mic, MicOff, Loader2, Volume2, AlertCircle } from 'lucide-react'
import { useRealtimeVoice } from '../hooks/useRealtimeVoice.js'
import { useStore } from '../store/index.js'

/* ── Animated waveform orb ── */
function VoiceOrb({ isListening, isAISpeaking, isThinking }) {
  const canvasRef = useRef(null)
  const animRef   = useRef(null)
  const timeRef   = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const W = canvas.width = 220
    const H = canvas.height = 220
    const cx = W / 2, cy = H / 2

    function draw() {
      ctx.clearRect(0, 0, W, H)
      timeRef.current += 0.03

      const t = timeRef.current
      const radius = 70

      // ── Outer glow rings ──────────────────────────────
      const numRings = isAISpeaking ? 4 : isListening ? 3 : 2
      for (let r = 0; r < numRings; r++) {
        const phase  = t * (0.6 + r * 0.15) + r * Math.PI * 0.5
        const amp    = isAISpeaking ? (16 + r * 6) : isListening ? (10 + r * 4) : (4 + r * 2)
        const size   = radius + amp * Math.sin(phase)
        const alpha  = (0.06 - r * 0.012) * (isAISpeaking ? 2.2 : isListening ? 1.6 : 0.8)

        const grad = ctx.createRadialGradient(cx, cy, size * 0.4, cx, cy, size)
        if (isAISpeaking) {
          grad.addColorStop(0, `rgba(147, 51, 234, ${alpha})`)
          grad.addColorStop(1, `rgba(112, 96, 255, 0)`)
        } else if (isListening) {
          grad.addColorStop(0, `rgba(112, 96, 255, ${alpha})`)
          grad.addColorStop(1, `rgba(32, 212, 160, 0)`)
        } else {
          grad.addColorStop(0, `rgba(60, 60, 120, ${alpha})`)
          grad.addColorStop(1, `rgba(60, 60, 120, 0)`)
        }
        ctx.beginPath()
        ctx.arc(cx, cy, size, 0, Math.PI * 2)
        ctx.fillStyle = grad
        ctx.fill()
      }

      // ── Core orb ──────────────────────────────────────
      const coreSize = radius + (isAISpeaking ? 6 * Math.sin(t * 2.5) : isListening ? 4 * Math.sin(t * 1.8) : 0)
      const coreGrad = ctx.createRadialGradient(cx - 12, cy - 12, 8, cx, cy, coreSize)

      if (isAISpeaking) {
        coreGrad.addColorStop(0, '#C084FC')
        coreGrad.addColorStop(0.5, '#9333EA')
        coreGrad.addColorStop(1, '#5B21B6')
      } else if (isListening) {
        coreGrad.addColorStop(0, '#A78BFA')
        coreGrad.addColorStop(0.5, '#7060FF')
        coreGrad.addColorStop(1, '#4338CA')
      } else if (isThinking) {
        coreGrad.addColorStop(0, '#FCD34D')
        coreGrad.addColorStop(0.5, '#F59E0B')
        coreGrad.addColorStop(1, '#D97706')
      } else {
        coreGrad.addColorStop(0, '#4C4C80')
        coreGrad.addColorStop(0.5, '#2C2C60')
        coreGrad.addColorStop(1, '#1C1C40')
      }

      ctx.beginPath()
      ctx.arc(cx, cy, coreSize, 0, Math.PI * 2)
      ctx.fillStyle = coreGrad
      ctx.fill()

      // ── Wave ripples when speaking ─────────────────────
      if (isAISpeaking) {
        for (let w = 0; w < 3; w++) {
          const wt = ((t * 0.8 + w * 0.4) % 1)
          const wr = radius + wt * 60
          const wa = (1 - wt) * 0.35
          ctx.beginPath()
          ctx.arc(cx, cy, wr, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(147, 51, 234, ${wa})`
          ctx.lineWidth = 2
          ctx.stroke()
        }
      }

      // ── Mic icon in center ─────────────────────────────
      ctx.fillStyle = 'rgba(255,255,255,0.9)'
      ctx.font = '28px serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(isAISpeaking ? '🙏' : isThinking ? '💭' : '🎙️', cx, cy)

      animRef.current = requestAnimationFrame(draw)
    }

    draw()
    return () => cancelAnimationFrame(animRef.current)
  }, [isListening, isAISpeaking, isThinking])

  return <canvas ref={canvasRef} style={{ width: 220, height: 220 }} />
}

/* ── Live transcript line ── */
function TranscriptLine({ text, isUser, isLive }) {
  if (!text) return null
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      className="flex flex-col gap-1"
      style={{ maxWidth: 380 }}
    >
      <span style={{ fontSize: 11, color: isUser ? '#7060FF' : '#9333EA', fontWeight: 600, letterSpacing: '0.05em' }}>
        {isUser ? 'YOU' : 'SOULFRIEND'}
      </span>
      <p style={{
        fontSize: 15,
        lineHeight: 1.6,
        color: isUser ? '#C0C0E0' : '#E0D0FF',
        textAlign: 'center',
      }}>
        {text}
        {isLive && <span className="cursor-blink" style={{ color: '#7060FF' }}>▋</span>}
      </p>
    </motion.div>
  )
}

/* ── Main Modal ── */
export default function RealtimeVoiceModal({ onClose }) {
  const user = useStore(s => s.user)
  const [status, setStatus] = useState('connecting') // connecting | listening | thinking | speaking | error | idle
  const [history, setHistory] = useState([]) // [{role, text}]

  const {
    isActive, isAISpeaking, error,
    transcript, aiTranscript,
    start, stop,
  } = useRealtimeVoice({
    username: user?.username || 'guest',
    onStatusChange: setStatus,
    onTranscript: (text) => {
      if (text && text !== '...') {
        setHistory(h => [...h.slice(-6), { role: 'user', text }])
      }
    },
    onAIText: (text) => {
      if (text) {
        setHistory(h => [...h.slice(-6), { role: 'ai', text }])
      }
    },
  })

  // Auto-start on mount
  useEffect(() => {
    start()
    return () => stop()
  }, [])

  // Prevent body scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = '' }
  }, [])

  const statusText = {
    connecting: 'Connecting…',
    listening:  'Listening…',
    thinking:   'Thinking…',
    speaking:   'Speaking…',
    error:      'Error',
    idle:       'Tap mic to start',
  }[status] || 'Connecting…'

  const statusColor = {
    connecting: '#F59E0B',
    listening:  '#7060FF',
    thinking:   '#F59E0B',
    speaking:   '#9333EA',
    error:      '#EF4444',
    idle:       '#4C4C78',
  }[status] || '#7060FF'

  const lastUserText   = transcript && transcript !== '...' ? transcript : null
  const liveAIText     = isAISpeaking ? aiTranscript : null
  const histLastUser   = history.filter(h => h.role === 'user').at(-1)?.text
  const histLastAI     = history.filter(h => h.role === 'ai').at(-1)?.text

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      style={{
        position: 'fixed', inset: 0, zIndex: 1000,
        background: 'rgba(4, 4, 16, 0.97)',
        backdropFilter: 'blur(20px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Close button */}
      <button
        onClick={() => { stop(); onClose() }}
        style={{
          position: 'absolute', top: 20, right: 20,
          width: 40, height: 40, borderRadius: '50%',
          background: 'rgba(44,44,80,0.5)',
          border: '1px solid rgba(112,96,255,0.2)',
          color: '#7070A0',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <X size={18} />
      </button>

      {/* Title */}
      <div style={{ position: 'absolute', top: 24, left: 0, right: 0, textAlign: 'center' }}>
        <p style={{ fontSize: 12, letterSpacing: '0.15em', color: '#4C4C78', fontWeight: 600 }}>
          SOULFRIEND VOICE
        </p>
      </div>

      {/* Main orb */}
      <div style={{ position: 'relative', marginBottom: 24 }}>
        <VoiceOrb
          isListening={status === 'listening'}
          isAISpeaking={status === 'speaking' || isAISpeaking}
          isThinking={status === 'thinking'}
        />
      </div>

      {/* Status pill */}
      <motion.div
        key={status}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '6px 16px', borderRadius: 999,
          background: 'rgba(28,28,52,0.8)',
          border: `1px solid ${statusColor}30`,
          marginBottom: 32,
        }}
      >
        <motion.div
          style={{ width: 6, height: 6, borderRadius: '50%', background: statusColor }}
          animate={status !== 'error' ? { opacity: [1, 0.3, 1] } : {}}
          transition={{ duration: 0.8, repeat: Infinity }}
        />
        <span style={{ fontSize: 13, color: statusColor, fontWeight: 500 }}>
          {statusText}
        </span>
      </motion.div>

      {/* Transcript area */}
      <div style={{
        minHeight: 100, maxWidth: 400, width: '90%',
        display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16,
        textAlign: 'center',
      }}>
        <AnimatePresence mode="popLayout">
          {/* Live user transcript */}
          {(lastUserText || transcript === '...') && (
            <TranscriptLine
              key="user-live"
              text={transcript === '...' ? '…' : lastUserText}
              isUser={true}
              isLive={transcript === '...'}
            />
          )}

          {/* Live AI transcript */}
          {(liveAIText || (status === 'speaking' && !liveAIText)) && (
            <TranscriptLine
              key="ai-live"
              text={liveAIText || '…'}
              isUser={false}
              isLive={true}
            />
          )}

          {/* History (when idle) */}
          {status === 'listening' && !lastUserText && histLastUser && (
            <TranscriptLine key="hist-user" text={histLastUser} isUser={true} isLive={false} />
          )}
          {status === 'listening' && !liveAIText && histLastAI && (
            <TranscriptLine key="hist-ai" text={histLastAI} isUser={false} isLive={false} />
          )}
        </AnimatePresence>
      </div>

      {/* Error */}
      {error && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          style={{
            position: 'absolute', bottom: 80,
            display: 'flex', alignItems: 'center', gap: 8,
            padding: '10px 16px', borderRadius: 12,
            background: 'rgba(220,38,38,0.1)',
            border: '1px solid rgba(220,38,38,0.25)',
            color: '#FCA5A5', fontSize: 13, maxWidth: 340,
          }}
        >
          <AlertCircle size={14} />
          {error.includes('OPENAI_API_KEY')
            ? 'Add OPENAI_API_KEY to your .env file for real-time voice.'
            : error}
        </motion.div>
      )}

      {/* Tap to interrupt hint */}
      {isAISpeaking && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            position: 'absolute', bottom: 36,
            fontSize: 12, color: '#4C4C78',
          }}
        >
          Tap to interrupt
        </motion.p>
      )}

      {/* Instructions */}
      {status === 'listening' && !isAISpeaking && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          style={{
            position: 'absolute', bottom: 36,
            fontSize: 12, color: '#3C3C60',
          }}
        >
          Speak naturally — pause to let SoulFriend respond
        </motion.p>
      )}
    </motion.div>
  )
}
