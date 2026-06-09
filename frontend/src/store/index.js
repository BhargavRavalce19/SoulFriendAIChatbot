import { create } from 'zustand'

// Restore user from localStorage on load
const _savedUser = (() => {
  try {
    const raw = localStorage.getItem('sf_user')
    return raw ? JSON.parse(raw) : null
  } catch { return null }
})()

export const useStore = create((set, get) => ({
  // ── Auth ─────────────────────────────────────────────────────────
  user:    _savedUser,
  setUser: (u) => {
    try { localStorage.setItem('sf_user', JSON.stringify(u)) } catch {}
    set({ user: u })
  },
  logout:  () => {
    try { localStorage.removeItem('sf_user') } catch {}
    set({
      user: null, sessions: [], currentSid: null,
      messages: [], status: 'idle', lastSources: [],
      ttsAudio: null, avatarVideo: null,
    })
  },

  // ── Sessions ─────────────────────────────────────────────────────
  sessions:      [],
  setSessions:   (s) => set({ sessions: s }),
  currentSid:    null,
  setCurrentSid: (id) => set({ currentSid: id }),

  upsertSession: (session) => set((s) => {
    const exists = s.sessions.find(x => x.id === session.id)
    return exists
      ? { sessions: s.sessions.map(x => x.id === session.id ? { ...x, ...session } : x) }
      : { sessions: [session, ...s.sessions] }
  }),
  removeSession: (id) => set((s) => ({
    sessions:   s.sessions.filter(x => x.id !== id),
    currentSid: s.currentSid === id ? null : s.currentSid,
    messages:   s.currentSid === id ? [] : s.messages,
  })),

  // ── Messages ─────────────────────────────────────────────────────
  messages:    [],
  setMessages: (m) => set({ messages: m }),

  appendMessage: (msg) => set((s) => ({ messages: [...s.messages, msg] })),

  patchLastAI: (text) => set((s) => {
    const msgs = [...s.messages]
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'assistant') {
        msgs[i] = { ...msgs[i], content: text }
        return { messages: msgs }
      }
    }
    return {}
  }),

  finalizeLastAI: (opts = {}) => set((s) => {
    const msgs = [...s.messages]
    for (let i = msgs.length - 1; i >= 0; i--) {
      if (msgs[i].role === 'assistant') {
        msgs[i] = { ...msgs[i], streaming: false, ...opts }
        return { messages: msgs }
      }
    }
    return {}
  }),

  // ── Pipeline status ───────────────────────────────────────────────
  // 'idle' | 'thinking' | 'transcribing' | 'speaking' | 'avatar' | 'listening'
  status:    'idle',
  setStatus: (s) => set({ status: s }),

  // ── Language ──────────────────────────────────────────────────────
  langCode:  'english',
  langBadge: '',
  setLang:   (code, badge) => set({ langCode: code, langBadge: badge }),

  // ── Sources ───────────────────────────────────────────────────────
  lastSources:    [],
  setLastSources: (items) => set({ lastSources: items }),

  // ── Audio / Video ─────────────────────────────────────────────────
  ttsAudio:       null,   // base64 mp3
  setTtsAudio:    (d) => set({ ttsAudio: d }),
  avatarVideo:    null,   // base64 mp4
  setAvatarVideo: (d) => set({ avatarVideo: d }),
  isSpeaking:     false,
  setIsSpeaking:  (v) => set({ isSpeaking: v }),

  // ── UI toggles ────────────────────────────────────────────────────
  ttsOn:         false,
  setTtsOn:      (v) => set({ ttsOn: v }),
  avatarOn:      false,
  setAvatarOn:   (v) => set({ avatarOn: v }),
  showAvatar:    false,
  setShowAvatar: (v) => set({ showAvatar: v }),
  sidebarOpen:   true,
  setSidebarOpen:(v) => set({ sidebarOpen: v }),

  // ── Documents ─────────────────────────────────────────────────────
  documents:    [],
  setDocuments: (d) => set({ documents: d }),

  // ── Page routing ('chat' | 'community') ──────────────────────────
  currentPage:    'chat',
  setCurrentPage: (p) => set({ currentPage: p }),

  // ── Profile overlay (null = closed, string = username being viewed) ──
  viewingProfile:    null,
  setViewingProfile: (u) => set({ viewingProfile: u }),

  // ── Community / Post selection routing ──────────────────────────
  selectedCommunityId:    null,
  setSelectedCommunityId: (id) => set({ selectedCommunityId: id }),
  selectedPostId:         null,
  setSelectedPostId:      (id) => set({ selectedPostId: id }),
}))
