import { useEffect, useRef, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Users, Plus, Search, Bell, Heart, MessageCircle, ChevronRight,
  Trash2, Flag, Shield, Crown, UserMinus, Settings, Lock,
  Send, X, Check, RefreshCw, CornerDownRight,
} from 'lucide-react'
import { useStore } from '../store/index.js'
import { api } from '../utils/api.js'
import UserAvatar from '../components/UserAvatar.jsx'

const CATEGORIES = [
  'All','Spirituality','Meditation','Yoga','Vedic','Bhakti',
  'Gita & Upanishads','Ayurveda','Mantra & Prayer',
  'Karma & Dharma','Buddhism','Jainism','Sikhism','General',
]

const COLORS = [
  '#7060FF','#FF6060','#20D4A0','#F0A030',
  '#E040FB','#29B6F6','#FF7043','#66BB6A',
]

// Category → emoji symbol (used instead of first letter)
const CAT_SYMBOL = {
  'Spirituality':       '🕉️',
  'Meditation':         '🧘',
  'Yoga':               '🧘‍♀️',
  'Vedic':              '📿',
  'Bhakti':             '🙏',
  'Gita & Upanishads':  '📖',
  'Ayurveda':           '🌿',
  'Mantra & Prayer':    '🔔',
  'Karma & Dharma':     '⚖️',
  'Buddhism':           '☸️',
  'Jainism':            '🕊️',
  'Sikhism':            '🪬',
  'General':            '🌐',
  // auto-detect from name keywords
  'Christianity':       '✝️',
  'Islam':              '☪️',
}

// Guess category symbol from community category + name
function getCommunitySymbol(category, name = '') {
  if (CAT_SYMBOL[category]) return CAT_SYMBOL[category]
  const n = (name + ' ' + category).toLowerCase()
  if (n.includes('bible') || n.includes('christ') || n.includes('jesus')) return '✝️'
  if (n.includes('islam') || n.includes('quran') || n.includes('muslim')) return '☪️'
  if (n.includes('buddh')) return '☸️'
  if (n.includes('jain'))  return '🕊️'
  if (n.includes('sikh'))  return '🪬'
  if (n.includes('yoga'))  return '🧘‍♀️'
  if (n.includes('meditat')) return '🧘'
  if (n.includes('gita') || n.includes('upanishad')) return '📖'
  if (n.includes('mantra') || n.includes('prayer')) return '🔔'
  if (n.includes('ayurved')) return '🌿'
  return '🕉️'
}

// ── helpers ───────────────────────────────────────────────────────────────────
function timeAgo(ts) {
  if (!ts) return ''
  const diff = (Date.now() - new Date(ts + 'Z').getTime()) / 1000
  if (diff < 60)    return 'just now'
  if (diff < 3600)  return `${Math.floor(diff/60)}m ago`
  if (diff < 86400) return `${Math.floor(diff/3600)}h ago`
  return `${Math.floor(diff/86400)}d ago`
}

function roleIcon(role) {
  if (role === 'admin')     return <Crown  size={11} style={{color:'#F0A030'}}/>
  if (role === 'moderator') return <Shield size={11} style={{color:'#29B6F6'}}/>
  return null
}

function BannerCircle({ color, size = 36, name = '', category = '' }) {
  const symbol = getCommunitySymbol(category, name)
  const isEmoji = symbol && symbol !== name.charAt(0)
  return (
    <div style={{
      width:size, height:size, borderRadius:'50%',
      background: color || '#7060FF',
      display:'flex', alignItems:'center', justifyContent:'center',
      fontSize: isEmoji ? size * 0.46 : size * 0.38,
      fontWeight:700, color:'#fff', flexShrink:0,
      userSelect:'none',
    }}>
      {isEmoji ? symbol : name.charAt(0).toUpperCase()}
    </div>
  )
}

// ── Notification Panel ────────────────────────────────────────────────────────
function NotifPanel({ username, anchorRef, onClose }) {
  const [notifs, setNotifs]   = useState([])
  const [loading, setLoading] = useState(true)
  const [pos, setPos]         = useState({ top: 64, left: 8 })

  // Position panel below the bell button, fixed to viewport
  useEffect(() => {
    if (anchorRef?.current) {
      const rect = anchorRef.current.getBoundingClientRect()
      setPos({ top: rect.bottom + 8, left: Math.max(8, rect.left - 280 + rect.width) })
    }
  }, [anchorRef])

  useEffect(() => {
    if (!username) return
    api.getNotifications(username)
      .then(r => { setNotifs(r.notifications || []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [username])

  // Close on outside click
  useEffect(() => {
    const handler = (e) => {
      if (anchorRef?.current && !anchorRef.current.contains(e.target)) onClose()
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [onClose, anchorRef])

  async function markAll() {
    await api.markAllRead(username).catch(() => {})
    setNotifs(n => n.map(x => ({ ...x, is_read: 1 })))
  }

  const iconMap = { like:'❤️', comment:'💬', reply:'↩️', ban:'🚫', join_approved:'✅', join_rejected:'❌' }

  return (
    <motion.div initial={{ opacity:0, y:-8 }} animate={{ opacity:1, y:0 }} exit={{ opacity:0, y:-8 }}
      style={{
        position:'fixed', top: pos.top, left: pos.left, zIndex:9999, width:300,
        background:'#12122A', border:'1px solid #2A2A50', borderRadius:14,
        boxShadow:'0 8px 40px rgba(0,0,0,0.7)', overflow:'hidden',
      }}>
      <div style={{ padding:'12px 16px', borderBottom:'1px solid #1C1C34', display:'flex', justifyContent:'space-between', alignItems:'center' }}>
        <span style={{ color:'#E8E8F8', fontWeight:600, fontSize:13 }}>🔔 Notifications</span>
        <div style={{ display:'flex', gap:8 }}>
          <button onClick={markAll} style={{ color:'#7060FF', fontSize:11, background:'none', border:'none', cursor:'pointer' }}>Mark all read</button>
          <button onClick={onClose} style={{ color:'#7070A0', background:'none', border:'none', cursor:'pointer' }}><X size={14}/></button>
        </div>
      </div>
      <div style={{ maxHeight:340, overflowY:'auto' }}>
        {loading && <div style={{ padding:24, textAlign:'center', color:'#3C3C60', fontSize:13 }}>Loading…</div>}
        {!loading && notifs.length === 0 && <div style={{ padding:24, textAlign:'center', color:'#3C3C60', fontSize:13 }}>No notifications yet 🌸</div>}
        {notifs.map(n => (
          <div key={n.id} style={{
            padding:'10px 14px', borderBottom:'1px solid #1A1A32',
            background: n.is_read ? 'transparent' : 'rgba(112,96,255,0.07)',
            display:'flex', gap:10, alignItems:'flex-start',
          }}>
            <span style={{ fontSize:16, flexShrink:0 }}>{iconMap[n.type] || '🔔'}</span>
            <div style={{ flex:1, minWidth:0 }}>
              <p style={{ color:'#C0C0E0', fontSize:12, margin:0, lineHeight:1.4 }}>{n.message}</p>
              <p style={{ color:'#3C3C60', fontSize:10, margin:'3px 0 0' }}>{timeAgo(n.created_at)}</p>
            </div>
            {!n.is_read && <div style={{ width:7, height:7, borderRadius:'50%', background:'#7060FF', marginTop:3, flexShrink:0 }}/>}
          </div>
        ))}
      </div>
    </motion.div>
  )
}

// ── Create Community Modal ─────────────────────────────────────────────────────
function CreateModal({ username, onClose, onCreate }) {
  const [name, setName]     = useState('')
  const [desc, setDesc]     = useState('')
  const [rules, setRules]   = useState('')
  const [cat, setCat]       = useState('General')
  const [color, setColor]   = useState('#7060FF')
  const [priv, setPriv]     = useState(false)
  const [saving, setSaving] = useState(false)
  const [err, setErr]       = useState('')

  async function submit() {
    if (!name.trim()) { setErr('Name is required'); return }
    setSaving(true); setErr('')
    try {
      const r = await api.createCommunity({ name, description: desc, created_by: username, banner_color: color, category: cat, is_private: priv, rules })
      if (r.success) { onCreate(r.community_id); onClose() }
      else setErr(r.message || 'Failed to create')
    } catch { setErr('Network error') }
    setSaving(false)
  }

  return (
    <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
      style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.7)', zIndex:300, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale:0.95, y:20 }} animate={{ scale:1, y:0 }}
        style={{ background:'#12122A', border:'1px solid #2A2A50', borderRadius:18, padding:24, width:'100%', maxWidth:480, maxHeight:'90vh', overflowY:'auto' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:20 }}>
          <h2 style={{ color:'#E8E8F8', fontSize:16, fontWeight:700, margin:0 }}>Create Community</h2>
          <button onClick={onClose} style={{ color:'#7070A0', background:'none', border:'none', cursor:'pointer' }}><X size={18}/></button>
        </div>

        {/* Preview */}
        <div style={{ background:color, borderRadius:12, padding:'14px 18px', marginBottom:18, display:'flex', alignItems:'center', gap:12 }}>
          <BannerCircle color="rgba(255,255,255,0.2)" size={44} name={name || '?'}/>
          <div>
            <p style={{ color:'#fff', fontWeight:700, margin:0, fontSize:15 }}>{name || 'Community Name'}</p>
            <p style={{ color:'rgba(255,255,255,0.7)', fontSize:12, margin:0 }}>{cat}{priv ? ' · 🔒 Private' : ''}</p>
          </div>
        </div>

        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:4 }}>NAME *</label>
            <input value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Eg. Om Shanti Meditation"
              style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'10px 14px', color:'#E8E8F8', fontSize:13, boxSizing:'border-box', outline:'none' }}/>
          </div>
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:4 }}>DESCRIPTION</label>
            <textarea value={desc} onChange={e => setDesc(e.target.value)} maxLength={300} rows={2} placeholder="What is this community about?"
              style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'10px 14px', color:'#E8E8F8', fontSize:13, boxSizing:'border-box', outline:'none', resize:'none' }}/>
          </div>
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:6 }}>CATEGORY</label>
            <select value={cat} onChange={e => setCat(e.target.value)}
              style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'10px 14px', color:'#E8E8F8', fontSize:13, outline:'none' }}>
              {CATEGORIES.filter(c => c !== 'All').map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:6 }}>BANNER COLOR</label>
            <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
              {COLORS.map(c => (
                <button key={c} onClick={() => setColor(c)}
                  style={{ width:28, height:28, borderRadius:'50%', background:c, border: color===c ? '3px solid #fff' : '2px solid transparent', cursor:'pointer', outline:'none' }}/>
              ))}
            </div>
          </div>
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:4 }}>RULES (optional)</label>
            <textarea value={rules} onChange={e => setRules(e.target.value)} maxLength={500} rows={2} placeholder="Community guidelines…"
              style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'10px 14px', color:'#E8E8F8', fontSize:13, boxSizing:'border-box', outline:'none', resize:'none' }}/>
          </div>
          <label style={{ display:'flex', alignItems:'center', gap:10, cursor:'pointer' }}>
            <div onClick={() => setPriv(!priv)}
              style={{ width:36, height:20, borderRadius:10, background: priv ? '#7060FF' : '#2A2A50', position:'relative', transition:'background 0.2s', flexShrink:0 }}>
              <div style={{ position:'absolute', top:2, left: priv ? 18 : 2, width:16, height:16, borderRadius:'50%', background:'#fff', transition:'left 0.2s' }}/>
            </div>
            <span style={{ color:'#B0B0D0', fontSize:13 }}>Private (join by request only)</span>
          </label>
        </div>

        {err && <p style={{ color:'#FF6060', fontSize:12, marginTop:12 }}>{err}</p>}
        <div style={{ display:'flex', gap:10, marginTop:20 }}>
          <button onClick={onClose} style={{ flex:1, padding:'10px', borderRadius:10, background:'rgba(44,44,80,0.4)', border:'1px solid #2A2A50', color:'#7070A0', cursor:'pointer', fontSize:13 }}>Cancel</button>
          <button onClick={submit} disabled={saving}
            style={{ flex:2, padding:'10px', borderRadius:10, background:'#7060FF', border:'none', color:'#fff', fontWeight:600, cursor:saving?'not-allowed':'pointer', fontSize:13, opacity:saving?0.7:1 }}>
            {saving ? 'Creating…' : 'Create Community'}
          </button>
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Comment Thread ────────────────────────────────────────────────────────────
function CommentItem({ comment, username, cid, post_id, allComments, onReply, onDelete, onLike, depth = 0 }) {
  const replies = allComments.filter(c => c.parent_id === comment.id && !c.is_deleted)
  const isOwn   = comment.username === username
  if (comment.is_deleted && replies.length === 0) return null

  return (
    <div style={{ marginLeft:depth*14, borderLeft: depth > 0 ? '1px solid #1C1C34' : 'none', paddingLeft: depth > 0 ? 10 : 0 }}>
      <div style={{ padding:'7px 0' }}>
        {comment.is_deleted ? (
          <p style={{ color:'#3C3C60', fontSize:12, fontStyle:'italic' }}>[deleted]</p>
        ) : (
          <>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:4 }}>
              <UserAvatar username={comment.username} size={20} />
              <span style={{ color:'#B0A0FF', fontSize:12, fontWeight:600 }}>@{comment.username}</span>
              <span style={{ color:'#3C3C60', fontSize:11 }}>{timeAgo(comment.created_at)}</span>
            </div>
            <p style={{ color:'#C0C0E0', fontSize:13, margin:'0 0 5px', lineHeight:1.5 }}>{comment.content}</p>
            <div style={{ display:'flex', gap:12, alignItems:'center' }}>
              <button onClick={() => onLike(comment.id)}
                style={{ display:'flex', alignItems:'center', gap:4, color: comment.user_liked ? '#FF6080' : '#3C3C60', background:'none', border:'none', cursor:'pointer', fontSize:11 }}>
                <Heart size={11} fill={comment.user_liked ? '#FF6080' : 'none'}/> {comment.like_count || 0}
              </button>
              {depth < 3 && (
                <button onClick={() => onReply(comment.id, comment.username)}
                  style={{ display:'flex', alignItems:'center', gap:4, color:'#4C4C78', background:'none', border:'none', cursor:'pointer', fontSize:11 }}>
                  <CornerDownRight size={11}/> Reply
                </button>
              )}
              {isOwn && (
                <button onClick={() => onDelete(comment.id)}
                  style={{ display:'flex', alignItems:'center', gap:4, color:'#3C3C60', background:'none', border:'none', cursor:'pointer', fontSize:11 }}>
                  <Trash2 size={11}/> Delete
                </button>
              )}
            </div>
          </>
        )}
      </div>
      {replies.map(r => (
        <CommentItem key={r.id} comment={r} username={username} cid={cid} post_id={post_id}
          allComments={allComments} onReply={onReply} onDelete={onDelete} onLike={onLike} depth={depth+1}/>
      ))}
    </div>
  )
}

function CommentsDrawer({ post, username, cid }) {
  const [comments, setComments] = useState([])
  const [text, setText]         = useState('')
  const [replyTo, setReplyTo]   = useState(null)
  const [replyLabel, setReplyLabel] = useState('')
  const [loading, setLoading]   = useState(true)
  const inputRef = useRef(null)

  const load = useCallback(() => {
    api.getComments(cid, post.id, username)
      .then(r => { setComments(r.comments || []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [cid, post.id, username])

  useEffect(() => { load() }, [load])

  async function submit() {
    const t = text.trim()
    if (!t) return
    const r = await api.addComment(cid, post.id, username, t, replyTo).catch(() => null)
    if (r?.success) { setText(''); setReplyTo(null); setReplyLabel(''); load() }
  }

  async function handleDelete(comment_id) {
    await api.deleteComment(cid, post.id, comment_id, username).catch(() => {})
    load()
  }

  async function handleLike(comment_id) {
    const r = await api.likeComment(cid, post.id, comment_id, username).catch(() => null)
    if (r?.success) {
      setComments(prev => prev.map(c => c.id === comment_id
        ? { ...c, user_liked: r.liked ? 1 : 0, like_count: r.like_count }
        : c))
    }
  }

  function handleReply(id, name) {
    setReplyTo(id); setReplyLabel(`@${name}`)
    setTimeout(() => inputRef.current?.focus(), 50)
  }

  const roots = comments.filter(c => !c.parent_id)

  return (
    <motion.div initial={{ opacity:0, height:0 }} animate={{ opacity:1, height:'auto' }} exit={{ opacity:0, height:0 }}
      style={{ overflow:'hidden', borderTop:'1px solid #1C1C34', background:'rgba(10,10,24,0.8)' }}>
      <div style={{ padding:'12px 16px', maxHeight:360, overflowY:'auto' }}>
        {loading && <p style={{ color:'#3C3C60', fontSize:12, textAlign:'center' }}>Loading…</p>}
        {!loading && roots.length === 0 && <p style={{ color:'#3C3C60', fontSize:12, textAlign:'center', padding:8 }}>No comments yet. Be the first!</p>}
        {roots.map(c => (
          <CommentItem key={c.id} comment={c} username={username} cid={cid} post_id={post.id}
            allComments={comments} onReply={handleReply} onDelete={handleDelete} onLike={handleLike}/>
        ))}
      </div>
      <div style={{ padding:'10px 16px', borderTop:'1px solid #1C1C34' }}>
        {replyTo && (
          <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
            <span style={{ color:'#7060FF', fontSize:12 }}>Replying to {replyLabel}</span>
            <button onClick={() => { setReplyTo(null); setReplyLabel('') }} style={{ color:'#3C3C60', background:'none', border:'none', cursor:'pointer' }}><X size={12}/></button>
          </div>
        )}
        <div style={{ display:'flex', gap:8 }}>
          <input ref={inputRef} value={text} onChange={e => setText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), submit())}
            placeholder="Write a comment…"
            style={{ flex:1, background:'#1A1A32', border:'1px solid #2A2A50', borderRadius:10, padding:'8px 12px', color:'#E8E8F8', fontSize:13, outline:'none' }}/>
          <button onClick={submit}
            style={{ padding:'8px 14px', borderRadius:10, background:'#7060FF', border:'none', color:'#fff', cursor:'pointer' }}>
            <Send size={13}/>
          </button>
        </div>
      </div>
    </motion.div>
  )
}

// ── Post Card ─────────────────────────────────────────────────────────────────
function PostCard({ post, username, cid, userRole, onDeleted, onOpenProfile }) {
  const [liked, setLiked]           = useState(!!post.user_liked)
  const [likeCount, setLikeCount]   = useState(post.like_count || 0)
  const [showComments, setShowComments] = useState(false)
  const [showReport, setShowReport] = useState(false)
  const [reportReason, setReportReason] = useState('')
  const [reporting, setReporting]   = useState(false)
  const [reportMsg, setReportMsg]   = useState('')
  const isOwn  = post.username === username
  const canMod = userRole === 'admin' || userRole === 'moderator'

  const selectedPostId = useStore(s => s.selectedPostId)
  const setSelectedPostId = useStore(s => s.setSelectedPostId)
  const isHighlighted = selectedPostId === post.id

  useEffect(() => {
    if (isHighlighted) {
      const el = document.getElementById(`post-${post.id}`)
      if (el) {
        setTimeout(() => {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 100)
      }
      const timer = setTimeout(() => {
        setSelectedPostId(null)
      }, 2500)
      return () => clearTimeout(timer)
    }
  }, [isHighlighted, post.id, setSelectedPostId])

  async function toggleLike() {
    const r = await api.likePost(cid, post.id, username).catch(() => null)
    if (r?.success) { setLiked(r.liked); setLikeCount(r.like_count) }
  }

  async function handleReport() {
    setReporting(true)
    const r = await api.reportPost(cid, post.id, username, reportReason).catch(() => null)
    setReportMsg(r?.message || 'Reported')
    setReporting(false)
    setTimeout(() => { setShowReport(false); setReportMsg('') }, 2500)
  }

  async function handleDelete() {
    if (!window.confirm('Delete this post?')) return
    await api.deletePost(cid, post.id, username).catch(() => {})
    onDeleted(post.id)
  }

  return (
    <div id={`post-${post.id}`} style={{
      background: 'rgba(18,18,42,0.9)',
      border: isHighlighted ? '1px solid #7060FF' : '1px solid #1C1C34',
      boxShadow: isHighlighted ? '0 0 15px rgba(112, 96, 255, 0.25)' : 'none',
      borderRadius: 14,
      overflow: 'hidden',
      marginBottom: 10,
      transition: 'border-color 0.6s ease, box-shadow 0.6s ease',
    }}>
      <div style={{ padding:'14px 16px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:12 }}>
          <UserAvatar username={post.username} size={28} onClick={() => onOpenProfile(post.username)} className="cursor-pointer" />
          <div style={{ display:'flex', flexDirection:'column' }}>
            <button onClick={() => onOpenProfile(post.username)}
              style={{ color:'#B0A0FF', fontSize:13, fontWeight:600, background:'none', border:'none', cursor:'pointer', padding:0, textAlign:'left' }}>
              @{post.username}
            </button>
            <span style={{ color:'#3C3C60', fontSize:10, marginTop:1 }}>{timeAgo(post.created_at)}</span>
          </div>
          {(isOwn || canMod) && (
            <div style={{ marginLeft:'auto', display:'flex', gap:4 }}>
              {canMod && !isOwn && (
                <button onClick={() => setShowReport(!showReport)}
                  style={{ padding:'3px 8px', borderRadius:8, background:'rgba(240,160,48,0.1)', border:'1px solid rgba(240,160,48,0.2)', color:'#F0A030', fontSize:11, cursor:'pointer', display:'flex', alignItems:'center', gap:4 }}>
                  <Flag size={10}/> Report
                </button>
              )}
              <button onClick={handleDelete}
                style={{ padding:'3px 8px', borderRadius:8, background:'rgba(255,96,96,0.1)', border:'1px solid rgba(255,96,96,0.2)', color:'#FF6060', fontSize:11, cursor:'pointer', display:'flex', alignItems:'center', gap:4 }}>
                <Trash2 size={10}/> Delete
              </button>
            </div>
          )}
        </div>

        <p style={{ color:'#D0D0F0', fontSize:14, lineHeight:1.6, margin:'0 0 12px', whiteSpace:'pre-wrap' }}>{post.content}</p>

        <div style={{ display:'flex', gap:16, alignItems:'center' }}>
          <button onClick={toggleLike}
            style={{ display:'flex', alignItems:'center', gap:5, color: liked ? '#FF6080' : '#4C4C78', background:'none', border:'none', cursor:'pointer', fontSize:13 }}>
            <Heart size={14} fill={liked ? '#FF6080' : 'none'} style={{ transition:'all 0.15s' }}/> {likeCount}
          </button>
          <button onClick={() => setShowComments(!showComments)}
            style={{ display:'flex', alignItems:'center', gap:5, color: showComments ? '#B0A0FF' : '#4C4C78', background:'none', border:'none', cursor:'pointer', fontSize:13 }}>
            <MessageCircle size={14}/> {post.comment_count || 0}
          </button>
        </div>

        <AnimatePresence>
          {showReport && (
            <motion.div initial={{ opacity:0, height:0 }} animate={{ opacity:1, height:'auto' }} exit={{ opacity:0, height:0 }}
              style={{ marginTop:10, overflow:'hidden' }}>
              {reportMsg ? (
                <p style={{ color:'#20D4A0', fontSize:12 }}>{reportMsg}</p>
              ) : (
                <div style={{ display:'flex', gap:8 }}>
                  <input value={reportReason} onChange={e => setReportReason(e.target.value)} placeholder="Reason (optional)"
                    style={{ flex:1, background:'#1A1A32', border:'1px solid #2A2A50', borderRadius:8, padding:'6px 10px', color:'#E8E8F8', fontSize:12, outline:'none' }}/>
                  <button onClick={handleReport} disabled={reporting}
                    style={{ padding:'6px 12px', borderRadius:8, background:'#F0A030', border:'none', color:'#fff', cursor:'pointer', fontSize:12 }}>
                    {reporting ? '…' : 'Submit'}
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {showComments && <CommentsDrawer post={post} username={username} cid={cid}/>}
      </AnimatePresence>
    </div>
  )
}

// ── Community Settings Modal ───────────────────────────────────────────────────
function SettingsModal({ community, username, onClose, onUpdated, onDeleted }) {
  const [name, setName]         = useState(community.name || '')
  const [desc, setDesc]         = useState(community.description || '')
  const [rules, setRules]       = useState(community.rules || '')
  const [cat, setCat]           = useState(community.category || 'General')
  const [priv, setPriv]         = useState(!!community.is_private)
  const [saving, setSaving]     = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [msg, setMsg]           = useState('')
  const [confirmDel, setConfirmDel] = useState(false)

  async function save() {
    setSaving(true); setMsg('')
    const r = await api.updateCommunity(community.id, { requester: username, name, description: desc, rules, category: cat, is_private: priv }).catch(() => null)
    setMsg(r?.success ? '✅ Saved!' : (r?.message || 'Failed'))
    if (r?.success) onUpdated()
    setSaving(false)
  }

  async function handleDelete() {
    if (!confirmDel) { setConfirmDel(true); return }
    setDeleting(true)
    const r = await api.deleteCommunity(community.id, username).catch(() => null)
    if (r?.success) { onDeleted(); onClose() }
    else { setMsg(r?.message || 'Could not delete'); setDeleting(false); setConfirmDel(false) }
  }

  return (
    <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
      style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.7)', zIndex:300, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}
      onClick={e => e.target === e.currentTarget && onClose()}>
      <motion.div initial={{ scale:0.95 }} animate={{ scale:1 }}
        style={{ background:'#12122A', border:'1px solid #2A2A50', borderRadius:18, padding:24, width:'100%', maxWidth:440, maxHeight:'90vh', overflowY:'auto' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:20 }}>
          <h2 style={{ color:'#E8E8F8', fontSize:15, fontWeight:700, margin:0 }}>Community Settings</h2>
          <button onClick={onClose} style={{ color:'#7070A0', background:'none', border:'none', cursor:'pointer' }}><X size={18}/></button>
        </div>
        <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
          {[['NAME', name, setName, 80], ['DESCRIPTION', desc, setDesc, 300]].map(([lbl, val, set, max]) => (
            <div key={lbl}>
              <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:4 }}>{lbl}</label>
              <input value={val} onChange={e => set(e.target.value)} maxLength={max}
                style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'9px 13px', color:'#E8E8F8', fontSize:13, boxSizing:'border-box', outline:'none' }}/>
            </div>
          ))}
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:4 }}>CATEGORY</label>
            <select value={cat} onChange={e => setCat(e.target.value)}
              style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'9px 13px', color:'#E8E8F8', fontSize:13, outline:'none' }}>
              {CATEGORIES.filter(c => c !== 'All').map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label style={{ color:'#7070A0', fontSize:11, fontWeight:600, display:'block', marginBottom:4 }}>RULES</label>
            <textarea value={rules} onChange={e => setRules(e.target.value)} maxLength={500} rows={3}
              style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'9px 13px', color:'#E8E8F8', fontSize:13, boxSizing:'border-box', outline:'none', resize:'none' }}/>
          </div>
          <label style={{ display:'flex', alignItems:'center', gap:10, cursor:'pointer' }}>
            <div onClick={() => setPriv(!priv)}
              style={{ width:36, height:20, borderRadius:10, background: priv ? '#7060FF' : '#2A2A50', position:'relative', transition:'background 0.2s', flexShrink:0 }}>
              <div style={{ position:'absolute', top:2, left: priv ? 18 : 2, width:16, height:16, borderRadius:'50%', background:'#fff', transition:'left 0.2s' }}/>
            </div>
            <span style={{ color:'#B0B0D0', fontSize:13 }}>Private community</span>
          </label>
        </div>

        {msg && <p style={{ marginTop:12, fontSize:12, color: msg.includes('✅') ? '#20D4A0' : '#FF6060' }}>{msg}</p>}

        <div style={{ display:'flex', gap:10, marginTop:20 }}>
          <button onClick={onClose} style={{ flex:1, padding:'10px', borderRadius:10, background:'rgba(44,44,80,0.4)', border:'1px solid #2A2A50', color:'#7070A0', cursor:'pointer', fontSize:13 }}>Cancel</button>
          <button onClick={save} disabled={saving}
            style={{ flex:2, padding:'10px', borderRadius:10, background:'#7060FF', border:'none', color:'#fff', fontWeight:600, cursor:saving?'not-allowed':'pointer', fontSize:13, opacity:saving?0.7:1 }}>
            {saving ? 'Saving…' : 'Save Changes'}
          </button>
        </div>

        {/* Danger Zone */}
        <div style={{ marginTop:20, padding:'14px', borderRadius:12, background:'rgba(255,60,60,0.05)', border:'1px solid rgba(255,60,60,0.2)' }}>
          <p style={{ color:'#FF6060', fontSize:11, fontWeight:700, margin:'0 0 8px' }}>⚠️ DANGER ZONE</p>
          <p style={{ color:'#7070A0', fontSize:12, margin:'0 0 12px', lineHeight:1.5 }}>
            Permanently deletes this community and all its posts, members and comments. This cannot be undone.
          </p>
          <button onClick={handleDelete} disabled={deleting}
            style={{ width:'100%', padding:'9px', borderRadius:10, background: confirmDel ? '#FF3030' : 'rgba(255,60,60,0.1)', border:'1px solid rgba(255,60,60,0.4)', color: confirmDel ? '#fff' : '#FF6060', fontWeight:600, cursor:deleting?'not-allowed':'pointer', fontSize:13 }}>
            {deleting ? 'Deleting…' : confirmDel ? '⚠️ Yes, permanently delete' : '🗑️ Delete Community'}
          </button>
          {confirmDel && <p style={{ color:'#F0A030', fontSize:11, textAlign:'center', marginTop:6 }}>Click again to confirm deletion</p>}
        </div>
      </motion.div>
    </motion.div>
  )
}

// ── Members Tab ───────────────────────────────────────────────────────────────
function MembersTab({ cid, username, userRole, onOpenProfile }) {
  const [members, setMembers]   = useState([])
  const [joinReqs, setJoinReqs] = useState([])
  const [loading, setLoading]   = useState(true)
  const isAdmin = userRole === 'admin'
  const isMod   = userRole === 'admin' || userRole === 'moderator'

  const load = useCallback(() => {
    Promise.all([
      api.communityMembers(cid),
      isMod ? api.joinRequests(cid, username) : Promise.resolve({ requests:[] }),
    ]).then(([m, jr]) => {
      setMembers(m.members || [])
      setJoinReqs(jr.requests || [])
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [cid, username, isMod])

  useEffect(() => { load() }, [load])

  async function promote(target, role) {
    await api.promoteMember(cid, target, username, role).catch(() => {})
    load()
  }
  async function ban(target) {
    const reason = window.prompt('Ban reason (optional):') || ''
    await api.banMember(cid, target, username, reason).catch(() => {})
    load()
  }
  async function handleJoin(target, action) {
    const fn = action === 'approve' ? api.approveJoin : api.rejectJoin
    await fn(cid, target, username).catch(() => {})
    load()
  }

  if (loading) return <div style={{ padding:24, textAlign:'center', color:'#3C3C60', fontSize:13 }}>Loading members…</div>

  return (
    <div>
      {isMod && joinReqs.length > 0 && (
        <div style={{ marginBottom:18 }}>
          <p style={{ color:'#F0A030', fontSize:11, fontWeight:700, marginBottom:10 }}>⏳ PENDING JOIN REQUESTS ({joinReqs.length})</p>
          {joinReqs.map(req => (
            <div key={req.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 12px', background:'rgba(240,160,48,0.06)', border:'1px solid rgba(240,160,48,0.15)', borderRadius:10, marginBottom:6 }}>
              <button onClick={() => onOpenProfile(req.username)} style={{ color:'#E8E8F8', fontSize:13, flex:1, textAlign:'left', background:'none', border:'none', cursor:'pointer' }}>@{req.username}</button>
              <button onClick={() => handleJoin(req.username, 'approve')}
                style={{ padding:'5px 10px', borderRadius:8, background:'rgba(32,212,160,0.15)', border:'1px solid rgba(32,212,160,0.3)', color:'#20D4A0', cursor:'pointer', display:'flex', alignItems:'center', gap:4, fontSize:12 }}>
                <Check size={12}/> Approve
              </button>
              <button onClick={() => handleJoin(req.username, 'reject')}
                style={{ padding:'5px 10px', borderRadius:8, background:'rgba(255,96,96,0.1)', border:'1px solid rgba(255,96,96,0.2)', color:'#FF6060', cursor:'pointer', display:'flex', alignItems:'center', gap:4, fontSize:12 }}>
                <X size={12}/> Reject
              </button>
            </div>
          ))}
        </div>
      )}

      <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
        {members.map(m => (
          <div key={m.username} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 12px', background:'rgba(28,28,52,0.6)', borderRadius:10 }}>
            <UserAvatar username={m.username} size={32} />
            <button onClick={() => onOpenProfile(m.username)} style={{ flex:1, textAlign:'left', background:'none', border:'none', cursor:'pointer' }}>
              <div style={{ display:'flex', alignItems:'center', gap:5 }}>
                <span style={{ color:'#E8E8F8', fontSize:13 }}>@{m.username}</span>
                {roleIcon(m.role)}
              </div>
              <span style={{ color:'#3C3C60', fontSize:11 }}>{m.role} · joined {timeAgo(m.joined_at)}</span>
            </button>
            {isAdmin && m.username !== username && (
              <div style={{ display:'flex', gap:4 }}>
                {m.role !== 'moderator' && (
                  <button onClick={() => promote(m.username, 'moderator')} title="Make Moderator"
                    style={{ padding:'4px 8px', borderRadius:8, background:'rgba(41,182,246,0.1)', border:'1px solid rgba(41,182,246,0.2)', color:'#29B6F6', fontSize:11, cursor:'pointer' }}>
                    <Shield size={11}/>
                  </button>
                )}
                {m.role === 'moderator' && (
                  <button onClick={() => promote(m.username, 'member')} title="Demote to Member"
                    style={{ padding:'4px 8px', borderRadius:8, background:'rgba(44,44,80,0.4)', border:'1px solid #2A2A50', color:'#7070A0', fontSize:11, cursor:'pointer' }}>
                    <UserMinus size={11}/>
                  </button>
                )}
                <button onClick={() => ban(m.username)} title="Ban user"
                  style={{ padding:'4px 8px', borderRadius:8, background:'rgba(255,96,96,0.1)', border:'1px solid rgba(255,96,96,0.2)', color:'#FF6060', fontSize:11, cursor:'pointer' }}>
                  🚫
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Community Detail ──────────────────────────────────────────────────────────
function CommunityDetail({ cid, username, onOpenProfile }) {
  const [community, setCommunity]     = useState(null)
  const [posts, setPosts]             = useState([])
  const [tab, setTab]                 = useState('posts')
  const [newPost, setNewPost]         = useState('')
  const [posting, setPosting]         = useState(false)
  const [postErr, setPostErr]         = useState('')
  const [joining, setJoining]         = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [loading, setLoading]         = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const [c, p] = await Promise.all([
      api.getCommunity(cid, username).catch(() => ({ community: null })),
      api.communityPosts(cid, username).catch(() => ({ posts: [] })),
    ])
    setCommunity(c.community)
    setPosts(p.posts || [])
    setLoading(false)
  }, [cid, username])

  useEffect(() => { load() }, [load])

  const selectedPostId = useStore(s => s.selectedPostId)
  useEffect(() => {
    if (selectedPostId) {
      setTab('posts')
    }
  }, [selectedPostId])

  const userRole      = community?.user_role
  const isMember      = !!userRole
  const isAdmin       = userRole === 'admin'
  const isPrivate     = !!community?.is_private
  // Sync joinRequested from backend flag whenever community data reloads
  const joinRequested = community?.has_pending_request || false

  async function handleJoin() {
    setJoining(true)
    const r = await api.joinCommunity(cid, username).catch(() => null)
    if (r?.success) {
      // Reload community to get updated has_pending_request / user_role
      load()
    }
    setJoining(false)
  }

  async function handleLeave() {
    if (!window.confirm('Leave this community?')) return
    const r = await api.leaveCommunity(cid, username).catch(() => null)
    if (r?.success) load()
    else if (r?.message) alert(r.message)
  }

  async function handlePost() {
    if (!newPost.trim()) return
    setPosting(true); setPostErr('')
    const r = await api.createPost(cid, username, newPost).catch(() => null)
    if (r?.success) { setNewPost(''); load() }
    else setPostErr(r?.message || 'Failed to post')
    setPosting(false)
  }

  if (loading) return (
    <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', color:'#3C3C60' }}>
      <RefreshCw size={20} style={{ animation:'spin 1s linear infinite' }}/>
    </div>
  )
  if (!community) return (
    <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', color:'#3C3C60' }}>Community not found</div>
  )

  return (
    <div style={{ flex:1, overflowY:'auto' }}>
      {/* Banner */}
      <div style={{ background: community.banner_color || '#7060FF', padding:'20px 24px' }}>
        <div style={{ display:'flex', alignItems:'center', gap:14 }}>
          <BannerCircle color="rgba(255,255,255,0.2)" size={52} name={community.name} category={community.category}/>
          <div style={{ flex:1 }}>
            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
              <h1 style={{ color:'#fff', fontSize:18, fontWeight:800, margin:0 }}>{community.name}</h1>
              {isPrivate && <Lock size={14} style={{ color:'rgba(255,255,255,0.8)' }}/>}
            </div>
            <p style={{ color:'rgba(255,255,255,0.75)', fontSize:12, margin:'2px 0 0' }}>
              {community.member_count || 0} members · {community.category}
            </p>
          </div>
          <div style={{ display:'flex', gap:8, flexWrap:'wrap', justifyContent:'flex-end' }}>
            {isAdmin && (
              <button onClick={() => setShowSettings(true)}
                style={{ padding:'7px 12px', borderRadius:10, background:'rgba(255,255,255,0.15)', border:'1px solid rgba(255,255,255,0.2)', color:'#fff', fontSize:12, cursor:'pointer', display:'flex', alignItems:'center', gap:5 }}>
                <Settings size={12}/> Settings
              </button>
            )}
            {joinRequested ? (
              /* Pending join request — show disabled "Requested" pill */
              <button disabled
                style={{ padding:'7px 16px', borderRadius:10, background:'rgba(255,255,255,0.15)', border:'1px solid rgba(255,255,255,0.35)', color:'rgba(255,255,255,0.75)', fontSize:12, fontWeight:600, cursor:'default', display:'flex', alignItems:'center', gap:5 }}>
                ✓ Requested
              </button>
            ) : !isMember ? (
              <button onClick={handleJoin} disabled={joining}
                style={{ padding:'7px 16px', borderRadius:10, background:'rgba(255,255,255,0.9)', border:'none', color: community.banner_color || '#7060FF', fontSize:12, fontWeight:700, cursor:joining?'not-allowed':'pointer' }}>
                {joining ? '…' : isPrivate ? '🔒 Request to Join' : 'Join'}
              </button>
            ) : !isAdmin && (
              <button onClick={handleLeave}
                style={{ padding:'7px 12px', borderRadius:10, background:'rgba(255,255,255,0.15)', border:'1px solid rgba(255,255,255,0.2)', color:'#fff', fontSize:12, cursor:'pointer' }}>
                Leave
              </button>
            )}
          </div>
        </div>
        {community.description && (
          <p style={{ color:'rgba(255,255,255,0.8)', fontSize:13, margin:'12px 0 0', lineHeight:1.5 }}>{community.description}</p>
        )}
      </div>

      {/* Rules */}
      {community.rules && (
        <div style={{ margin:'12px 16px 0', padding:'10px 14px', background:'rgba(240,160,48,0.06)', border:'1px solid rgba(240,160,48,0.15)', borderRadius:10 }}>
          <p style={{ color:'#F0A030', fontSize:11, fontWeight:700, margin:'0 0 4px' }}>📜 COMMUNITY RULES</p>
          <p style={{ color:'#C0C0A0', fontSize:12, margin:0, lineHeight:1.5, whiteSpace:'pre-wrap' }}>{community.rules}</p>
        </div>
      )}

      {/* Tabs */}
      <div style={{ display:'flex', padding:'10px 16px 0', borderBottom:'1px solid #1C1C34' }}>
        {['posts', 'members'].map(t => (
          <button key={t} onClick={() => setTab(t)}
            style={{ flex:1, padding:'8px', fontSize:13, fontWeight:600, background:'none', border:'none', cursor:'pointer',
              color: tab===t ? '#E8E8F8' : '#4C4C78',
              borderBottom: tab===t ? `2px solid ${community.banner_color || '#7060FF'}` : '2px solid transparent',
            }}>
            {t === 'posts' ? '📝 Posts' : '👥 Members'}
          </button>
        ))}
      </div>

      <div style={{ padding:16 }}>
        {tab === 'posts' && (
          <>
            {isMember && (
              <div style={{ marginBottom:14, padding:14, background:'rgba(18,18,42,0.9)', border:'1px solid #1C1C34', borderRadius:14 }}>
                <textarea value={newPost} onChange={e => setNewPost(e.target.value)} rows={3} maxLength={2000}
                  placeholder="Share spiritual wisdom, experiences, or questions…"
                  style={{ width:'100%', background:'#0E0E1A', border:'1px solid #2A2A50', borderRadius:10, padding:'10px 14px', color:'#E8E8F8', fontSize:13, boxSizing:'border-box', outline:'none', resize:'none' }}/>
                {postErr && <p style={{ color:'#FF6060', fontSize:12, margin:'6px 0' }}>{postErr}</p>}
                <div style={{ display:'flex', justifyContent:'flex-end', marginTop:8 }}>
                  <button onClick={handlePost} disabled={posting || !newPost.trim()}
                    style={{ padding:'8px 20px', borderRadius:10, background: community.banner_color || '#7060FF', border:'none', color:'#fff', fontWeight:600, fontSize:13,
                      cursor: posting||!newPost.trim() ? 'not-allowed' : 'pointer', opacity: posting||!newPost.trim() ? 0.5 : 1, display:'flex', alignItems:'center', gap:6 }}>
                    <Send size={13}/> {posting ? 'Posting…' : 'Post'}
                  </button>
                </div>
              </div>
            )}
            {posts.length === 0 ? (
              <div style={{ textAlign:'center', padding:40, color:'#3C3C60' }}>
                <p style={{ fontSize:32, margin:'0 0 8px' }}>🪷</p>
                <p style={{ fontSize:14 }}>No posts yet. {isMember ? 'Be the first to share!' : 'Join to post.'}</p>
              </div>
            ) : posts.map(p => (
              <PostCard key={p.id} post={p} username={username} cid={cid} userRole={userRole}
                onDeleted={pid => setPosts(prev => prev.filter(x => x.id !== pid))}
                onOpenProfile={onOpenProfile}/>
            ))}
          </>
        )}
        {tab === 'members' && <MembersTab cid={cid} username={username} userRole={userRole} onOpenProfile={onOpenProfile}/>}
      </div>

      <AnimatePresence>
        {showSettings && (
          <SettingsModal
            community={community}
            username={username}
            onClose={() => setShowSettings(false)}
            onUpdated={load}
            onDeleted={() => {
              // Navigate away when community is deleted
              window.location.reload()
            }}
          />
        )}
      </AnimatePresence>
    </div>
  )
}

// ── Explore Panel ─────────────────────────────────────────────────────────────
function ExplorePanel({ username, onSelect }) {
  const [search, setSearch]   = useState('')
  const [cat, setCat]         = useState('All')
  const [results, setResults] = useState([])
  const [recs, setRecs]       = useState([])
  const [loading, setLoading] = useState(false)

  const doSearch = useCallback(() => {
    setLoading(true)
    api.exploreCommunities(username, cat, search)
      .then(r => { setResults(r.communities || []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [username, cat, search])

  useEffect(() => {
    const t = setTimeout(doSearch, 300)
    return () => clearTimeout(t)
  }, [doSearch])

  useEffect(() => {
    api.recommendations(username).then(r => setRecs(r.communities || [])).catch(() => {})
  }, [username])

  return (
    <div style={{ flex:1, overflowY:'auto', padding:12 }}>
      <div style={{ display:'flex', alignItems:'center', gap:8, background:'rgba(28,28,52,0.8)', border:'1px solid #2A2A50', borderRadius:12, padding:'7px 12px', marginBottom:10 }}>
        <Search size={13} style={{ color:'#4C4C78', flexShrink:0 }}/>
        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search communities…"
          style={{ flex:1, background:'none', border:'none', outline:'none', color:'#E8E8F8', fontSize:13 }}/>
      </div>

      <div style={{ display:'flex', gap:5, flexWrap:'wrap', marginBottom:12 }}>
        {CATEGORIES.map(c => (
          <button key={c} onClick={() => setCat(c)}
            style={{ padding:'3px 10px', borderRadius:16, fontSize:10, fontWeight:600, cursor:'pointer', border:'1px solid',
              background: cat===c ? '#7060FF' : 'rgba(28,28,52,0.6)',
              color:      cat===c ? '#fff'    : '#5C5C88',
              borderColor:cat===c ? '#7060FF' : '#1C1C34',
            }}>
            {c}
          </button>
        ))}
      </div>

      {!search && cat === 'All' && recs.length > 0 && (
        <div style={{ marginBottom:16 }}>
          <p style={{ color:'#7060FF', fontSize:10, fontWeight:700, marginBottom:8 }}>✨ RECOMMENDED</p>
          {recs.map(c => (
            <button key={c.id} onClick={() => onSelect(c.id)}
              style={{ width:'100%', textAlign:'left', display:'flex', alignItems:'center', gap:8, padding:'8px 10px', borderRadius:10, marginBottom:4,
                background:`${c.banner_color}15`, border:`1px solid ${c.banner_color}35`, cursor:'pointer' }}>
              <BannerCircle color={c.banner_color} size={28} name={c.name} category={c.category}/>
              <div style={{ flex:1, minWidth:0 }}>
                <p style={{ color:'#E8E8F8', fontSize:12, fontWeight:600, margin:0, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{c.name}</p>
                <p style={{ color:'#5C5C88', fontSize:10, margin:0 }}>{c.member_count || 0} members</p>
              </div>
            </button>
          ))}
        </div>
      )}

      {loading && <div style={{ textAlign:'center', color:'#3C3C60', fontSize:12, padding:16 }}>Searching…</div>}
      {results.map(c => (
        <button key={c.id} onClick={() => onSelect(c.id)}
          style={{ width:'100%', textAlign:'left', display:'flex', alignItems:'center', gap:10, padding:'10px 12px', borderRadius:10, marginBottom:6,
            background:'rgba(18,18,42,0.9)', border:'1px solid #1C1C34', cursor:'pointer' }}>
          <BannerCircle color={c.banner_color} size={32} name={c.name} category={c.category}/>
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ display:'flex', alignItems:'center', gap:5 }}>
              <p style={{ color:'#E8E8F8', fontSize:13, fontWeight:600, margin:0, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{c.name}</p>
              {c.is_private && <Lock size={10} style={{ color:'#5C5C88', flexShrink:0 }}/>}
              {c.user_role && <span style={{ fontSize:9, padding:'1px 5px', borderRadius:5, background:'rgba(32,212,160,0.15)', color:'#20D4A0', flexShrink:0 }}>Joined</span>}
            </div>
            <p style={{ color:'#3C3C60', fontSize:11, margin:0 }}>{c.member_count || 0} members · {c.category}</p>
          </div>
          <ChevronRight size={13} style={{ color:'#3C3C60', flexShrink:0 }}/>
        </button>
      ))}
      {!loading && results.length === 0 && (search || cat !== 'All') && (
        <div style={{ textAlign:'center', padding:24, color:'#3C3C60' }}>
          <p style={{ fontSize:24, margin:'0 0 6px' }}>🔍</p>
          <p style={{ fontSize:12 }}>No communities found</p>
        </div>
      )}
    </div>
  )
}

// ── My Communities List ───────────────────────────────────────────────────────
function MyCommunities({ username, selectedId, onSelect }) {
  const [comms, setComms]     = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!username) return
    api.communities(username, true)
      .then(r => { setComms(r.communities || []); setLoading(false) })
      .catch(() => setLoading(false))
  }, [username])

  if (loading) return <div style={{ padding:20, color:'#3C3C60', fontSize:12, textAlign:'center' }}>Loading…</div>
  if (comms.length === 0) return (
    <div style={{ padding:16, textAlign:'center' }}>
      <p style={{ color:'#3C3C60', fontSize:12, lineHeight:1.6 }}>You haven't joined any communities yet. Use Explore above!</p>
    </div>
  )

  return (
    <div style={{ flex:1, overflowY:'auto', padding:'4px 8px' }}>
      {comms.map(c => (
        <button key={c.id} onClick={() => onSelect(c.id)}
          style={{ width:'100%', textAlign:'left', display:'flex', alignItems:'center', gap:10, padding:'9px 10px', borderRadius:11, marginBottom:3, cursor:'pointer', border:'1px solid',
            background: selectedId===c.id ? `${c.banner_color}20` : 'transparent',
            borderColor: selectedId===c.id ? `${c.banner_color}50` : 'transparent',
          }}>
          <BannerCircle color={c.banner_color} size={30} name={c.name} category={c.category}/>
          <div style={{ flex:1, minWidth:0 }}>
            <p style={{ color: selectedId===c.id ? '#E8E8F8' : '#A0A0C0', fontSize:13, fontWeight:600, margin:0, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{c.name}</p>
            <p style={{ color:'#3C3C60', fontSize:10, margin:0 }}>{c.member_count || 0} members</p>
          </div>
          {c.user_role === 'admin'     && <Crown  size={11} style={{ color:'#F0A030', flexShrink:0 }}/>}
          {c.user_role === 'moderator' && <Shield size={11} style={{ color:'#29B6F6', flexShrink:0 }}/>}
        </button>
      ))}
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function CommunityPage() {
  const {
    user,
    setViewingProfile,
    selectedCommunityId,
    setSelectedCommunityId,
  } = useStore()
  const username = user?.username || ''

  const [leftTab, setLeftTab]       = useState('mine')
  const selectedCid = selectedCommunityId
  const setSelectedCid = setSelectedCommunityId

  const [showCreate, setShowCreate] = useState(false)
  const [showNotifs, setShowNotifs] = useState(false)
  const [unread, setUnread]         = useState(0)
  const bellRef = useRef(null)

  // Automatically switch tab to 'mine' if a community is selected (e.g. redirected from profile)
  useEffect(() => {
    if (selectedCommunityId) {
      setLeftTab('mine')
    }
  }, [selectedCommunityId])

  useEffect(() => {
    if (!username) return
    const poll = () => api.unreadCount(username).then(r => setUnread(r.count || 0)).catch(() => {})
    poll()
    const t = setInterval(poll, 30000)
    return () => clearInterval(t)
  }, [username])

  function handleSelect(cid) { setSelectedCid(cid); setLeftTab('mine') }

  return (
    <div style={{ display:'flex', height:'100%', background:'#0A0A18', overflow:'hidden' }}>

      {/* Left sidebar */}
      <div style={{ width:252, borderRight:'1px solid #1C1C34', display:'flex', flexDirection:'column', background:'#0E0E1A', flexShrink:0 }}>
        <div style={{ padding:'12px 10px', borderBottom:'1px solid #1C1C34' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
            <span style={{ color:'#E8E8F8', fontSize:14, fontWeight:700 }}>🙏 Communities</span>
            <div style={{ display:'flex', gap:5, alignItems:'center' }}>
              {/* Bell */}
              <div style={{ position:'relative' }}>
                <button ref={bellRef} onClick={() => setShowNotifs(!showNotifs)}
                  style={{ padding:'5px', borderRadius:9, background:'rgba(44,44,80,0.4)', border:'1px solid #2A2A50', color:'#7070A0', cursor:'pointer', display:'flex', position:'relative' }}>
                  <Bell size={13}/>
                  {unread > 0 && (
                    <span style={{ position:'absolute', top:-5, right:-5, background:'#FF6060', color:'#fff', fontSize:8, fontWeight:700, borderRadius:'50%', minWidth:15, height:15, display:'flex', alignItems:'center', justifyContent:'center', padding:'0 2px' }}>
                      {unread > 9 ? '9+' : unread}
                    </span>
                  )}
                </button>
              </div>
              <AnimatePresence>
                {showNotifs && <NotifPanel username={username} anchorRef={bellRef} onClose={() => { setShowNotifs(false); setUnread(0) }}/>}
              </AnimatePresence>
              <button onClick={() => setShowCreate(true)}
                style={{ padding:'5px 10px', borderRadius:9, background:'rgba(112,96,255,0.15)', border:'1px solid rgba(112,96,255,0.3)', color:'#B0A0FF', cursor:'pointer', display:'flex', alignItems:'center', gap:4, fontSize:11 }}>
                <Plus size={12}/> New
              </button>
            </div>
          </div>

          {/* Tab switcher */}
          <div style={{ display:'flex', gap:4 }}>
            {[['mine','My Communities'],['explore','🔍 Explore']].map(([t,lbl]) => (
              <button key={t} onClick={() => setLeftTab(t)}
                style={{ flex:1, padding:'5px 6px', borderRadius:9, fontSize:10, fontWeight:600, cursor:'pointer', border:'1px solid',
                  background: leftTab===t ? 'rgba(112,96,255,0.15)' : 'rgba(28,28,52,0.4)',
                  color:      leftTab===t ? '#B0A0FF' : '#4C4C78',
                  borderColor:leftTab===t ? 'rgba(112,96,255,0.3)' : '#1C1C34',
                }}>
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {leftTab === 'mine'
          ? <MyCommunities username={username} selectedId={selectedCid} onSelect={setSelectedCid}/>
          : <ExplorePanel username={username} onSelect={handleSelect}/>
        }
      </div>

      {/* Main content */}
      <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
        <AnimatePresence mode="wait">
          {selectedCid ? (
            <motion.div key={selectedCid} initial={{ opacity:0, x:12 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-12 }}
              style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
              <CommunityDetail cid={selectedCid} username={username} onOpenProfile={setViewingProfile}/>
            </motion.div>
          ) : (
            <motion.div key="welcome" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
              style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', padding:32, textAlign:'center' }}>
              <div style={{ fontSize:56, marginBottom:16 }}>🕉️</div>
              <h2 style={{ color:'#E8E8F8', fontSize:20, fontWeight:700, margin:'0 0 8px' }}>Welcome to Communities</h2>
              <p style={{ color:'#4C4C78', fontSize:14, maxWidth:360, lineHeight:1.7 }}>
                Connect with fellow spiritual seekers. Join or create communities around meditation, yoga, Vedic wisdom and more.
              </p>
              <div style={{ display:'flex', gap:12, marginTop:24 }}>
                <button onClick={() => setShowCreate(true)}
                  style={{ padding:'10px 24px', borderRadius:12, background:'#7060FF', border:'none', color:'#fff', fontWeight:600, fontSize:14, cursor:'pointer' }}>
                  + Create Community
                </button>
                <button onClick={() => setLeftTab('explore')}
                  style={{ padding:'10px 24px', borderRadius:12, background:'rgba(32,212,160,0.12)', border:'1px solid rgba(32,212,160,0.25)', color:'#20D4A0', fontWeight:600, fontSize:14, cursor:'pointer' }}>
                  Explore
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {showCreate && (
          <CreateModal username={username} onClose={() => setShowCreate(false)}
            onCreate={(cid) => { setSelectedCid(cid); setLeftTab('mine') }}/>
        )}
      </AnimatePresence>

      <style>{`@keyframes spin { to { transform:rotate(360deg) } }`}</style>
    </div>
  )
}
