import { useEffect, useCallback } from 'react'
import { useStore } from '../store/index.js'

const WS = () => `ws://${window.location.host}/ws`

let streamBuf = ''

// ── Singleton WebSocket ──────────────────────────────────────────
let _ws = null
let _pingTimer = null
let _initialized = false

function _connect() {
  if (_ws?.readyState === WebSocket.OPEN || _ws?.readyState === WebSocket.CONNECTING) return
  const sock = new WebSocket(WS())
  _ws = sock

  sock.onopen  = () => console.log('[WS] open')
  sock.onclose = () => {
    console.log('[WS] closed')
    setTimeout(_connect, 2500)
  }
  sock.onerror = (e) => console.error('[WS] error', e)

  sock.onmessage = ({ data }) => {
    let msg
    try { msg = JSON.parse(data) } catch { return }
    const s = useStore.getState()

    switch (msg.type) {
      case 'pong': break

      case 'status':
        s.setStatus(msg.state)
        if (msg.state === 'listening') s.setIsSpeaking(false)
        if (msg.state === 'speaking')  s.setIsSpeaking(true)
        break

      case 'session': {
        const { session_id, title } = msg
        s.setCurrentSid(session_id)
        if (title) s.upsertSession({ id: session_id, title, updated_at: new Date().toISOString() })
        break
      }

      case 'lang':
        s.setLang(msg.code, msg.badge)
        s.finalizeLastAI({ lang: msg.code })
        break

      case 'token':
        streamBuf += msg.text
        s.patchLastAI(streamBuf)
        // Bridge tokens to voice mode hook
        window.dispatchEvent(new CustomEvent('sf:voice:token', {
          detail: { type: 'token', text: msg.text, lang: s.langCode }
        }))
        break

      case 'done':
        s.finalizeLastAI({ streaming: false })
        s.setStatus('idle')
        // Signal voice hook that streaming is done
        window.dispatchEvent(new CustomEvent('sf:voice:token', {
          detail: { type: 'done', lang: s.langCode }
        }))
        streamBuf = ''
        break

      case 'sources':
        s.setLastSources(msg.items || [])
        break

      case 'tts':
        s.setTtsAudio(msg.data)
        s.setIsSpeaking(true)
        break

      case 'avatar':
        s.setAvatarVideo(msg.data)
        break

      case 'transcription':
        window.dispatchEvent(new CustomEvent('sf:transcript', { detail: msg }))
        break

      case 'error':
        window.dispatchEvent(new CustomEvent('sf:error', { detail: msg.msg }))
        s.setStatus('idle')
        streamBuf = ''
        break
    }
  }
}

function _initOnce() {
  if (_initialized) return
  _initialized = true
  _connect()
  _pingTimer = setInterval(() => {
    if (_ws?.readyState === WebSocket.OPEN)
      _ws.send(JSON.stringify({ type: 'ping' }))
  }, 20_000)

  // Voice mode bridge: useFreeVoice dispatches this event to send a question
  window.addEventListener('sf:voice:send', (e) => {
    const { text } = e.detail
    const s = useStore.getState()
    if (!s.user || !text) return
    streamBuf = ''
    s.appendMessage({ id: Date.now(),     role: 'user',      content: text })
    s.appendMessage({ id: Date.now() + 1, role: 'assistant', content: '', streaming: true })
    s.setStatus('thinking')
    s.setLastSources([])
    _send({
      type: 'chat', question: text,
      username:   s.user.username,
      session_id: s.currentSid,
      tts:        false,   // voice mode handles TTS itself via SpeechSynthesis
      avatar:     false,
    })
  })
}

function _send(payload) {
  if (_ws?.readyState === WebSocket.OPEN)
    _ws.send(JSON.stringify(payload))
}

// ── Hook (safe to call from multiple components) ─────────────────
export function useSocket() {
  useEffect(() => {
    _initOnce()
  }, [])

  const sendChat = useCallback((question) => {
    const s = useStore.getState()
    if (!s.user) return
    streamBuf = ''
    s.appendMessage({ id: Date.now(),     role: 'user',      content: question })
    s.appendMessage({ id: Date.now() + 1, role: 'assistant', content: '', streaming: true })
    s.setStatus('thinking')
    s.setLastSources([])
    _send({
      type: 'chat', question,
      username:   s.user.username,
      session_id: s.currentSid,
      tts:        s.ttsOn,
      avatar:     s.avatarOn,
    })
  }, [])

  const sendAudio = useCallback((arrayBuf) => {
    const bytes = new Uint8Array(arrayBuf)
    let bin = ''
    bytes.forEach(b => bin += String.fromCharCode(b))
    _send({ type: 'audio', data: btoa(bin) })
    useStore.getState().setStatus('transcribing')
  }, [])

  return { sendChat, sendAudio }
}
