/**
 * DoodleBg.jsx — WhatsApp-style emoji doodle background
 * Scattered spiritual & friendly emojis at low opacity.
 */

const EMOJIS = [
  '🙏', '🕉️', '☮️', '🪔', '🌸', '🌺', '🌷', '🌼', '🌻',
  '🕯️', '✨', '⭐', '💫', '🌟', '☀️', '🌙', '❤️', '💜',
  '🪷', '🍃', '🌿', '🌱', '🦋', '🕊️', '📿', '🔔', '🎋',
  '💐', '🌾', '🪶',
]

// Deterministic pseudo-random based on seed
function seededRandom(seed) {
  let s = seed || 1
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

export default function DoodleBg({ opacity = 0.07, seed = 42, density = 60 }) {
  const rand = seededRandom(seed)
  const items = []

  // Use a rough grid for even distribution, with jitter
  const cols = Math.ceil(Math.sqrt(density * 1.6))
  const rows = Math.ceil(density / cols)
  const cellW = 100 / cols
  const cellH = 100 / rows

  let count = 0
  for (let r = 0; r < rows && count < density; r++) {
    for (let c = 0; c < cols && count < density; c++) {
      count++
      const emoji = EMOJIS[Math.floor(rand() * EMOJIS.length)]
      // center of cell + jitter
      const x = c * cellW + cellW / 2 + (rand() - 0.5) * cellW * 0.7
      const y = r * cellH + cellH / 2 + (rand() - 0.5) * cellH * 0.7
      const rotation = (rand() - 0.5) * 50
      const size = 18 + rand() * 22
      const itemOpacity = 0.55 + rand() * 0.45

      items.push(
        <span
          key={`${r}-${c}`}
          style={{
            position: 'absolute',
            left: `${x}%`,
            top: `${y}%`,
            fontSize: size,
            transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
            opacity: itemOpacity,
            filter: 'grayscale(0.3)',
            userSelect: 'none',
            lineHeight: 1,
          }}
        >
          {emoji}
        </span>
      )
    }
  }

  return (
    <div
      className="pointer-events-none select-none"
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        opacity,
        zIndex: 0,
      }}
    >
      {items}
    </div>
  )
}
