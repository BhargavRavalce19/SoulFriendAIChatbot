import { useRef, useState, useCallback } from 'react'

export function useMic({ onReady }) {
  const mr     = useRef(null)
  const chunks = useRef([])
  const stream = useRef(null)
  const [active, setActive]   = useState(false)
  const [error,  setError]    = useState('')

  const start = useCallback(async () => {
    setError('')
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream.current, { mimeType: 'audio/webm' })
      mr.current = rec
      chunks.current = []
      rec.ondataavailable = e => { if (e.data.size > 0) chunks.current.push(e.data) }
      rec.onstop = async () => {
        const blob = new Blob(chunks.current, { type: 'audio/webm' })
        const buf  = await blob.arrayBuffer()
        onReady(buf)
        stream.current?.getTracks().forEach(t => t.stop())
      }
      rec.start(250)
      setActive(true)
    } catch {
      setError('Microphone access denied.')
    }
  }, [onReady])

  const stop = useCallback(() => {
    if (mr.current?.state === 'recording') mr.current.stop()
    setActive(false)
  }, [])

  return { active, error, start, stop }
}
