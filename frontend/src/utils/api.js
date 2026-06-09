const R = (path, opts = {}) =>
  fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json' }, ...opts })
    .then(r => { if (!r.ok) throw new Error(`${path} → ${r.status}`); return r.json() })

export const api = {
  // ── Auth ──────────────────────────────────────────────────────────────────
  login:      (u, p)    => R('/auth/login',  { method:'POST', body: JSON.stringify({ username:u, password:p }) }),
  register:   (u, p)    => R('/auth/register',{ method:'POST', body: JSON.stringify({ username:u, password:p }) }),

  // ── Sessions & Messages ───────────────────────────────────────────────────
  sessions:   (u)       => R(`/sessions/${u}`),
  messages:   (sid)     => R(`/messages/${sid}`),
  delSession: (sid)     => R(`/sessions/${sid}`, { method:'DELETE' }),
  newSession: (u)       => R('/sessions', { method:'POST', body: JSON.stringify({ username:u }) }),

  // ── Documents ─────────────────────────────────────────────────────────────
  documents:  (u)       => R(`/documents/${u}`),
  delDocument:(u, hash) => R(`/documents/${u}/${hash}`, { method:'DELETE' }),

  // ── Status ────────────────────────────────────────────────────────────────
  status:     ()        => R('/status'),
  upload: (file, u) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('username', u)
    return fetch('/api/upload', { method:'POST', body: fd }).then(r => r.json())
  },

  // ── Profile ───────────────────────────────────────────────────────────────
  getProfile:       (u)                    => R(`/profile/${encodeURIComponent(u)}`),
  updateProfile:    (username, bio, new_username) =>
    R('/profile/update', { method:'PUT', body: JSON.stringify({ username, bio, new_username: new_username || '' }) }),
  suggestBio:       (u)                    => R(`/profile/${encodeURIComponent(u)}/suggest-bio`, { method:'POST' }),
  uploadProfilePhoto: (file, username) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('username', username)
    return fetch('/api/profile/upload-photo', { method:'POST', body: fd }).then(r => r.json())
  },
  profilePhotoUrl:  (u) => `/api/profile/${encodeURIComponent(u)}/photo`,

  // ── Community: Core ───────────────────────────────────────────────────────
  communities:      (username, only_joined = false) =>
    R(`/communities?username=${encodeURIComponent(username || '')}&only_joined=${only_joined}`),
  createCommunity:  (data) =>
    R('/communities', { method:'POST', body: JSON.stringify(data) }),
  getCommunity:     (cid, username) =>
    R(`/communities/${cid}?username=${encodeURIComponent(username || '')}`),
  deleteCommunity:  (cid, username) =>
    R(`/communities/${cid}?username=${encodeURIComponent(username)}`, { method:'DELETE' }),
  updateCommunity:  (cid, data) =>
    R(`/communities/${cid}/settings`, { method:'PUT', body: JSON.stringify(data) }),
  getCategories:    () => R('/communities/categories'),

  // ── Community: Explore / Recommend ───────────────────────────────────────
  exploreCommunities: (username, category, search) => {
    const p = new URLSearchParams()
    if (username) p.set('username', username)
    if (category && category !== 'All') p.set('category', category)
    if (search) p.set('search', search)
    return R(`/communities/explore?${p.toString()}`)
  },
  recommendations:  (username) => R(`/communities/recommendations/${encodeURIComponent(username)}`),

  // ── Community: Membership ─────────────────────────────────────────────────
  joinCommunity:    (cid, username) =>
    R(`/communities/${cid}/join`,  { method:'POST', body: JSON.stringify({ username }) }),
  leaveCommunity:   (cid, username) =>
    R(`/communities/${cid}/leave`, { method:'POST', body: JSON.stringify({ username }) }),
  communityMembers: (cid) => R(`/communities/${cid}/members`),
  promoteMember:    (cid, target, requester, new_role) =>
    R(`/communities/${cid}/members/${encodeURIComponent(target)}/promote`,
      { method:'POST', body: JSON.stringify({ requester, new_role }) }),
  banMember:        (cid, target, requester, reason = '') =>
    R(`/communities/${cid}/members/${encodeURIComponent(target)}/ban`,
      { method:'POST', body: JSON.stringify({ requester, target, reason }) }),
  unbanMember:      (cid, target, requester) =>
    R(`/communities/${cid}/members/${encodeURIComponent(target)}/ban?requester=${encodeURIComponent(requester)}`,
      { method:'DELETE' }),

  // ── Community: Join Requests ──────────────────────────────────────────────
  joinRequests:     (cid, requester) =>
    R(`/communities/${cid}/join-requests?requester=${encodeURIComponent(requester)}`),
  approveJoin:      (cid, target, requester) =>
    R(`/communities/${cid}/join-requests/${encodeURIComponent(target)}/approve`,
      { method:'POST', body: JSON.stringify({ requester }) }),
  rejectJoin:       (cid, target, requester) =>
    R(`/communities/${cid}/join-requests/${encodeURIComponent(target)}/reject`,
      { method:'POST', body: JSON.stringify({ requester }) }),

  // ── Community: Posts ──────────────────────────────────────────────────────
  communityPosts:   (cid, username = '') =>
    R(`/communities/${cid}/posts?username=${encodeURIComponent(username)}`),
  createPost:       (cid, username, content) =>
    R(`/communities/${cid}/posts`, { method:'POST', body: JSON.stringify({ username, content }) }),
  deletePost:       (cid, post_id, username) =>
    R(`/communities/${cid}/posts/${post_id}?username=${encodeURIComponent(username)}`, { method:'DELETE' }),
  reportPost:       (cid, post_id, reported_by, reason = '') =>
    R(`/communities/${cid}/posts/${post_id}/report`, { method:'POST', body: JSON.stringify({ reported_by, reason }) }),

  // ── Community: Likes ──────────────────────────────────────────────────────
  likePost:         (cid, post_id, username) =>
    R(`/communities/${cid}/posts/${post_id}/like`, { method:'POST', body: JSON.stringify({ username }) }),
  likeComment:      (cid, post_id, comment_id, username) =>
    R(`/communities/${cid}/posts/${post_id}/comments/${comment_id}/like`,
      { method:'POST', body: JSON.stringify({ username }) }),

  // ── Community: Comments ───────────────────────────────────────────────────
  getComments:      (cid, post_id, username = '') =>
    R(`/communities/${cid}/posts/${post_id}/comments?username=${encodeURIComponent(username)}`),
  addComment:       (cid, post_id, username, content, parent_id = null) =>
    R(`/communities/${cid}/posts/${post_id}/comments`,
      { method:'POST', body: JSON.stringify({ username, content, parent_id }) }),
  deleteComment:    (cid, post_id, comment_id, username) =>
    R(`/communities/${cid}/posts/${post_id}/comments/${comment_id}?username=${encodeURIComponent(username)}`,
      { method:'DELETE' }),

  // ── Notifications ─────────────────────────────────────────────────────────
  getNotifications: (username, limit = 30) =>
    R(`/notifications/${encodeURIComponent(username)}?limit=${limit}`),
  unreadCount:      (username) =>
    R(`/notifications/unread-count/${encodeURIComponent(username)}`),
  markRead:         (notif_id, username) =>
    R(`/notifications/${notif_id}/read`, { method:'POST', body: JSON.stringify({ username }) }),
  markAllRead:      (username) =>
    R(`/notifications/read-all/${encodeURIComponent(username)}`, { method:'POST' }),
}
