/**
 * useRealtimeVoice.js — Real-time voice mode hook
 *
 * Architecture:
 *   Browser Mic → PCM16 chunks → WebSocket /ws/realtime → OpenAI Realtime API
 *                                                       ← PCM16 audio back
 *   Browser plays audio chunks in real-time via AudioContext
 *
 * This gives Claude/Gemini-style voice: speak → AI speaks back immediately.
 * No separate STT → LLM → TTS steps. All one streaming pipeline.
 */

import { useRef, useState, useCallback, useEffect } from 'react'

const SAMPLE_RATE = 24000  // OpenAI Realtime uses 24kHz PCM16
const JITTER_BUFFER_SECONDS = 0.3
const GAP_GUARD_SECONDS = 0.05
const LIP_SYNC_SMOOTHING = 0.15

export function useRealtimeVoice({ onTranscript, onAIText, onStatusChange, username }) {
  const [isActive, setIsActive]       = useState(false)
  const [isAISpeaking, setIsAISpeaking] = useState(false)
  const [error, setError]             = useState('')
  const [transcript, setTranscript]   = useState('')
  const [aiTranscript, setAITranscript] = useState('')

  const wsRef           = useRef(null)
  const audioCtxRef     = useRef(null)
  const micStreamRef    = useRef(null)
  const processorRef    = useRef(null)
  const audioQueueRef   = useRef([])
  const isPlayingRef    = useRef(false)
  const nextPlayTimeRef = useRef(0)
  const gainNodeRef     = useRef(null)
  const analyserRef     = useRef(null)
  const frequencyDataRef = useRef(null)
  const mouthValueRef   = useRef(0)
  const smoothedMouthRef = useRef(0)
  const lipSyncRafRef   = useRef(null)
  const activeSourcesRef = useRef(new Set())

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

        const binHz = audioCtxRef.current ? audioCtxRef.current.sampleRate / analyser.fftSize : SAMPLE_RATE / analyser.fftSize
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

  // ── Audio Context ─────────────────────────────────────────────────────────
  function getAudioContext() {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: SAMPLE_RATE,
      })
      gainNodeRef.current = audioCtxRef.current.createGain()
      analyserRef.current = audioCtxRef.current.createAnalyser()
      analyserRef.current.fftSize = 256
      analyserRef.current.smoothingTimeConstant = 0.8
      gainNodeRef.current.connect(analyserRef.current)
      analyserRef.current.connect(audioCtxRef.current.destination)
      gainNodeRef.current.gain.value = 1.0
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume()
    }
    startLipSyncLoop()
    return audioCtxRef.current
  }

  // ── PCM16 → Float32 conversion ─────────────────────────────────────────────
  function pcm16ToFloat32(base64) {
    const binary = atob(base64)
    const bytes  = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)

    const samples = new Int16Array(bytes.buffer)
    const float32 = new Float32Array(samples.length)
    for (let i = 0; i < samples.length; i++) {
      float32[i] = samples[i] / 32768.0  // Normalize to [-1, 1]
    }
    return float32
  }

  // ── Play audio chunk immediately (streaming) ───────────────────────────────
  function queuedAudioDuration() {
    return audioQueueRef.current.reduce((total, buffer) => total + buffer.duration, 0)
  }

  function updatePlaybackIdle(ctx) {
    if (
      audioQueueRef.current.length === 0 &&
      activeSourcesRef.current.size === 0 &&
      nextPlayTimeRef.current <= ctx.currentTime + GAP_GUARD_SECONDS
    ) {
      isPlayingRef.current = false
      setIsAISpeaking(false)
    }
  }

  function scheduleBuffer(ctx, buffer) {
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(gainNodeRef.current)

    if (ctx.currentTime > nextPlayTimeRef.current) {
      nextPlayTimeRef.current = ctx.currentTime + GAP_GUARD_SECONDS
    }

    const startAt = nextPlayTimeRef.current
    source.start(startAt)
    nextPlayTimeRef.current = startAt + buffer.duration

    activeSourcesRef.current.add(source)
    source.onended = () => {
      activeSourcesRef.current.delete(source)
      updatePlaybackIdle(ctx)
    }
  }

  function drainAudioQueue(force = false) {
    const ctx = getAudioContext()
    const playbackScheduled = nextPlayTimeRef.current > ctx.currentTime + GAP_GUARD_SECONDS

    if (!force && !playbackScheduled && queuedAudioDuration() < JITTER_BUFFER_SECONDS) {
      return
    }

    while (audioQueueRef.current.length) {
      scheduleBuffer(ctx, audioQueueRef.current.shift())
    }
  }

  function scheduleAudioChunk(base64Chunk) {
    try {
      const ctx      = getAudioContext()
      const float32  = pcm16ToFloat32(base64Chunk)
      const buffer   = ctx.createBuffer(1, float32.length, SAMPLE_RATE)
      buffer.getChannelData(0).set(float32)

      audioQueueRef.current.push(buffer)
      setIsAISpeaking(true)
      drainAudioQueue()
    } catch (e) {
      console.error('[Realtime] Audio playback error:', e)
    }
  }

  // ── Stop AI audio immediately (for user interruption) ─────────────────────
  function interruptAI() {
    activeSourcesRef.current.forEach(source => {
      try { source.stop() } catch {}
    })
    activeSourcesRef.current.clear()
    audioQueueRef.current = []
    nextPlayTimeRef.current = 0
    smoothedMouthRef.current = 0
    mouthValueRef.current = 0
    setIsAISpeaking(false)
    // Tell OpenAI to cancel current response
    sendToWS({ type: 'response.cancel' })
    // Clear input buffer
    sendToWS({ type: 'input_audio_buffer.clear' })
  }

  // ── WebSocket send helper ─────────────────────────────────────────────────
  function sendToWS(msg) {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg))
    }
  }

  // ── Float32 mic audio → PCM16 base64 ──────────────────────────────────────
  function float32ToPcm16Base64(float32Array) {
    const pcm16 = new Int16Array(float32Array.length)
    for (let i = 0; i < float32Array.length; i++) {
      const s = Math.max(-1, Math.min(1, float32Array[i]))
      pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF
    }
    const bytes  = new Uint8Array(pcm16.buffer)
    let binary   = ''
    bytes.forEach(b => binary += String.fromCharCode(b))
    return btoa(binary)
  }

  // ── Start real-time session ───────────────────────────────────────────────
  const start = useCallback(async () => {
    setError('')
    setTranscript('')
    setAITranscript('')

    // Connect WebSocket
    const wsUrl = `ws://${window.location.host}/ws/realtime?username=${encodeURIComponent(username || 'guest')}`
    const ws    = new WebSocket(wsUrl)
    wsRef.current = ws

    ws.onopen = () => {
      console.log('[Realtime] WS connected')
      onStatusChange?.('connecting')
    }

    ws.onerror = (e) => {
      console.error('[Realtime] WS error:', e)
      setError('Connection failed. Check your API keys.')
      setIsActive(false)
      onStatusChange?.('error')
    }

    ws.onclose = () => {
      console.log('[Realtime] WS closed')
      setIsActive(false)
      setIsAISpeaking(false)
      onStatusChange?.('idle')
    }

    ws.onmessage = ({ data }) => {
      let msg
      try { msg = JSON.parse(data) } catch { return }

      switch (msg.type) {
        case 'realtime.ready':
          // Start microphone capture
          startMic(ws)
          setIsActive(true)
          onStatusChange?.('listening')
          break

        case 'input_audio_buffer.speech_started':
          // User started speaking — interrupt AI if it's talking
          if (isPlayingRef.current) interruptAI()
          setTranscript('...')
          onStatusChange?.('listening')
          break

        case 'input_audio_buffer.speech_stopped':
          onStatusChange?.('thinking')
          break

        case 'conversation.item.input_audio_transcription.completed':
          // Show what the user said
          const userText = msg.transcript || ''
          setTranscript(userText)
          onTranscript?.(userText)
          break

        case 'response.audio.delta':
          // Audio chunk from AI — play immediately
          if (msg.delta) {
            isPlayingRef.current = true
            scheduleAudioChunk(msg.delta)
            onStatusChange?.('speaking')
          }
          break

        case 'response.audio.done':
          drainAudioQueue(true)
          break

        case 'response.audio_transcript.delta':
          // Live transcript of what AI is saying
          setAITranscript(prev => prev + (msg.delta || ''))
          break

        case 'response.audio_transcript.done':
          const aiText = msg.transcript || ''
          setAITranscript(aiText)
          onAIText?.(aiText)
          onStatusChange?.('listening')
          break

        case 'response.done':
          drainAudioQueue(true)
          onStatusChange?.('listening')
          break

        case 'error':
          const errMsg = msg.error?.message || 'Unknown error'
          console.error('[Realtime] Error:', errMsg)
          setError(errMsg)
          onStatusChange?.('error')
          break

        case 'realtime.disconnected':
          setIsActive(false)
          onStatusChange?.('idle')
          break
      }
    }
  }, [username, onTranscript, onAIText, onStatusChange])

  // ── Start microphone capture ──────────────────────────────────────────────
  async function startMic(ws) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: SAMPLE_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      })
      micStreamRef.current = stream

      const ctx       = getAudioContext()
      const source    = ctx.createMediaStreamSource(stream)

      // ScriptProcessorNode for raw PCM access (works everywhere)
      // 4096 samples @ 24kHz = ~170ms chunks (good balance of latency vs CPU)
      const processor = ctx.createScriptProcessor(4096, 1, 1)
      processorRef.current = processor

      processor.onaudioprocess = (e) => {
        if (ws.readyState !== WebSocket.OPEN) return
        const inputData = e.inputBuffer.getChannelData(0)

        // Resample if needed (browser mic may not be exactly 24kHz)
        let samples = inputData
        if (ctx.sampleRate !== SAMPLE_RATE) {
          samples = resample(inputData, ctx.sampleRate, SAMPLE_RATE)
        }

        const b64 = float32ToPcm16Base64(samples)
        ws.send(JSON.stringify({
          type:  'input_audio_buffer.append',
          audio: b64,
        }))
      }

      source.connect(processor)
      processor.connect(ctx.destination)

      console.log('[Realtime] Mic started, sample rate:', ctx.sampleRate)
    } catch (e) {
      setError('Microphone access denied.')
      console.error('[Realtime] Mic error:', e)
    }
  }

  // ── Resample audio (linear interpolation) ─────────────────────────────────
  function resample(input, fromRate, toRate) {
    const ratio  = fromRate / toRate
    const length = Math.round(input.length / ratio)
    const output = new Float32Array(length)
    for (let i = 0; i < length; i++) {
      const pos    = i * ratio
      const index  = Math.floor(pos)
      const frac   = pos - index
      const a      = input[index] || 0
      const b      = input[Math.min(index + 1, input.length - 1)] || 0
      output[i]    = a + frac * (b - a)
    }
    return output
  }

  // ── Stop real-time session ────────────────────────────────────────────────
  const stop = useCallback(() => {
    // Stop mic
    if (processorRef.current) {
      processorRef.current.disconnect()
      processorRef.current = null
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach(t => t.stop())
      micStreamRef.current = null
    }

    // Close WebSocket
    if (wsRef.current) {
      wsRef.current.close()
      wsRef.current = null
    }

    // Reset audio scheduling
    activeSourcesRef.current.forEach(source => {
      try { source.stop() } catch {}
    })
    activeSourcesRef.current.clear()
    audioQueueRef.current = []
    nextPlayTimeRef.current = 0
    isPlayingRef.current    = false
    stopLipSyncLoop()

    setIsActive(false)
    setIsAISpeaking(false)
    onStatusChange?.('idle')
  }, [onStatusChange])

  // Cleanup on unmount
  useEffect(() => () => stop(), [stop])

  return {
    isActive,
    isAISpeaking,
    error,
    transcript,      // What user said (live)
    aiTranscript,    // What AI is saying (live)
    start,
    stop,
    stopSpeaking: interruptAI,
    mouthValueRef,
  }
}
