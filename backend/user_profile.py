"""
user_profile.py — User profile: bio, photo, badges, public activity view.

Tables added:
  user_profiles  — per-user bio + photo path + updated_at

Username change cascades across all relevant tables (no FK integer ID, so we
do it manually inside a single transaction).
"""

import os
import re
import sqlite3

DB_PATH   = os.path.join(os.path.dirname(__file__), 'soulfriend.db')
PHOTO_DIR = os.path.join(os.path.dirname(__file__), 'uploads', 'profiles')

os.makedirs(PHOTO_DIR, exist_ok=True)

# ── Basic offensive-word list (extend as needed) ─────────────────────────────
_BAD = [
    'fuck', 'shit', 'ass', 'bitch', 'bastard', 'cunt', 'damn',
    'dick', 'cock', 'pussy', 'nigger', 'faggot', 'slut', 'whore',
]
_USERNAME_RE = re.compile(r'^[a-z0-9_]{3,30}$')


# ── DB helpers ────────────────────────────────────────────────────────────────

def _conn():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    return c


def init_profile_tables():
    with _conn() as conn:
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS user_profiles (
            username   TEXT PRIMARY KEY,
            bio        TEXT    DEFAULT '',
            photo_ext  TEXT    DEFAULT '',
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """)
        conn.commit()


def _ensure(username: str, conn=None):
    """Upsert an empty profile row so every user always has one."""
    def _do(c):
        c.execute(
            "INSERT OR IGNORE INTO user_profiles (username) VALUES (?)",
            (username,)
        )
    if conn:
        _do(conn)
    else:
        with _conn() as c:
            _do(c); c.commit()


# ── Photo helpers ─────────────────────────────────────────────────────────────

def photo_path_for(username: str, ext: str) -> str:
    return os.path.join(PHOTO_DIR, f"{username}.{ext}")


def get_photo_path(username: str) -> str | None:
    for ext in ('jpg', 'png', 'jpeg', 'webp'):
        p = photo_path_for(username, ext)
        if os.path.exists(p):
            return p
    return None


# ── Profile read ──────────────────────────────────────────────────────────────

def get_profile(username: str) -> dict:
    _ensure(username)
    with _conn() as conn:
        row = conn.execute(
            "SELECT * FROM user_profiles WHERE LOWER(username)=?",
            (username.lower(),)
        ).fetchone()
    p = dict(row) if row else {'username': username, 'bio': '', 'photo_ext': ''}
    p['has_photo'] = bool(get_photo_path(p['username']))
    return p


def get_full_profile(username: str) -> dict:
    """All data needed for the public profile page."""
    _ensure(username)
    profile  = get_profile(username)
    comms    = _user_communities(username)
    posts    = _user_posts(username, limit=15)
    badges   = _compute_badges(username)
    stats    = _stats(username)
    return {
        **profile,
        'communities': comms,
        'recent_posts': posts,
        'badges': badges,
        'stats': stats,
    }


# ── Profile write ─────────────────────────────────────────────────────────────

def update_bio(username: str, bio: str) -> tuple[bool, str]:
    bio = bio.strip()[:150]
    _ensure(username)
    with _conn() as conn:
        conn.execute(
            "UPDATE user_profiles SET bio=?, updated_at=CURRENT_TIMESTAMP WHERE LOWER(username)=?",
            (bio, username.lower())
        )
        conn.commit()
    return True, "Bio updated"


def save_photo(username: str, image_bytes: bytes, content_type: str) -> tuple[bool, str]:
    if len(image_bytes) > 5 * 1024 * 1024:
        return False, "Image too large (max 5 MB)"

    ext_map = {
        'image/jpeg': 'jpg', 'image/jpg': 'jpg',
        'image/png':  'png', 'image/webp': 'webp',
    }
    ext = ext_map.get(content_type.lower(), 'jpg')

    # Remove old photo(s)
    for old_ext in ('jpg', 'png', 'jpeg', 'webp'):
        old = photo_path_for(username, old_ext)
        if os.path.exists(old):
            try: os.remove(old)
            except: pass

    path = photo_path_for(username, ext)
    try:
        with open(path, 'wb') as f:
            f.write(image_bytes)
    except Exception as e:
        return False, f"Could not save file: {e}"

    _ensure(username)
    with _conn() as conn:
        conn.execute(
            "UPDATE user_profiles SET photo_ext=?, updated_at=CURRENT_TIMESTAMP WHERE LOWER(username)=?",
            (ext, username.lower())
        )
        conn.commit()
    return True, "Photo saved"


def change_username(old: str, new: str) -> tuple[bool, str]:
    """
    Rename a user across ALL tables atomically.
    Returns (success, message).
    """
    new = new.strip().lower()
    old_lower = old.strip().lower()

    if new == old_lower:
        return False, "New username is the same as current"
    if not _USERNAME_RE.match(new):
        return False, "Username must be 3-30 characters, letters/numbers/underscores only"
    if any(w in new for w in _BAD):
        return False, "Username contains inappropriate words"

    with _conn() as conn:
        # Check uniqueness
        exists = conn.execute(
            "SELECT 1 FROM users WHERE LOWER(username)=?", (new,)
        ).fetchone()
        if exists:
            return False, "That username is already taken"

        # Cascade rename
        stmts = [
            ("UPDATE users            SET username=? WHERE LOWER(username)=?", (new, old_lower)),
            ("UPDATE chat_sessions    SET username=? WHERE LOWER(username)=?", (new, old_lower)),
            ("UPDATE community_members SET username=? WHERE LOWER(username)=?", (new, old_lower)),
            ("UPDATE community_posts  SET username=? WHERE LOWER(username)=?", (new, old_lower)),
            ("UPDATE communities      SET created_by=? WHERE LOWER(created_by)=?", (new, old_lower)),
            ("UPDATE post_reports     SET reported_by=? WHERE LOWER(reported_by)=?", (new, old_lower)),
            ("UPDATE user_profiles    SET username=? WHERE LOWER(username)=?", (new, old_lower)),
        ]
        for sql, params in stmts:
            conn.execute(sql, params)
        conn.commit()

    # Rename photo file if present
    for ext in ('jpg', 'png', 'jpeg', 'webp'):
        old_path = photo_path_for(old_lower, ext)
        if os.path.exists(old_path):
            try:
                os.rename(old_path, photo_path_for(new, ext))
            except Exception:
                pass
            break

    return True, "Username changed"


# ── Badges ────────────────────────────────────────────────────────────────────

def _compute_badges(username: str) -> list[dict]:
    try:
        with _conn() as conn:
            posts = conn.execute(
                "SELECT COUNT(*) as n FROM community_posts WHERE LOWER(username)=? AND is_deleted=0",
                (username.lower(),)
            ).fetchone()['n']
            comms = conn.execute(
                "SELECT COUNT(*) as n FROM community_members WHERE LOWER(username)=?",
                (username.lower(),)
            ).fetchone()['n']
            admins = conn.execute(
                "SELECT COUNT(*) as n FROM community_members WHERE LOWER(username)=? AND role='admin'",
                (username.lower(),)
            ).fetchone()['n']
    except Exception:
        posts, comms, admins = 0, 0, 0

    badges = [{'emoji': '🌱', 'label': 'Seeker',       'desc': 'Joined SoulFriend'}]
    if comms  >= 1:  badges.append({'emoji': '🙏', 'label': 'Community Member', 'desc': 'Joined a spiritual community'})
    if posts  >= 1:  badges.append({'emoji': '📿', 'label': 'Voice of Dharma',  'desc': 'Shared spiritual wisdom'})
    if posts  >= 5:  badges.append({'emoji': '🕉️', 'label': 'Spiritual Seeker', 'desc': '5+ spiritual posts'})
    if posts  >= 15: badges.append({'emoji': '🪔', 'label': 'Enlightened Soul', 'desc': '15+ spiritual posts'})
    if admins >= 1:  badges.append({'emoji': '👑', 'label': 'Community Leader', 'desc': 'Admin of a community'})
    return badges


def _stats(username: str) -> dict:
    try:
        with _conn() as conn:
            posts = conn.execute(
                "SELECT COUNT(*) as n FROM community_posts WHERE LOWER(username)=? AND is_deleted=0",
                (username.lower(),)
            ).fetchone()['n']
            comms = conn.execute(
                "SELECT COUNT(*) as n FROM community_members WHERE LOWER(username)=?",
                (username.lower(),)
            ).fetchone()['n']
        return {'posts': posts, 'communities': comms}
    except Exception:
        return {'posts': 0, 'communities': 0}


def _user_communities(username: str) -> list[dict]:
    try:
        with _conn() as conn:
            rows = conn.execute("""
                SELECT c.id, c.name, c.description, c.banner_color,
                       cm.role, cm.joined_at,
                       COUNT(DISTINCT cm2.username) AS member_count
                FROM community_members cm
                JOIN communities c ON c.id = cm.community_id
                LEFT JOIN community_members cm2 ON cm2.community_id = c.id
                WHERE LOWER(cm.username)=?
                GROUP BY c.id
                ORDER BY cm.joined_at DESC
            """, (username.lower(),)).fetchall()
        return [dict(r) for r in rows]
    except Exception:
        return []


def _user_posts(username: str, limit: int = 15) -> list[dict]:
    try:
        with _conn() as conn:
            rows = conn.execute("""
                SELECT p.id, p.content, p.created_at, p.community_id,
                       c.name AS community_name, c.banner_color
                FROM community_posts p
                JOIN communities c ON c.id = p.community_id
                WHERE LOWER(p.username)=? AND p.is_deleted=0
                ORDER BY p.created_at DESC
                LIMIT ?
            """, (username.lower(), limit)).fetchall()
        return [dict(r) for r in rows]
    except Exception:
        return []


# ── AI bio suggestion ─────────────────────────────────────────────────────────

def suggest_bio(username: str, groq_api_key: str) -> str:
    """Ask Groq to craft a short spiritual bio for the username."""
    try:
        from groq import Groq
        client = Groq(api_key=groq_api_key)
        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are a creative assistant for SoulFriend, an Indian spiritual community app. "
                        "Write a short, warm, first-person bio (max 120 characters) for a user on the platform. "
                        "The bio should feel spiritual, peaceful, and authentic. "
                        "Use simple language. Do NOT use hashtags or emojis. "
                        "Return ONLY the bio text, nothing else."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Write a spiritual bio for a user named '{username}'.",
                },
            ],
            max_tokens=60,
            temperature=0.85,
        )
        return resp.choices[0].message.content.strip()[:150]
    except Exception as e:
        print(f"[Profile AI] Bio suggestion failed: {e}")
        return "Seeking peace, wisdom, and spiritual growth on this sacred journey."
