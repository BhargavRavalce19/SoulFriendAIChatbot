import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Eye, EyeOff, Loader2, KeyRound, UserPlus } from 'lucide-react'
import { useStore } from '../store/index.js'
import { api }      from '../utils/api.js'
import DoodleBg    from '../components/DoodleBg.jsx'

/* ── Decorative mandala rings ── */
function Rings() {
  const sizes = [160, 260, 380, 500, 640]
  return (
    <div className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden">
      {sizes.map((s, i) => (
        <div key={i} className="absolute rounded-full"
          style={{
            width: s, height: s,
            border: `1px solid rgba(112,96,255,${0.09 - i*0.015})`,
            animation: `spin ${10 + i*6}s linear infinite ${i%2 ? 'reverse' : ''}`,
          }} />
      ))}
      <div className="absolute inset-0"
        style={{ background: 'radial-gradient(ellipse 60% 50% at 50% 50%, rgba(112,96,255,0.07) 0%, transparent 70%)' }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

/* ── Single input row ── */
function Field({ label, type, value, onChange, placeholder, autoComplete }) {
  const [show, setShow] = useState(false)
  const isPwd = type === 'password'
  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium uppercase tracking-widest" style={{ color:'#4C4C78' }}>
        {label}
      </label>
      <div className="relative">
        <input
          className="sf-input pr-10"
          type={isPwd && show ? 'text' : type}
          value={value}
          onChange={e => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
        />
        {isPwd && (
          <button type="button" tabIndex={-1}
            onClick={() => setShow(v => !v)}
            className="absolute right-3 top-1/2 -translate-y-1/2 transition-colors"
            style={{ color:'#4C4C78' }}
          >
            {show ? <EyeOff size={15}/> : <Eye size={15}/>}
          </button>
        )}
      </div>
    </div>
  )
}

/* ── Alert banner ── */
function Alert({ msg, type }) {
  if (!msg) return null
  const ok = type === 'success'
  return (
    <motion.div initial={{ opacity:0, height:0 }} animate={{ opacity:1, height:'auto' }} exit={{ opacity:0, height:0 }}
      className="overflow-hidden rounded-xl px-4 py-3 text-sm"
      style={{
        background: ok ? 'rgba(32,212,160,0.08)' : 'rgba(220,38,38,0.08)',
        color:      ok ? '#20D4A0'                : '#F87171',
        border:     `1px solid ${ok ? 'rgba(32,212,160,0.2)' : 'rgba(220,38,38,0.2)'}`,
      }}>
      {msg}
    </motion.div>
  )
}

export default function AuthPage() {
  const setUser = useStore(s => s.setUser)
  const [tab,     setTab]     = useState('login')
  const [busy,    setBusy]    = useState(false)
  const [err,     setErr]     = useState('')
  const [ok,      setOk]      = useState('')

  const [lu, setLu] = useState('')
  const [lp, setLp] = useState('')

  const [ru, setRu] = useState('')
  const [rp, setRp] = useState('')
  const [rc, setRc] = useState('')

  function switchTab(t) { setTab(t); setErr(''); setOk('') }

  async function doLogin(e) {
    e.preventDefault()
    setErr(''); setOk('')
    if (!lu || !lp) { setErr('Please fill all fields.'); return }
    setBusy(true)
    try {
      const res = await api.login(lu, lp)
      if (res.success) setUser({ username: res.username })
      else setErr(res.message)
    } catch { setErr('Cannot reach server. Is the backend running?') }
    finally { setBusy(false) }
  }

  async function doRegister(e) {
    e.preventDefault()
    setErr(''); setOk('')
    if (!ru || !rp || !rc) { setErr('Please fill all fields.'); return }
    if (rp !== rc) { setErr('Passwords do not match.'); return }
    setBusy(true)
    try {
      const res = await api.register(ru, rp)
      if (res.success) { setOk(res.message + ' You can now log in.'); switchTab('login'); setLu(ru) }
      else setErr(res.message)
    } catch { setErr('Cannot reach server. Is the backend running?') }
    finally { setBusy(false) }
  }

  return (
    <div className="min-h-screen flex items-center justify-center relative" style={{ background:'#080810' }}>
      <DoodleBg opacity={0.09} seed={42} density={70} />
      <Rings />

      <motion.div
        initial={{ opacity:0, y:28, scale:0.97 }}
        animate={{ opacity:1, y:0,  scale:1 }}
        transition={{ duration:.5, ease:[.22,1,.36,1] }}
        className="relative z-10 w-full max-w-sm mx-4"
      >
        {/* Logo */}
        <div className="text-center mb-8 select-none">
          <motion.div animate={{ y:[0,-8,0] }} transition={{ duration:3.5, repeat:Infinity, ease:'easeInOut' }}
            className="text-7xl mb-5 block">🙏</motion.div>
          <h1 className="font-display text-3xl font-bold mb-1 text-gradient tracking-wider">
            SoulFriend
          </h1>
          <p className="text-sm" style={{ color:'#4C4C78' }}>Your spiritual AI companion</p>
        </div>

        {/* Card */}
        <div className="glass rounded-2xl p-6 space-y-5">

          {/* Tab switcher */}
          <div className="flex rounded-xl overflow-hidden p-0.5"
            style={{ background:'rgba(14,14,26,0.9)', border:'1px solid rgba(44,44,80,0.7)' }}>
            {[['login','🔑 Sign In'],['register','📝 Register']].map(([t, label]) => (
              <button key={t} onClick={() => switchTab(t)}
                className="flex-1 py-2 text-sm font-medium rounded-lg transition-all duration-200"
                style={{
                  background: tab === t ? 'linear-gradient(135deg,rgba(112,96,255,0.28),rgba(147,51,234,0.2))' : 'transparent',
                  color:      tab === t ? '#E8E8F8' : '#4C4C78',
                  border:     tab === t ? '1px solid rgba(112,96,255,0.3)' : '1px solid transparent',
                }}>
                {label}
              </button>
            ))}
          </div>

          {/* Alerts */}
          <AnimatePresence>
            {err && <Alert key="err" msg={err} type="error" />}
            {ok  && <Alert key="ok"  msg={ok}  type="success" />}
          </AnimatePresence>

          {/* Forms */}
          <AnimatePresence mode="wait">
            {tab === 'login' ? (
              <motion.form key="login"
                initial={{ opacity:0, x:-16 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:16 }}
                transition={{ duration:.2 }}
                onSubmit={doLogin} className="space-y-4">
                <Field label="Username" type="text"     value={lu} onChange={setLu} placeholder="your username"     autoComplete="username"/>
                <Field label="Password" type="password" value={lp} onChange={setLp} placeholder="••••••••"           autoComplete="current-password"/>
                <button type="submit" className="btn-primary w-full mt-1" disabled={busy}>
                  {busy ? <Loader2 size={15} className="animate-spin"/> : <KeyRound size={15}/>}
                  {busy ? 'Signing in…' : 'Sign In'}
                </button>
              </motion.form>
            ) : (
              <motion.form key="register"
                initial={{ opacity:0, x:16 }} animate={{ opacity:1, x:0 }} exit={{ opacity:0, x:-16 }}
                transition={{ duration:.2 }}
                onSubmit={doRegister} className="space-y-4">
                <Field label="Username"         type="text"     value={ru} onChange={setRu} placeholder="letters & numbers, 3+" autoComplete="username"/>
                <Field label="Password"         type="password" value={rp} onChange={setRp} placeholder="min 6 characters"       autoComplete="new-password"/>
                <Field label="Confirm Password" type="password" value={rc} onChange={setRc} placeholder="repeat password"         autoComplete="new-password"/>
                <button type="submit" className="btn-primary w-full mt-1" disabled={busy}>
                  {busy ? <Loader2 size={15} className="animate-spin"/> : <UserPlus size={15}/>}
                  {busy ? 'Creating…' : 'Create Account'}
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>

        {/* Example chips */}
        <motion.div initial={{ opacity:0 }} animate={{ opacity:1 }} transition={{ delay:.5 }}
          className="mt-5 flex flex-wrap justify-center gap-2">
          {['"How to deal with failure?"','"मुझे शांति कैसे मिले?"','"ગુજરાતીમાં પ્રશ્ન"'].map((q,i) => (
            <span key={i} className="text-xs px-3 py-1 rounded-full"
              style={{ background:'rgba(112,96,255,0.07)', color:'#4C4C78', border:'1px solid rgba(44,44,80,0.5)' }}>
              {q}
            </span>
          ))}
        </motion.div>
      </motion.div>
    </div>
  )
}
