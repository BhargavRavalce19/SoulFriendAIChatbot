import { useState, useEffect } from 'react'
import { api } from '../utils/api.js'

function hueFor(name) {
  return [...(name || 'A')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360
}

export default function UserAvatar({ username, size = 32, onClick, className = '' }) {
  const [src, setSrc] = useState(null)
  const [failed, setFailed] = useState(false)
  const hue = hueFor(username)

  useEffect(() => {
    if (!username) return
    setSrc(null)
    setFailed(false)
    const url = api.profilePhotoUrl(username)
    const img = new Image()
    img.onload = () => setSrc(url)
    img.onerror = () => setFailed(true)
    img.src = url
  }, [username])

  const initial = (username || '?')[0].toUpperCase()

  const containerStyle = {
    width: size,
    height: size,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    overflow: 'hidden',
    userSelect: 'none',
  }

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={username}
        onClick={onClick}
        className={className}
        style={{
          ...containerStyle,
          objectFit: 'cover',
          border: `2px solid hsl(${hue},55%,38%)`,
        }}
      />
    )
  }

  return (
    <div
      onClick={onClick}
      className={className}
      style={{
        ...containerStyle,
        background: `linear-gradient(135deg,hsl(${hue},55%,32%),hsl(${hue + 40},55%,28%))`,
        border: `2px solid hsl(${hue},55%,38%)`,
        fontSize: size * 0.4,
        color: '#fff',
        fontWeight: 700,
      }}
    >
      {initial}
    </div>
  )
}
