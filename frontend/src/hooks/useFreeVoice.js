/**
 * useFreeVoice.js — Real-time voice, 100% free
 *
 * HOW IT ACHIEVES REAL-TIME FEEL:
 * ─────────────────────────────────────────────────────────────────
 *  1. Browser SpeechRecognition  → transcribes your voice LOCALLY
 *     (no upload, no wait — instant)
 *
 *  2. Your question → existing Groq WebSocket
 *     Groq streams tokens back one by one
 *
 *  3. Token buffer → sentence detector
 *     The moment a full sentence arrives (ends with . ? ! । …)
 *     → speak it immediately via SpeechSynthesis
 *     → don't wait for the full answer
 *
 *  Result: AI starts speaking within ~300ms of you finishing your question.
 *
 * BROWSER SUPPORT:
 *  SpeechRecognition: Chrome, Edge, Safari (not Firefox)
 *  AudioContext:      All modern browsers
 */

import { useRef, useState, useCallback, useEffect } from 'react'
import { useStore } from '../store/index.js'

// Sentence-ending punctuation (includes Hindi danda और Gujarati)
// Match sentence-end followed by space OR at end of buffer
const SENTENCE_END = /[.?!।॥…]+(?:\s|$)/

// Voices to prefer (natural-sounding)
const PREFERRED_VOICES = [
  'Google हिन्दी',
  'Google US English',
  'Microsoft Aria',
  'Samantha',
  'Karen',
]

const TTS_JITTER_BUFFER_SECONDS = 0.3
const TTS_GAP_GUARD_SECONDS = 0.05
const LIP_SYNC_SMOOTHING = 0.15

export function useFreeVoice({ onStatusChange, onTranscript, onAIWord, lang = 'hi-IN' }) {
  const [isActive,      setIsActive]      = useState(false)
  const [isListening,   setIsListening]   = useState(false)
  const [isSpeaking,    setIsSpeaking]    = useState(false)
  const [error,         setError]         = useState('')
  const [liveTranscript, setLiveTranscript] = useState('')
  const [aiLive,        setAILive]        = useState('')
  const [supported,     setSupported]     = useState(true)

  const recognitionRef  = useRef(null)
  const langRef         = useRef(lang)
  const sentenceBufRef  = useRef('')   // accumulates tokens until sentence complete
  const speakQueueRef   = useRef([])   // queue of sentences waiting to be spoken
  const isSpeakingRef   = useRef(false)
  const isUtteranceActiveRef = useRef(false)  // true only while an utterance is actually playing
  const isActiveRef     = useRef(false)
  const wsListenerRef   = useRef(null)
  const fullAIRef       = useRef('')   // full AI response accumulator
  const cancelledRef    = useRef(false)
  const audioCtxRef     = useRef(null)
  const gainNodeRef     = useRef(null)
  const analyserRef     = useRef(null)
  const frequencyDataRef = useRef(null)
  const mouthValueRef   = useRef(0)
  const smoothedMouthRef = useRef(0)
  const lipSyncRafRef   = useRef(null)
  const audioQueueRef   = useRef([])
  const activeSourcesRef = useRef(new Set())
  const nextPlayTimeRef = useRef(0)

  function startLipSyncLoop() {
    if (lipSyncRafRef.current) return

    const tick = () => {
      const analyser = analyserRef.current
      let targetValue = 0

      if (analyser) {
        if (!frequencyDataRef.current || frequencyDataRef.current.length !== analyser.frequencyBinCount) {
          frequencyDataRef.current = new Uint8Array(analyser.frequencyBinCount)
        }
        const data = frequencyDataRef.current
        analyser.getByteFrequencyData(data)

        const sampleRate = audioCtxRef.current?.sampleRate || 24000
        const binHz = sampleRate / analyser.fftSize
        const startBin = Math.max(1, Math.floor(85 / binHz))
        const endBin = Math.min(data.length, Math.ceil(4000 / binHz))
        let sum = 0
        let count = 0

        for (let i = startBin; i < endBin; i++) {
          sum += data[i]
          count++
        }

        const averageEnergy = count ? sum / count : 0
        targetValue = Math.max(0, Math.min(1, (averageEnergy - 8) / 92))
        if (targetValue < 0.04) targetValue = 0
      }

      // ── SpeechSynthesis bypasses Web Audio, so analyser sees silence.
      // Only simulate mouth movement while an utterance is ACTIVELY playing —
      // not during the silent gap between queued sentences.
      if (targetValue === 0 && isUtteranceActiveRef.current) {
        const t = performance.now() / 1000
        // Primary syllable rhythm (~4 Hz) + secondary flutter (~9 Hz)
        targetValue = 0.28 + 0.22 * Math.sin(t * 4.2 * Math.PI)
                           + 0.12 * Math.sin(t * 9.1 * Math.PI + 1.3)
                           + 0.08 * Math.sin(t * 14.7 * Math.PI + 0.7)
        targetValue = Math.max(0.05, Math.min(0.9, targetValue))
      }

      smoothedMouthRef.current += (targetValue - smoothedMouthRef.current) * LIP_SYNC_SMOOTHING
      if (smoothedMouthRef.current < 0.015) smoothedMouthRef.current = 0
      mouthValueRef.current = smoothedMouthRef.current
      lipSyncRafRef.current = requestAnimationFrame(tick)
    }

    lipSyncRafRef.current = requestAnimationFrame(tick)
  }

  function stopLipSyncLoop() {
    if (lipSyncRafRef.current) {
      cancelAnimationFrame(lipSyncRafRef.current)
      lipSyncRafRef.current = null
    }
    smoothedMouthRef.current = 0
    mouthValueRef.current = 0
  }

  function getAudioContext() {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 24000 })
      gainNodeRef.current = audioCtxRef.current.createGain()
      analyserRef.current = audioCtxRef.current.createAnalyser()
      analyserRef.current.fftSize = 256
      analyserRef.current.smoothingTimeConstant = 0.8
      gainNodeRef.current.connect(analyserRef.current)
      analyserRef.current.connect(audioCtxRef.current.destination)
      gainNodeRef.current.gain.value = 1
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume()
    }
    startLipSyncLoop()
    return audioCtxRef.current
  }

  function base64ToArrayBuffer(base64) {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes.buffer
  }

  function queuedAudioDuration() {
    return audioQueueRef.current.reduce((total, item) => total + item.buffer.duration, 0)
  }

  function scheduleBuffer(ctx, buffer, resolve) {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(gainNodeRef.current)

    if (ctx.currentTime > nextPlayTimeRef.current) {
      nextPlayTimeRef.current = ctx.currentTime + TTS_GAP_GUARD_SECONDS
    }

    const startAt = nextPlayTimeRef.current
    source.start(startAt)
    nextPlayTimeRef.current = startAt + buffer.duration

    activeSourcesRef.current.add(source)
    source.onended = () => {
      activeSourcesRef.current.delete(source)
      resolve?.()
      if (audioQueueRef.current.length === 0 && activeSourcesRef.current.size === 0) {
        nextPlayTimeRef.current = 0
      }
    }
  }

  function drainAudioQueue(force = false) {
    const ctx = getAudioContext()
    const playbackScheduled = nextPlayTimeRef.current > ctx.currentTime + TTS_GAP_GUARD_SECONDS

    if (!force && !playbackScheduled && queuedAudioDuration() < TTS_JITTER_BUFFER_SECONDS) {
      return
    }

    while (audioQueueRef.current.length) {
      const item = audioQueueRef.current.shift()
      scheduleBuffer(ctx, item.buffer, item.resolve)
    }
  }

  // ── Browser SpeechSynthesis lang map ──────────────────────────
  const BROWSER_LANG_MAP = {
    'hi-IN': 'hi-IN',
    'en-US': 'en-US',
    'en-GB': 'en-GB',
    'gu-IN': 'gu-IN',
    'pa-IN': 'pa-IN',
    'bn-IN': 'bn-IN',
    'ta-IN': 'ta-IN',
    'te-IN': 'te-IN',
    'kn-IN': 'kn-IN',
    'ml-IN': 'ml-IN',
  }

  // Pick the best matching voice for the given lang code
  function getVoice(lang) {
    const voices = window.speechSynthesis.getVoices()
    const exact   = voices.find(v => v.lang === lang)
    const prefix  = voices.find(v => v.lang.startsWith(lang.split('-')[0]))
    return exact || prefix || null
  }

  // ── Speak a single sentence via SpeechSynthesis ─────────────────
  function speakSentence(text, lang) {
    if (!text?.trim() || cancelledRef.current) return Promise.resolve()

    return new Promise((resolve) => {
      window.speechSynthesis.cancel() // clear any queued utterances first
      const utter = new SpeechSynthesisUtterance(text.trim())
      utter.lang  = BROWSER_LANG_MAP[lang] || BROWSER_LANG_MAP[langRef.current] || 'hi-IN'
      utter.rate  = 0.95
      utter.pitch = 1.05

      const voice = getVoice(utter.lang)
      if (voice) utter.voice = voice

      utter.onstart = () => {
        isUtteranceActiveRef.current = true   // utterance is now playing
        startLipSyncLoop()                    // kick off lip sync animation
      }

      utter.onend = () => {
        isUtteranceActiveRef.current = false  // utterance finished — stop mouth
        resolve()
      }

      utter.onerror = (e) => {
        isUtteranceActiveRef.current = false
        // 'interrupted' fires when we cancel() — not a real error
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          console.warn('[FreeVoice] SpeechSynthesis error:', e.error)
        }
        resolve()
      }

      window.speechSynthesis.speak(utter)
    })
  }

  // ── Drain the speak queue sequentially ─────────────────────────
  async function drainQueue() {
    if (isSpeakingRef.current) return
    isSpeakingRef.current = true
    setIsSpeaking(true)
    onStatusChange?.('speaking')

    while (speakQueueRef.current.length > 0 && !cancelledRef.current) {
      const { text, lang } = speakQueueRef.current.shift()
      try {
        await speakSentence(text, lang)
      } catch (e) {
        console.error('[FreeVoice] TTS error:', e)
        setError(e.message || 'TTS failed.')
      }
    }

    isSpeakingRef.current = false
    setIsSpeaking(false)

    // If still active and queue emptied, go back to listening
    // Delay helps Chrome's audio pipeline settle before reactivating mic
    if (isActiveRef.current && !cancelledRef.current) {
      setTimeout(() => {
        if (isActiveRef.current && !cancelledRef.current && !isSpeakingRef.current) {
          restartRecognition()
        }
      }, 400)
    }
  }

  // ── Add text to speak queue ─────────────────────────────────────
  function enqueue(text, lang) {
    if (!text?.trim() || cancelledRef.current) return
    speakQueueRef.current.push({ text, lang })
    if (!isSpeakingRef.current) {
      // Switch avatar to 'speaking' immediately when first chunk is ready
      // — don't wait for utter.onstart which fires after browser delay
      onStatusChange?.('speaking')
      drainQueue()
    }
  }

  // ── Stop all speech immediately ─────────────────────────────────
  function stopSpeaking() {
    speakQueueRef.current = []
    audioQueueRef.current = []
    // Stop browser SpeechSynthesis
    try { window.speechSynthesis.cancel() } catch {}
    activeSourcesRef.current.forEach(source => {
      try { source.stop() } catch {}
    })
    activeSourcesRef.current.clear()
    nextPlayTimeRef.current = 0
    smoothedMouthRef.current = 0
    mouthValueRef.current = 0
    isUtteranceActiveRef.current = false   // mouth must close immediately
    isSpeakingRef.current = false
    setIsSpeaking(false)
  }

  // ── WebSocket token interceptor ─────────────────────────────────
  // We hook into the existing Zustand store's ws messages by patching
  // useStore's patchLastAI — we intercept tokens via a custom event
  function attachTokenListener() {
    // We dispatch a custom event from useSocket when in voice mode
    // Listen for it here
    const handler = (e) => {
      if (!isActiveRef.current || cancelledRef.current) return

      const { type, text, lang, done } = e.detail

      if (type === 'token' && text) {
        sentenceBufRef.current += text
        fullAIRef.current      += text
        setAILive(fullAIRef.current)
        onAIWord?.(text)

        // Flush on sentence-ending punctuation (.?!।॥…)
        let buf = sentenceBufRef.current
        let match = buf.search(SENTENCE_END)
        while (match !== -1) {
          const afterPunc = buf.slice(match).search(/[^.?!।॥…]/)
          const splitAt = afterPunc === -1 ? buf.length : match + afterPunc
          const sentence = buf.slice(0, splitAt).trim()
          buf = buf.slice(splitAt).trimStart()
          if (sentence) enqueue(sentence, lang || 'english')
          match = buf.search(SENTENCE_END)
        }
        sentenceBufRef.current = buf

        // Early flush on comma/semicolon after enough text — speak sooner
        if (sentenceBufRef.current.length > 35) {
          const commaIdx = sentenceBufRef.current.search(/[,;]/)
          if (commaIdx > 20) {
            const chunk = sentenceBufRef.current.slice(0, commaIdx + 1).trim()
            sentenceBufRef.current = sentenceBufRef.current.slice(commaIdx + 1).trimStart()
            if (chunk) enqueue(chunk, lang || 'english')
          }
        }

        // Hard flush if buffer grows too large without any punctuation
        if (sentenceBufRef.current.length > 55) {
          const chunk = sentenceBufRef.current.trim()
          sentenceBufRef.current = ''
          if (chunk) enqueue(chunk, lang || 'english')
        }
      }

      if (type === 'done') {
        // Speak any remaining buffer
        const remaining = sentenceBufRef.current.trim()
        if (remaining) {
          enqueue(remaining, lang || 'english')
          sentenceBufRef.current = ''
        }
      }

      if (type === 'lang') {
        // Update lang for upcoming sentences
      }
    }

    window.addEventListener('sf:voice:token', handler)
    wsListenerRef.current = handler
    return () => window.removeEventListener('sf:voice:token', handler)
  }

  // ── SpeechRecognition setup ─────────────────────────────────────
  function createRecognition() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      setSupported(false)
      setError('Voice recognition not supported in this browser. Use Chrome or Edge.')
      return null
    }

    const r = new SR()
    r.continuous      = false   // single utterance — more reliable across browsers
    r.interimResults  = true    // show live transcript while speaking
    r.lang            = langRef.current  // dynamic — supports hi-IN, en-US, gu-IN

    r.onresult = (e) => {
      let interim = '', final = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript
        if (e.results[i].isFinal) final += t
        else interim += t
      }
      setLiveTranscript(final || interim)
    }

    r.onspeechend = () => {
      r.stop()
    }

    r.onend = () => {
      // Guard: if this recognition was torn down (ref replaced), ignore
      if (recognitionRef.current !== r && recognitionRef.current !== null) return

      const transcript = liveTranscriptRef.current
      if (transcript && transcript.trim().length > 1 && isActiveRef.current) {
        handleUserSpeech(transcript.trim())
      } else if (isActiveRef.current && !isSpeakingRef.current && !cancelledRef.current) {
        // Nothing heard — restart listening after brief pause
        setTimeout(() => {
          if (isActiveRef.current && !isSpeakingRef.current && !cancelledRef.current) {
            restartRecognition()
          }
        }, 400)
      }
    }

    r.onerror = (e) => {
      console.warn('[FreeVoice] Recognition error:', e.error)
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setError('Microphone access denied. Please allow mic access in browser settings.')
        stop()
        return
      }
      // For all other recoverable errors (no-speech, aborted, audio-capture, network),
      // let onend handle the restart
    }

    return r
  }

  // Track live transcript and lang in refs so callbacks can access latest values
  const liveTranscriptRef = useRef('')
  useEffect(() => { liveTranscriptRef.current = liveTranscript }, [liveTranscript])

  // When language changes, update ref and restart recognition if currently listening
  useEffect(() => {
    langRef.current = lang
    // If actively listening, restart recognition with new language immediately
    if (isActiveRef.current && !isSpeakingRef.current && !cancelledRef.current) {
      try { recognitionRef.current?.stop() } catch {}
      // Small delay to let the old one clean up
      setTimeout(() => {
        if (isActiveRef.current && !isSpeakingRef.current) {
          restartRecognition()
        }
      }, 150)
    }
  }, [lang])

  // ── Restart recognition (after speaking) ───────────────────────
  function restartRecognition() {
    if (!isActiveRef.current || cancelledRef.current) return

    // Tear down any existing recognition instance first
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null
        recognitionRef.current.onend = null
        recognitionRef.current.onerror = null
        recognitionRef.current.onspeechend = null
        recognitionRef.current.abort()
      } catch {}
      recognitionRef.current = null
    }

    try {
      const r = createRecognition()
      if (!r) return
      recognitionRef.current = r
      setLiveTranscript('')
      liveTranscriptRef.current = ''
      r.start()
      setIsListening(true)
      onStatusChange?.('listening')
    } catch (e) {
      console.warn('[FreeVoice] Restart failed:', e)
      // If start() threw (e.g., "already started"), retry after short delay
      setTimeout(() => {
        if (isActiveRef.current && !isSpeakingRef.current && !cancelledRef.current) {
          restartRecognition()
        }
      }, 400)
    }
  }

  // ── Handle complete user utterance ─────────────────────────────
  function handleUserSpeech(text) {
    if (!text || cancelledRef.current) return

    setIsListening(false)
    setLiveTranscript(text)
    onTranscript?.(text)

    // Reset AI state
    fullAIRef.current      = ''
    sentenceBufRef.current = ''
    setAILive('')
    onStatusChange?.('thinking')

    // Send to Groq via existing WebSocket
    // Dispatch event that useSocket will pick up
    window.dispatchEvent(new CustomEvent('sf:voice:send', { detail: { text } }))
  }

  // ── Start voice session ─────────────────────────────────────────
  const start = useCallback(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) {
      setSupported(false)
      setError('Voice recognition requires Chrome or Edge browser.')
      return
    }

    cancelledRef.current   = false
    isActiveRef.current    = true
    sentenceBufRef.current = ''
    fullAIRef.current      = ''
    speakQueueRef.current  = []

    setIsActive(true)
    setError('')
    setAILive('')
    setLiveTranscript('')

    // Attach token listener
    attachTokenListener()

    // Start listening
    restartRecognition()
    onStatusChange?.('listening')
  }, [])

  // ── Stop voice session ──────────────────────────────────────────
  const stop = useCallback(() => {
    cancelledRef.current  = true
    isActiveRef.current   = false

    // Stop mic
    try { recognitionRef.current?.stop() } catch {}
    recognitionRef.current = null

    // Stop speech
    stopSpeaking()
    stopLipSyncLoop()

    // Remove listener
    if (wsListenerRef.current) {
      window.removeEventListener('sf:voice:token', wsListenerRef.current)
      wsListenerRef.current = null
    }

    setIsActive(false)
    setIsListening(false)
    setIsSpeaking(false)
    setLiveTranscript('')
    setAILive('')
    onStatusChange?.('idle')
  }, [])

  // Cleanup on unmount
  useEffect(() => () => stop(), [])

  return {
    isActive,
    isListening,
    isSpeaking,
    error,
    supported,
    liveTranscript,
    aiLive,
    start,
    stop,
    stopSpeaking,
    mouthValueRef,
  }
}
