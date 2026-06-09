/**
 * AvatarPanel.jsx — Avatar mode with voice pipeline (like Live Voice)
 *
 * Uses the realtime PCM voice hook:
 *   Browser SpeechRecognition -> Groq streaming -> Groq TTS -> AudioContext
 * The canvas mouth is driven by the live playback analyser.
 */

import { useRef, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Square, Mic, MicOff } from 'lucide-react'
import { useFreeVoice } from '../hooks/useFreeVoice.js'
import DoodleBg from './DoodleBg.jsx'

/* ── 2D Hindu Guru Avatar — Full body seated in lotus pose ── */
function AvatarFace({ state, mouthValueRef }) {
  const canvasRef = useRef(null)
  const rafRef    = useRef(null)
  const tRef      = useRef(0)
  const jawRef    = useRef(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const W = 260, H = 380
    canvas.width = W; canvas.height = H

    function draw() {
      tRef.current += 0.028
      const t = tRef.current
      const mouthValue = Math.max(0, Math.min(1, mouthValueRef?.current || 0))
      jawRef.current += (mouthValue - jawRef.current) * 0.1
      const jawValue = jawRef.current
      ctx.clearRect(0, 0, W, H)

      const cx = W / 2

      // ── Constants & bob ──
      const headBob = state === 'listening' ? Math.sin(t * 1.5) * 1.2 : Math.sin(t * 0.7) * 0.7
      const headY   = 76 + headBob   // head center Y
      const headW   = 48, headH = 57 // head radius
      const shoulderY = headY + headH + 10  // ~143
      const torsoH    = 88
      const torsoW    = 44
      const rockTopY  = shoulderY + torsoH + 12  // where rock surface starts ~243
      const kneeY     = rockTopY - 10            // knees sit on rock
      const kneeSpan  = 82                       // half-width of knee spread

      // === LAYER 1: Halo glow =========================================
      const haloColor = state==='speaking' ? 'rgba(255,165,0,0.22)'
        : state==='listening' ? 'rgba(255,200,80,0.17)'
        : state==='thinking'  ? 'rgba(255,220,100,0.14)'
        : 'rgba(255,165,0,0.09)'
      const halo = ctx.createRadialGradient(cx, headY, 10, cx, headY, 110)
      halo.addColorStop(0, haloColor); halo.addColorStop(1, 'transparent')
      ctx.fillStyle = halo; ctx.fillRect(0, 0, W, H)
      ctx.save()
      ctx.beginPath(); ctx.arc(cx, headY - 5, 78, 0, Math.PI*2)
      ctx.strokeStyle = `rgba(255,190,40,${state==='speaking'?0.38:0.14})`
      ctx.lineWidth = 1.8; ctx.setLineDash([5,5]); ctx.stroke(); ctx.setLineDash([]); ctx.restore()

      // === LAYER 2: Rock / stone seat ================================
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(cx - 108, rockTopY + 18)
      ctx.bezierCurveTo(cx-115, rockTopY+2, cx-90, rockTopY-14, cx-50, rockTopY-10)
      ctx.bezierCurveTo(cx-22, rockTopY-20, cx+22, rockTopY-20, cx+50, rockTopY-10)
      ctx.bezierCurveTo(cx+90, rockTopY-14, cx+115, rockTopY+2, cx+108, rockTopY+18)
      ctx.bezierCurveTo(cx+112, rockTopY+48, cx+90, H-15, cx+60, H-8)
      ctx.bezierCurveTo(cx+20, H-2, cx-20, H-2, cx-60, H-8)
      ctx.bezierCurveTo(cx-90, H-15, cx-112, rockTopY+48, cx-108, rockTopY+18)
      const rockG = ctx.createLinearGradient(cx, rockTopY-14, cx, H)
      rockG.addColorStop(0, '#7B3E1A'); rockG.addColorStop(0.3, '#5C2C0C'); rockG.addColorStop(1, '#351608')
      ctx.fillStyle = rockG; ctx.fill()
      // Rock highlight edge
      ctx.beginPath()
      ctx.moveTo(cx-108, rockTopY+18)
      ctx.bezierCurveTo(cx-90, rockTopY-14, cx, rockTopY-22, cx+90, rockTopY-14)
      ctx.bezierCurveTo(cx+108, rockTopY+2, cx+108, rockTopY+18, cx+108, rockTopY+18)
      ctx.strokeStyle = 'rgba(180,100,50,0.35)'; ctx.lineWidth = 2; ctx.stroke()
      ctx.restore()

      // === LAYER 3: Lower body — saffron dhoti over lotus legs =======
      // Lotus legs main mass
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(cx - kneeSpan, kneeY)
      ctx.bezierCurveTo(cx-kneeSpan-8, kneeY+12, cx-kneeSpan-6, kneeY+35, cx-kneeSpan+10, kneeY+40)
      ctx.bezierCurveTo(cx-40, kneeY+46, cx+40, kneeY+46, cx+kneeSpan-10, kneeY+40)
      ctx.bezierCurveTo(cx+kneeSpan+6, kneeY+35, cx+kneeSpan+8, kneeY+12, cx+kneeSpan, kneeY)
      ctx.bezierCurveTo(cx+50, kneeY-10, cx+20, kneeY-18, cx, kneeY-16)
      ctx.bezierCurveTo(cx-20, kneeY-18, cx-50, kneeY-10, cx-kneeSpan, kneeY)
      const dhotiG = ctx.createLinearGradient(cx, kneeY-18, cx, kneeY+46)
      dhotiG.addColorStop(0, '#FF9010'); dhotiG.addColorStop(0.5, '#E87000'); dhotiG.addColorStop(1, '#C85800')
      ctx.fillStyle = dhotiG; ctx.fill()
      // Dhoti folds
      ctx.strokeStyle = 'rgba(160,55,0,0.3)'; ctx.lineWidth = 1.4
      for (const fx of [-50,-28,0,28,50]) {
        ctx.beginPath()
        ctx.moveTo(cx+fx*0.5, kneeY-12)
        ctx.quadraticCurveTo(cx+fx, kneeY+14, cx+fx*0.8, kneeY+40)
        ctx.stroke()
      }
      // Left foot sole peeking out
      ctx.beginPath()
      ctx.ellipse(cx+kneeSpan-14, kneeY+38, 18, 9, 0.3, 0, Math.PI*2)
      ctx.fillStyle = '#C07040'; ctx.fill()
      // Right foot sole
      ctx.beginPath()
      ctx.ellipse(cx-kneeSpan+14, kneeY+38, 18, 9, -0.3, 0, Math.PI*2)
      ctx.fillStyle = '#C07040'; ctx.fill()
      ctx.restore()

      // === LAYER 4: Torso — bare muscular chest =====================
      const torsoTopY = shoulderY
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(cx - torsoW, torsoTopY)
      ctx.bezierCurveTo(cx-torsoW-8, torsoTopY+30, cx-torsoW-6, torsoTopY+60, cx-torsoW+8, torsoTopY+torsoH)
      ctx.lineTo(cx+torsoW-8, torsoTopY+torsoH)
      ctx.bezierCurveTo(cx+torsoW+6, torsoTopY+60, cx+torsoW+8, torsoTopY+30, cx+torsoW, torsoTopY)
      ctx.quadraticCurveTo(cx, torsoTopY-8, cx-torsoW, torsoTopY)
      const bodyG = ctx.createLinearGradient(cx-torsoW, torsoTopY, cx+torsoW, torsoTopY)
      bodyG.addColorStop(0, '#B06A30'); bodyG.addColorStop(0.3, '#CC8040')
      bodyG.addColorStop(0.5,'#D89050'); bodyG.addColorStop(0.7,'#CC8040')
      bodyG.addColorStop(1, '#B06A30')
      ctx.fillStyle = bodyG; ctx.fill()
      // Chest muscle definition
      const bodyShad = ctx.createLinearGradient(cx, torsoTopY, cx, torsoTopY+torsoH)
      bodyShad.addColorStop(0,'rgba(255,200,120,0.12)'); bodyShad.addColorStop(0.4,'transparent')
      bodyShad.addColorStop(1,'rgba(60,25,5,0.22)')
      ctx.fillStyle = bodyShad; ctx.fill()
      ctx.restore()

      // === LAYER 5: Left arm =========================================
      const lShoulderX = cx - torsoW + 4, lShoulderY = torsoTopY + 12
      const lElbowX = cx - kneeSpan + 8, lElbowY = kneeY - 28
      const lHandX  = cx - kneeSpan + 2, lHandY  = kneeY + 2
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(lShoulderX - 14, lShoulderY)
      ctx.bezierCurveTo(lShoulderX-20, lElbowY-10, lElbowX-12, lElbowY+5, lElbowX-10, lElbowY+18)
      ctx.bezierCurveTo(lElbowX-6, lHandY-5, lHandX-10, lHandY+5, lHandX-12, lHandY+18)
      ctx.lineTo(lHandX+8, lHandY+18)
      ctx.bezierCurveTo(lHandX+6, lHandY, lElbowX+8, lElbowY+14, lElbowX+10, lElbowY)
      ctx.bezierCurveTo(lShoulderX+6, lElbowY-14, lShoulderX+10, lShoulderY+8, lShoulderX+10, lShoulderY)
      ctx.fillStyle = bodyG; ctx.fill()
      // Hand (left) - open resting palm
      ctx.beginPath()
      ctx.ellipse(lHandX - 2, lHandY + 24, 14, 10, 0.1, 0, Math.PI*2)
      ctx.fillStyle = '#C07840'; ctx.fill()
      ctx.restore()

      // === LAYER 6: Right arm ========================================
      const rShoulderX = cx + torsoW - 4, rShoulderY = torsoTopY + 12
      const rElbowX = cx + kneeSpan - 8, rElbowY = kneeY - 28
      const rHandX  = cx + kneeSpan - 2, rHandY  = kneeY + 2
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(rShoulderX + 14, rShoulderY)
      ctx.bezierCurveTo(rShoulderX+20, rElbowY-10, rElbowX+12, rElbowY+5, rElbowX+10, rElbowY+18)
      ctx.bezierCurveTo(rElbowX+6, rHandY-5, rHandX+10, rHandY+5, rHandX+12, rHandY+18)
      ctx.lineTo(rHandX-8, rHandY+18)
      ctx.bezierCurveTo(rHandX-6, rHandY, rElbowX-8, rElbowY+14, rElbowX-10, rElbowY)
      ctx.bezierCurveTo(rShoulderX-6, rElbowY-14, rShoulderX-10, rShoulderY+8, rShoulderX-10, rShoulderY)
      ctx.fillStyle = bodyG; ctx.fill()
      // Hand (right)
      ctx.beginPath()
      ctx.ellipse(rHandX + 2, rHandY + 24, 14, 10, -0.1, 0, Math.PI*2)
      ctx.fillStyle = '#C07840'; ctx.fill()
      ctx.restore()

      // === LAYER 7: Saffron cloth draped over left shoulder =========
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(cx - torsoW - 10, torsoTopY + 5)
      ctx.bezierCurveTo(cx-torsoW+5, torsoTopY-5, cx-10, torsoTopY+20, cx+10, torsoTopY+18)
      ctx.bezierCurveTo(cx+torsoW-8, torsoTopY+15, cx+torsoW+4, torsoTopY+8, cx+torsoW+16, torsoTopY+22)
      ctx.bezierCurveTo(cx+torsoW+20, torsoTopY+50, cx+torsoW+10, torsoTopY+torsoH, cx+torsoW-10, torsoTopY+torsoH+4)
      ctx.lineTo(cx, torsoTopY+torsoH+4)
      ctx.bezierCurveTo(cx-8, torsoTopY+torsoH-10, cx-24, torsoTopY+45, cx-28, torsoTopY+30)
      ctx.bezierCurveTo(cx-30, torsoTopY+18, cx-torsoW-14, torsoTopY+16, cx-torsoW-10, torsoTopY+5)
      const clothG = ctx.createLinearGradient(cx-torsoW-10, torsoTopY, cx+torsoW+16, torsoTopY+torsoH)
      clothG.addColorStop(0, '#FF9820'); clothG.addColorStop(0.5, '#EE7C00'); clothG.addColorStop(1,'#D06000')
      ctx.fillStyle = clothG; ctx.fill()
      // Cloth folds
      ctx.strokeStyle='rgba(180,65,0,0.28)'; ctx.lineWidth=1.2
      ctx.beginPath(); ctx.moveTo(cx-torsoW+2, torsoTopY+12); ctx.quadraticCurveTo(cx-22, torsoTopY+35, cx-26, torsoTopY+65); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(cx+torsoW+5, torsoTopY+18); ctx.quadraticCurveTo(cx+torsoW+12, torsoTopY+48, cx+torsoW-2, torsoTopY+torsoH); ctx.stroke()
      ctx.restore()

      // === LAYER 8: Wrist Rudraksha bracelets =======================
      const drawBracelet = (wx, wy, angle) => {
        ctx.save()
        ctx.translate(wx, wy); ctx.rotate(angle)
        const bc = 10
        for (let i = 0; i < bc; i++) {
          const a = (i/bc)*Math.PI*2
          const bx2 = Math.cos(a)*11, by2 = Math.sin(a)*5
          const bg2 = ctx.createRadialGradient(bx2-0.5, by2-0.5, 0.3, bx2, by2, 3.5)
          bg2.addColorStop(0,'#B05828'); bg2.addColorStop(1,'#5C2000')
          ctx.beginPath(); ctx.arc(bx2, by2, 3.5, 0, Math.PI*2)
          ctx.fillStyle = bg2; ctx.fill()
          ctx.strokeStyle='rgba(40,10,0,0.5)'; ctx.lineWidth=0.5; ctx.stroke()
        }
        ctx.restore()
      }
      drawBracelet(lHandX - 2, lHandY + 8, 0.1)
      drawBracelet(rHandX + 2, rHandY + 8, -0.1)

      // === LAYER 9: Neck ============================================
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(cx-13, headY+headH-16)
      ctx.lineTo(cx-11, shoulderY+6)
      ctx.lineTo(cx+11, shoulderY+6)
      ctx.lineTo(cx+13, headY+headH-16)
      const neckG = ctx.createLinearGradient(cx-13, 0, cx+13, 0)
      neckG.addColorStop(0,'#A06030'); neckG.addColorStop(0.5,'#C07A44'); neckG.addColorStop(1,'#A06030')
      ctx.fillStyle = neckG; ctx.fill()
      ctx.restore()

      // === LAYER 10: Full Rudraksha Mala ============================
      ctx.save()
      const beadN   = 40, beadR = 3.8
      const malaLX  = cx - 58, malaRX = cx + 58
      const malaTopY2 = shoulderY + 4
      const malaDrop  = 72
      for (let i = 0; i < beadN; i++) {
        const p   = i / (beadN - 1)
        const sag = 1 - (2*p - 1)*(2*p - 1)
        const bx  = malaLX + (malaRX - malaLX) * p
        const by  = malaTopY2 + malaDrop * sag
        // Shadow
        ctx.beginPath(); ctx.arc(bx+1, by+1.5, beadR, 0, Math.PI*2)
        ctx.fillStyle='rgba(30,10,0,0.3)'; ctx.fill()
        // Bead
        const bg = ctx.createRadialGradient(bx-1, by-1, 0.4, bx, by, beadR)
        bg.addColorStop(0,'#BB5E22'); bg.addColorStop(0.5,'#8B3608'); bg.addColorStop(1,'#501800')
        ctx.beginPath(); ctx.arc(bx, by, beadR, 0, Math.PI*2)
        ctx.fillStyle = bg; ctx.fill()
        // Texture ridges
        ctx.strokeStyle='rgba(35,10,0,0.55)'; ctx.lineWidth=0.55
        for (let l=0;l<3;l++){
          const ang=(l/3)*Math.PI
          ctx.beginPath()
          ctx.moveTo(bx+Math.cos(ang)*beadR*0.8, by+Math.sin(ang)*beadR*0.8)
          ctx.lineTo(bx-Math.cos(ang)*beadR*0.8, by-Math.sin(ang)*beadR*0.8)
          ctx.stroke()
        }
      }
      // Guru bead at lowest point
      const gbx=cx, gby=malaTopY2+malaDrop+8
      const gbg=ctx.createRadialGradient(gbx-2,gby-2,1,gbx,gby,7)
      gbg.addColorStop(0,'#C86020'); gbg.addColorStop(1,'#5C2000')
      ctx.beginPath(); ctx.arc(gbx, gby, 7, 0, Math.PI*2)
      ctx.fillStyle=gbg; ctx.fill()
      ctx.strokeStyle='rgba(35,10,0,0.6)'; ctx.lineWidth=0.8; ctx.stroke()
      ctx.restore()

      // === LAYER 11: Head ===========================================
      ctx.save()
      ctx.beginPath(); ctx.ellipse(cx, headY, headW, headH, 0, 0, Math.PI*2)
      const faceG = ctx.createRadialGradient(cx-10, headY-20, 8, cx, headY, headW*1.4)
      faceG.addColorStop(0,'#DCA070'); faceG.addColorStop(0.4,'#C88050')
      faceG.addColorStop(0.8,'#B06838'); faceG.addColorStop(1,'#8A4820')
      ctx.fillStyle = faceG; ctx.fill()
      ctx.save(); ctx.clip()
      const sideS=ctx.createLinearGradient(cx-headW,headY,cx+headW,headY)
      sideS.addColorStop(0,'rgba(40,15,0,0.22)'); sideS.addColorStop(0.18,'transparent')
      sideS.addColorStop(0.82,'transparent'); sideS.addColorStop(1,'rgba(40,15,0,0.22)')
      ctx.fillStyle=sideS; ctx.fillRect(cx-headW,headY-headH,headW*2,headH*2); ctx.restore()
      ctx.restore()

      // === LAYER 12: Ears ===========================================
      for (const s of [-1,1]) {
        const ex = cx + s*(headW-2)
        ctx.save()
        ctx.beginPath(); ctx.ellipse(ex, headY-2, 8, 12, s*0.12, 0, Math.PI*2)
        ctx.fillStyle='#B87040'; ctx.fill()
        ctx.beginPath(); ctx.ellipse(ex+s*1, headY-2, 4.5, 7, 0, 0, Math.PI*2)
        ctx.fillStyle='#A06030'; ctx.fill()
        ctx.restore()
      }

      // === LAYER 13: White hair (sides & back visible) ==============
      ctx.save()
      // Back/side hair arc
      ctx.beginPath()
      ctx.moveTo(cx - headW + 2, headY - 10)
      ctx.bezierCurveTo(cx-headW-5, headY-headH*0.5, cx-headW, headY-headH+2, cx-headW+20, headY-headH-2)
      ctx.bezierCurveTo(cx-10, headY-headH-12, cx+10, headY-headH-12, cx+headW-20, headY-headH-2)
      ctx.bezierCurveTo(cx+headW, headY-headH+2, cx+headW+5, headY-headH*0.5, cx+headW-2, headY-10)
      ctx.lineWidth=12; ctx.strokeStyle='#E8E4DA'; ctx.lineCap='round'; ctx.stroke()
      ctx.lineWidth=8; ctx.strokeStyle='#F0ECE4'; ctx.stroke()
      // Hair strands
      ctx.lineWidth=2; ctx.strokeStyle='rgba(200,195,185,0.5)'
      for(let i=-2;i<=2;i++){
        const sx=cx+i*15, sy=headY-headH-4
        ctx.beginPath()
        ctx.moveTo(sx, sy)
        ctx.quadraticCurveTo(sx+i*4, sy+16, sx+i*2, sy+30)
        ctx.stroke()
      }
      // Small white topknot
      ctx.beginPath()
      ctx.ellipse(cx, headY-headH+2, 9, 6, 0, 0, Math.PI*2)
      const knG=ctx.createRadialGradient(cx-2,headY-headH,1,cx,headY-headH+2,9)
      knG.addColorStop(0,'#F5F2EC'); knG.addColorStop(1,'#D8D4C8')
      ctx.fillStyle=knG; ctx.fill()
      ctx.restore()

      // === LAYER 14: Beard ==========================================
      ctx.save()
      const bty = headY + 28
      ctx.beginPath()
      ctx.moveTo(cx-44, bty)
      ctx.bezierCurveTo(cx-52, bty+30, cx-34, bty+65, cx-16, bty+86)
      ctx.quadraticCurveTo(cx, bty+98+Math.sin(t*0.55)*3, cx+16, bty+86)
      ctx.bezierCurveTo(cx+34, bty+65, cx+52, bty+30, cx+44, bty)
      ctx.bezierCurveTo(cx+24, bty+10, cx+8, bty+5, cx, bty+4)
      ctx.bezierCurveTo(cx-8, bty+5, cx-24, bty+10, cx-44, bty)
      const beardG=ctx.createLinearGradient(cx,bty,cx,bty+96)
      beardG.addColorStop(0,'#EEEAE0'); beardG.addColorStop(0.4,'#E4DED4')
      beardG.addColorStop(1,'#CAC4B8')
      ctx.fillStyle=beardG; ctx.fill()
      ctx.strokeStyle='rgba(188,182,172,0.5)'; ctx.lineWidth=1.1
      for(let i=-3;i<=3;i++){
        ctx.beginPath()
        ctx.moveTo(cx+i*6, bty+5)
        ctx.bezierCurveTo(cx+i*8+Math.sin(t*0.35+i)*2, bty+40,
          cx+i*7+Math.sin(t*0.25+i)*2.5, bty+72, cx+i*4, bty+93)
        ctx.stroke()
      }
      ctx.restore()

      // === LAYER 15: Mustache =======================================
      const mouthY = headY + 24
      ctx.save()
      ctx.lineWidth=5; ctx.lineCap='round'; ctx.strokeStyle='#E0DBD0'
      ctx.beginPath()
      ctx.moveTo(cx-18, mouthY-4)
      ctx.bezierCurveTo(cx-11, mouthY-11, cx-3, mouthY-7, cx, mouthY-5)
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(cx+18, mouthY-4)
      ctx.bezierCurveTo(cx+11, mouthY-11, cx+3, mouthY-7, cx, mouthY-5)
      ctx.stroke()
      ctx.restore()

      // === LAYER 16: Mouth / lip-sync ===============================
      ctx.save()
      const mouthStage = mouthValue < 0.1 ? 'idle'
        : mouthValue < 0.3 ? 'soft'
        : mouthValue < 0.6 ? 'medium'
        : 'strong'

      if (mouthStage !== 'idle') {
        const mouthHeight = 2 + jawValue * 18
        const mouthWidth = 10 + mouthValue * 13
        const lipCurve = 1 + mouthValue * 4

        ctx.beginPath()
        ctx.moveTo(cx - mouthWidth, mouthY)
        ctx.bezierCurveTo(cx - mouthWidth * 0.45, mouthY + mouthHeight + lipCurve, cx + mouthWidth * 0.45, mouthY + mouthHeight + lipCurve, cx + mouthWidth, mouthY)
        ctx.bezierCurveTo(cx + mouthWidth * 0.4, mouthY - lipCurve, cx - mouthWidth * 0.4, mouthY - lipCurve, cx - mouthWidth, mouthY)
        ctx.fillStyle = '#602010'
        ctx.fill()

        ctx.beginPath()
        ctx.ellipse(cx, mouthY + mouthHeight * 0.42, 3.5 + mouthValue * 3, 1.4 + jawValue * 2.6, 0, 0, Math.PI)
        ctx.fillStyle = '#A03838'
        ctx.fill()

        ctx.strokeStyle = `rgba(138,58,32,${0.18 + mouthValue * 0.24})`
        ctx.lineWidth = 1.2
        for (const s of [-1, 1]) {
          ctx.beginPath()
          ctx.moveTo(cx + s * 18, mouthY + 3)
          ctx.quadraticCurveTo(cx + s * 24, mouthY + 5 + mouthValue * 4, cx + s * 29, mouthY + 2)
          ctx.stroke()
        }
      } else if (state === 'listening') {
        ctx.beginPath()
        ctx.moveTo(cx-11, mouthY); ctx.quadraticCurveTo(cx, mouthY+5, cx+11, mouthY)
        ctx.strokeStyle='#8A3A20'; ctx.lineWidth=2; ctx.lineCap='round'; ctx.stroke()
      } else if (state === 'thinking') {
        ctx.beginPath(); ctx.moveTo(cx-8, mouthY+2); ctx.lineTo(cx+8, mouthY+2)
        ctx.strokeStyle='#8A3A20'; ctx.lineWidth=2.5; ctx.lineCap='round'; ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.moveTo(cx-12, mouthY-1); ctx.quadraticCurveTo(cx, mouthY+6, cx+12, mouthY-1)
        ctx.strokeStyle='#8A3A20'; ctx.lineWidth=2; ctx.lineCap='round'; ctx.stroke()
      }
      ctx.restore()

      // === LAYER 17: Eyebrows ========================================
      const browY = headY - 24
      const browLift = state==='listening'?3:state==='thinking'?5:0
      ctx.save(); ctx.lineWidth=5; ctx.lineCap='round'
      ctx.strokeStyle='#E8E4DA'
      for(const s of[-1,1]){
        ctx.beginPath()
        ctx.moveTo(cx+s*32, browY-browLift)
        ctx.quadraticCurveTo(cx+s*19, browY-9-browLift, cx+s*7, browY-browLift)
        ctx.stroke()
      }
      ctx.strokeStyle='rgba(70,35,8,0.22)'; ctx.lineWidth=1
      for(const s of[-1,1]){
        ctx.beginPath()
        ctx.moveTo(cx+s*32, browY-browLift+3)
        ctx.quadraticCurveTo(cx+s*19, browY-9-browLift+3, cx+s*7, browY-browLift+3)
        ctx.stroke()
      }
      ctx.restore()

      // === LAYER 18: Eyes ============================================
      const eyeY = headY - 11
      const blink = Math.sin(t*0.32) > 0.95
      const eyeH = blink ? 1 : (state==='thinking' ? 3.5 : 5)
      for(const s of[-1,1]){
        const ex = cx + s*21
        ctx.save()
        ctx.beginPath(); ctx.ellipse(ex, eyeY+1, 10, eyeH+3, 0, 0, Math.PI*2)
        ctx.fillStyle='rgba(55,22,4,0.22)'; ctx.fill()
        ctx.beginPath(); ctx.ellipse(ex, eyeY, 8.5, eyeH, 0, 0, Math.PI*2)
        ctx.fillStyle='#F3EAD6'; ctx.fill()
        if(!blink){
          ctx.beginPath(); ctx.arc(ex, eyeY, 5, 0, Math.PI*2)
          ctx.fillStyle='#1A0800'; ctx.fill()
          ctx.beginPath(); ctx.arc(ex, eyeY, 2.8, 0, Math.PI*2)
          ctx.fillStyle='#060200'; ctx.fill()
          ctx.beginPath(); ctx.arc(ex+2, eyeY-2, 1.6, 0, Math.PI*2)
          ctx.fillStyle='rgba(255,255,255,0.85)'; ctx.fill()
          ctx.beginPath()
          ctx.moveTo(ex-8.5, eyeY-eyeH+0.5); ctx.quadraticCurveTo(ex, eyeY-eyeH-3, ex+8.5, eyeY-eyeH+0.5)
          ctx.strokeStyle='rgba(55,22,4,0.8)'; ctx.lineWidth=2; ctx.stroke()
        }
        ctx.restore()
      }

      // === LAYER 19: Nose ============================================
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(cx, headY-4)
      ctx.bezierCurveTo(cx+4, headY+4, cx+9, headY+9, cx+6, headY+16)
      ctx.moveTo(cx, headY-4)
      ctx.bezierCurveTo(cx-4, headY+4, cx-9, headY+9, cx-6, headY+16)
      ctx.strokeStyle='rgba(90,45,10,0.48)'; ctx.lineWidth=1.7; ctx.lineCap='round'; ctx.stroke()
      ctx.beginPath(); ctx.ellipse(cx, headY+16, 5.5, 3.5, 0, 0, Math.PI*2)
      ctx.fillStyle='rgba(90,45,10,0.12)'; ctx.fill()
      ctx.restore()

      // === LAYER 20: Red Tilak (just red mark) =======================
      ctx.save()
      ctx.beginPath(); ctx.ellipse(cx, headY-38, 3.5, 6, 0, 0, Math.PI*2)
      const tilG=ctx.createLinearGradient(cx,headY-44,cx,headY-32)
      tilG.addColorStop(0,'#FF1010'); tilG.addColorStop(0.5,'#CC0000'); tilG.addColorStop(1,'#880000')
      ctx.fillStyle=tilG; ctx.fill()
      ctx.beginPath(); ctx.arc(cx, headY-31, 2.2, 0, Math.PI*2)
      ctx.fillStyle='#EE1010'; ctx.fill()
      ctx.restore()

      // === LAYER 21: State effects ===================================
      const effEyeY = eyeY
      if (state === 'listening') {
        for(let w=0;w<3;w++){
          const p=((t*1.2+w*0.33)%1), rr=8+p*16, al=(1-p)*0.42
          ctx.beginPath(); ctx.arc(cx-66, effEyeY+2, rr, -0.55, 0.55)
          ctx.strokeStyle=`rgba(255,160,0,${al})`; ctx.lineWidth=1.7; ctx.stroke()
          ctx.beginPath(); ctx.arc(cx+66, effEyeY+2, rr, Math.PI-0.55, Math.PI+0.55)
          ctx.strokeStyle=`rgba(255,160,0,${al})`; ctx.lineWidth=1.7; ctx.stroke()
        }
      }
      if (mouthValue > 0.12) {
        for(let w=0;w<3;w++){
          const p=((t*1.5+w*0.33)%1), rr=18+p*28, al=(1-p)*0.28
          ctx.beginPath(); ctx.arc(cx, mouthY+8, rr, 0.25, Math.PI-0.25)
          ctx.strokeStyle=`rgba(255,145,0,${al * mouthValue})`; ctx.lineWidth=1.5; ctx.stroke()
        }
      }
      if (state === 'thinking') {
        // ── 1. Pulsing golden halo rings ────────────────────────────
        for (let r = 0; r < 3; r++) {
          const pulse = 0.5 + 0.5 * Math.sin(t * 2.2 + r * 1.1)
          const rr = 72 + r * 24 + pulse * 7
          const al = (0.22 - r * 0.05) * (0.55 + 0.45 * Math.sin(t * 1.6 + r * 0.9))
          ctx.beginPath()
          ctx.arc(cx, headY - 4, rr, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(255,210,50,${al})`
          ctx.lineWidth = 1.6
          ctx.stroke()
        }

        // ── 2. Large OM glyph floating above head ───────────────────
        const omScale = 0.88 + 0.12 * Math.sin(t * 1.1)
        const omAlpha = 0.72 + 0.28 * Math.sin(t * 1.4)
        const omY = headY - headH - 38 + Math.sin(t * 0.75) * 6
        ctx.save()
        ctx.globalAlpha = omAlpha
        ctx.font = `bold ${Math.round(30 * omScale)}px serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.shadowColor = 'rgba(255,200,30,0.9)'
        ctx.shadowBlur = 18
        ctx.fillStyle = '#FFD700'
        ctx.fillText('ॐ', cx, omY)
        // Subtle second pass for stronger glow
        ctx.globalAlpha = omAlpha * 0.35
        ctx.shadowBlur = 28
        ctx.fillText('ॐ', cx, omY)
        ctx.restore()

        // ── 3. Outer orbit — 6 spiritual glyphs (clockwise) ─────────
        const outerSymbols = ['✦', '☸', '✸', '✡', '☽', '✦']
        for (let i = 0; i < 6; i++) {
          const angle = (i / 6) * Math.PI * 2 + t * 0.55
          const orbitR = 94
          const sx = cx + Math.cos(angle) * orbitR
          const sy = (headY - 4) + Math.sin(angle) * orbitR * 0.52
          const sa = 0.35 + 0.65 * ((Math.sin(t * 1.8 + i * 1.05) + 1) / 2)
          ctx.save()
          ctx.globalAlpha = sa
          ctx.font = '13px sans-serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.shadowColor = 'rgba(255,200,60,0.7)'
          ctx.shadowBlur = 7
          ctx.fillStyle = '#FFE066'
          ctx.fillText(outerSymbols[i], sx, sy)
          ctx.restore()
        }

        // ── 4. Inner orbit — 4 spiritual emojis (counter-clockwise) ─
        const innerSymbols = ['🕉️', '🪷', '💫', '✨']
        for (let i = 0; i < 4; i++) {
          const angle = (i / 4) * Math.PI * 2 - t * 0.42 + Math.PI / 4
          const orbitR = 58
          const sx = cx + Math.cos(angle) * orbitR
          const sy = (headY - 4) + Math.sin(angle) * orbitR * 0.5
          const sa = 0.45 + 0.55 * ((Math.sin(t * 2.1 + i * 1.57) + 1) / 2)
          ctx.save()
          ctx.globalAlpha = sa
          ctx.font = '13px serif'
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(innerSymbols[i], sx, sy)
          ctx.restore()
        }

        // ── 5. Rising golden sparkle particles ───────────────────────
        for (let p = 0; p < 10; p++) {
          const phase = ((t * 0.55 + p * 0.1) % 1)
          const px = cx + (Math.sin(p * 2.3 + t * 0.3) * 38)
          const py = headY - headH - phase * 90 - 10
          // Fade in then out over the rise
          const pa = phase < 0.5 ? (phase / 0.5) : ((1 - phase) / 0.5)
          const pr = 1.2 + phase * 2.2
          ctx.save()
          ctx.globalAlpha = pa * 0.65
          ctx.beginPath()
          ctx.arc(px, py, pr, 0, Math.PI * 2)
          ctx.fillStyle = `hsl(${42 + p * 9}, 95%, 62%)`
          ctx.shadowColor = `hsl(${42 + p * 9}, 95%, 62%)`
          ctx.shadowBlur = 5
          ctx.fill()
          ctx.restore()
        }
      }

      rafRef.current = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(rafRef.current)
  }, [state, mouthValueRef])

  return <canvas ref={canvasRef} style={{ width: 260, height: 380 }} />
}

/* ── Animated waveform bars ── */
function Waveform({ active, color }) {
  return (
    <div className="flex items-center gap-0.5" style={{ height: 20 }}>
      {Array.from({ length: 9 }).map((_, i) => (
        <motion.div key={i} className="wave-bar rounded-full"
          style={{ background: color, height: 20 }}
          animate={active ? { scaleY: [0.25, 1.6, 0.25], opacity: [0.4, 1, 0.4] } : { scaleY: 0.25, opacity: 0.2 }}
          transition={{ duration: 0.75, repeat: Infinity, delay: i * 0.07, ease: 'easeInOut' }} />
      ))}
    </div>
  )
}

/* ── Orbiting ring decoration ── */
function Rings({ speaking }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
      {[80, 130, 185].map((s, i) => (
        <div key={i} className="absolute rounded-full"
          style={{
            width: s, height: s,
            border: `1px solid rgba(112,96,255,${speaking ? 0.18 - i * 0.04 : 0.06 - i * 0.01})`,
            animation: `spin ${8 + i * 5}s linear infinite ${i % 2 ? 'reverse' : ''}`,
            transition: 'border-color 0.6s',
          }} />
      ))}
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
    </div>
  )
}

const LANG_OPTIONS = [
  { code: 'hi-IN', label: 'हिंदी', flag: '🇮🇳' },
  { code: 'en-US', label: 'English', flag: '🌐' },
  { code: 'gu-IN', label: 'ગુજ', flag: '🪔' },
]


const STATE_INFO = {
  idle:      { text: 'Ready',        color: '#3C3C60' },
  listening: { text: 'Listening…',   color: '#20D4A0' },
  thinking:  { text: 'Thinking…',    color: '#F0C040' },
  speaking:  { text: 'Speaking…',    color: '#7060FF' },
}

export default function AvatarPanel() {
  const [voiceLang, setVoiceLang] = useState('hi-IN')
  const [avatarState, setAvatarState] = useState('idle')
  const [userText, setUserText] = useState('')
  const [aiText, setAIText] = useState('')

  const {
    isActive, isListening, isSpeaking, error, supported,
    liveTranscript, aiLive,
    start, stop, stopSpeaking, mouthValueRef,
  } = useFreeVoice({
    lang: voiceLang,
    onStatusChange: (s) => setAvatarState(s === 'idle' ? 'idle' : s),
    onTranscript: (text) => setUserText(text),
    onAIWord: () => {},
  })

  // Auto-start voice when panel mounts
  useEffect(() => {
    const t = setTimeout(() => start(), 300)
    return () => { clearTimeout(t); stop() }
  }, [])

  const currentState = avatarState
  const info = STATE_INFO[currentState] || STATE_INFO.idle
  const showUserText = liveTranscript || userText
  const showAIText = aiLive || aiText

  // Keep the completed AI text visible after playback finishes.
  useEffect(() => {
    if (!isSpeaking && aiLive) setAIText(aiLive)
  }, [isSpeaking, aiLive])

  return (
    <div className="flex flex-col h-full px-3 py-3 gap-2 relative">
      <DoodleBg opacity={0.09} seed={99} density={40} />

      {/* Main avatar display */}
      <div className="relative flex-1 rounded-2xl overflow-hidden flex items-center justify-center"
        style={{
          background: 'linear-gradient(160deg,#0E0E1A 0%,#141428 100%)',
          border: `1px solid ${currentState === 'speaking' ? 'rgba(112,96,255,0.35)' : currentState === 'listening' ? 'rgba(32,212,160,0.25)' : '#1C1C34'}`,
          boxShadow: currentState === 'speaking' ? '0 0 40px rgba(112,96,255,0.12)' : 'none',
          transition: 'border-color .5s, box-shadow .5s',
          minHeight: 0,
        }}>

        <Rings speaking={currentState === 'speaking'} />

        {/* 2D Avatar Face */}
        <div className="absolute inset-0 flex flex-col items-center justify-center select-none z-10">
          <AvatarFace state={currentState} mouthValueRef={mouthValueRef} />
        </div>

        {/* Top bar */}
        <div className="absolute top-0 left-0 right-0 z-30 flex items-center justify-between px-3 py-2"
          style={{ background: 'linear-gradient(180deg,rgba(8,8,16,0.8) 0%,transparent 100%)' }}>
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full"
              style={{ background: isActive ? '#20D4A0' : '#4C4C78', boxShadow: isActive ? '0 0 6px #20D4A0' : 'none' }} />
            <span className="text-xs font-medium" style={{ color: 'rgba(232,232,248,0.6)' }}>
              {isActive ? 'LIVE' : 'OFF'}
            </span>
          </div>

          {/* Mute / stop speaking */}
          {isSpeaking && (
            <button onClick={stopSpeaking}
              className="p-1 rounded-lg"
              style={{ background: 'rgba(220,38,38,0.15)', color: '#F87171' }}
              title="Stop speaking">
              <Square size={11} />
            </button>
          )}
        </div>

        {/* Bottom status */}
        <div className="absolute bottom-0 left-0 right-0 z-30 flex items-center justify-center gap-2 px-3 py-2"
          style={{ background: 'linear-gradient(0deg,rgba(8,8,16,0.8) 0%,transparent 100%)' }}>
          <Waveform active={currentState === 'speaking'} color={info.color} />
          <span className="text-xs font-medium transition-colors duration-300" style={{ color: info.color }}>
            {info.text}
          </span>
        </div>
      </div>

      {/* Transcript area */}
      <div className="space-y-1 px-1" style={{ minHeight: 48, maxHeight: 80, overflow: 'hidden' }}>
        <AnimatePresence mode="popLayout">
          {showUserText && (
            <motion.div key="user" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <p className="text-xs truncate" style={{ color: '#6366F1' }}>
                <span className="font-bold" style={{ fontSize: 9, letterSpacing: '0.1em' }}>YOU: </span>
                {showUserText}
                {isListening && liveTranscript && <span style={{ opacity: 0.5 }}>▋</span>}
              </p>
            </motion.div>
          )}
          {showAIText && (
            <motion.div key="ai" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <p className="text-xs" style={{ color: '#E9D5FF', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                <span className="font-bold" style={{ fontSize: 9, letterSpacing: '0.1em', color: '#A855F7' }}>AI: </span>
                {showAIText}
                {isSpeaking && <span style={{ color: '#A855F7', opacity: 0.7 }}>▋</span>}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Language selector */}
      <div className="flex items-center justify-center gap-1.5">
        {LANG_OPTIONS.map(l => (
          <button
            key={l.code}
            onClick={() => setVoiceLang(l.code)}
            title={`Switch to ${l.label}`}
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s',
              background: voiceLang === l.code ? 'rgba(99,102,241,0.2)' : 'rgba(20,20,48,0.5)',
              color: voiceLang === l.code ? '#A78BFA' : '#4C4C78',
              border: voiceLang === l.code ? '1px solid rgba(99,102,241,0.45)' : '1px solid rgba(44,44,80,0.4)',
            }}
          >
            {l.flag} {l.label}
          </button>
        ))}
      </div>

      {/* Mic toggle */}
      <div className="flex items-center justify-end gap-1.5">
        <button
          onClick={() => isActive ? stop() : start()}
          className="px-2.5 py-1 rounded-lg text-xs font-medium transition-all"
          style={{
            background: isActive ? 'rgba(32,212,160,0.12)' : 'rgba(44,44,80,0.5)',
            color: isActive ? '#20D4A0' : '#4C4C78',
            border: isActive ? '1px solid rgba(32,212,160,0.25)' : '1px solid rgba(44,44,80,0.5)',
          }}
          title={isActive ? 'Stop voice' : 'Start voice'}>
          {isActive ? <Mic size={12} /> : <MicOff size={12} />}
        </button>
      </div>

      {/* Error */}
      <AnimatePresence>
        {(error || !supported) && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="text-xs px-2 py-1.5 rounded-lg"
            style={{ background: 'rgba(220,38,38,0.08)', color: '#FCA5A5', fontSize: 10 }}>
            {!supported ? 'Voice requires Chrome/Edge' : error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}
