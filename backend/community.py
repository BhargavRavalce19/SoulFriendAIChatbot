"""
community.py — Full-featured community system.

Tables:
  communities              — community meta + category + private flag + rules
  community_members        — members with roles: admin | moderator | member
  community_posts          — posts (text)
  post_reports             — admin reports → AI moderation
  post_comments            — threaded comments (parent_id for replies)
  post_likes               — one like per user per post
  comment_likes            — one like per user per comment
  notifications            — in-app notifications
  community_bans           — banned users per community
  community_join_requests  — join requests for private communities
"""

import os
import sqlite3

DB_PATH = os.path.join(os.path.dirname(__file__), 'soulfriend.db')

CATEGORIES = [
    'Spirituality', 'Meditation', 'Yoga', 'Vedic', 'Bhakti',
    'Gita & Upanishads', 'Ayurveda', 'Mantra & Prayer',
    'Karma & Dharma', 'Buddhism', 'Jainism', 'Sikhism', 'General',
]

BANNER_COLORS = [
    '#7060FF', '#FF6060', '#20D4A0', '#F0A030',
    '#E040FB', '#29B6F6', '#FF7043', '#66BB6A',
]


# ── DB helpers ────────────────────────────────────────────────────────────────

def _conn():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA foreign_keys=ON")
    return c


def _add_column_if_missing(conn, table, column, col_def):
    """Safe ALTER TABLE … ADD COLUMN (no-op if already present)."""
    try:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {col_def}")
    except Exception:
        pass


def init_community_tables():
    """Create / migrate all community tables. Safe to call on every startup."""
    with _conn() as conn:
        # ── Core tables ──────────────────────────────────────────────────────
        conn.executescript("""
        CREATE TABLE IF NOT EXISTS communities (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            name         TEXT    NOT NULL,
            description  TEXT    DEFAULT '',
            created_by   TEXT    NOT NULL,
            banner_color TEXT    DEFAULT '#7060FF',
            category     TEXT    DEFAULT 'General',
            is_private   INTEGER DEFAULT 0,
            rules        TEXT    DEFAULT '',
            created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS community_members (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            community_id INTEGER NOT NULL,
            username     TEXT    NOT NULL,
            role         TEXT    DEFAULT 'member',
            joined_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(community_id, username),
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS community_posts (
            id             INTEGER PRIMARY KEY AUTOINCREMENT,
            community_id   INTEGER NOT NULL,
            username       TEXT    NOT NULL,
            content        TEXT    NOT NULL,
            is_deleted     INTEGER DEFAULT 0,
            deleted_reason TEXT    DEFAULT '',
            created_at     DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS post_reports (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id      INTEGER NOT NULL,
            reported_by  TEXT    NOT NULL,
            reason       TEXT    DEFAULT '',
            ai_verdict   TEXT    DEFAULT '',
            auto_deleted INTEGER DEFAULT 0,
            created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS post_comments (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id    INTEGER NOT NULL,
            username   TEXT    NOT NULL,
            content    TEXT    NOT NULL,
            parent_id  INTEGER DEFAULT NULL,
            is_deleted INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (post_id)   REFERENCES community_posts(id) ON DELETE CASCADE,
            FOREIGN KEY (parent_id) REFERENCES post_comments(id)   ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS post_likes (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id    INTEGER NOT NULL,
            username   TEXT    NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(post_id, username),
            FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS comment_likes (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            comment_id INTEGER NOT NULL,
            username   TEXT    NOT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(comment_id, username),
            FOREIGN KEY (comment_id) REFERENCES post_comments(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT    NOT NULL,
            type          TEXT    NOT NULL,
            message       TEXT    NOT NULL,
            is_read       INTEGER DEFAULT 0,
            ref_id        INTEGER,
            ref_type      TEXT    DEFAULT '',
            community_id  INTEGER,
            from_username TEXT    DEFAULT '',
            created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS community_bans (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            community_id INTEGER NOT NULL,
            username     TEXT    NOT NULL,
            reason       TEXT    DEFAULT '',
            banned_by    TEXT    NOT NULL,
            created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(community_id, username),
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS community_join_requests (
            id           INTEGER PRIMARY KEY AUTOINCREMENT,
            community_id INTEGER NOT NULL,
            username     TEXT    NOT NULL,
            message      TEXT    DEFAULT '',
            status       TEXT    DEFAULT 'pending',
            created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(community_id, username),
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE
        );
        """)

        # ── Migrate existing communities table (add new columns if absent) ────
        _add_column_if_missing(conn, 'communities', 'category',   "TEXT DEFAULT 'General'")
        _add_column_if_missing(conn, 'communities', 'is_private', "INTEGER DEFAULT 0")
        _add_column_if_missing(conn, 'communities', 'rules',      "TEXT DEFAULT ''")

        conn.commit()


# ── Community CRUD ────────────────────────────────────────────────────────────

def create_community(name: str, description: str, created_by: str,
                     banner_color: str = '#7060FF',
                     category: str = 'General',
                     is_private: bool = False,
                     rules: str = '') -> int:
    name        = name.strip()[:80]
    description = description.strip()[:300]
    rules       = rules.strip()[:500]
    with _conn() as conn:
        cur = conn.execute(
            """INSERT INTO communities
               (name, description, created_by, banner_color, category, is_private, rules)
               VALUES (?,?,?,?,?,?,?)""",
            (name, description, created_by, banner_color, category, int(is_private), rules)
        )
        cid = cur.lastrowid
        conn.execute(
            "INSERT OR IGNORE INTO community_members (community_id, username, role) VALUES (?,?,?)",
            (cid, created_by, 'admin')
        )
        conn.commit()
    return cid


def list_communities(username: str | None = None,
                     category: str | None = None,
                     search: str | None = None,
                     only_joined: bool = False) -> list[dict]:
    filters, params = [], []
    if category and category != 'All':
        filters.append("c.category = ?"); params.append(category)
    if search:
        filters.append("(c.name LIKE ? OR c.description LIKE ?)")
        params += [f'%{search}%', f'%{search}%']
    if only_joined and username:
        filters.append("cm2.username IS NOT NULL")

    where = ("WHERE " + " AND ".join(filters)) if filters else ""
    uname = username or ''

    sql = f"""
        SELECT
            c.id, c.name, c.description, c.created_by, c.banner_color,
            c.category, c.is_private, c.rules, c.created_at,
            COUNT(DISTINCT cm.username)                                      AS member_count,
            MAX(CASE WHEN cm2.username = ? THEN cm2.role ELSE NULL END)     AS user_role
        FROM communities c
        LEFT JOIN community_members cm  ON cm.community_id  = c.id
        LEFT JOIN community_members cm2 ON cm2.community_id = c.id AND cm2.username = ?
        {where}
        GROUP BY c.id
        ORDER BY member_count DESC, c.created_at DESC
    """
    with _conn() as conn:
        rows = conn.execute(sql, [uname, uname] + params).fetchall()
    return [dict(r) for r in rows]


def get_community(cid: int, username: str | None = None) -> dict | None:
    uname = username or ''
    with _conn() as conn:
        row = conn.execute("""
            SELECT
                c.id, c.name, c.description, c.created_by, c.banner_color,
                c.category, c.is_private, c.rules, c.created_at,
                COUNT(DISTINCT cm.username)                                  AS member_count,
                MAX(CASE WHEN cm2.username = ? THEN cm2.role ELSE NULL END) AS user_role
            FROM communities c
            LEFT JOIN community_members cm  ON cm.community_id  = c.id
            LEFT JOIN community_members cm2 ON cm2.community_id = c.id AND cm2.username = ?
            WHERE c.id = ?
            GROUP BY c.id
        """, (uname, uname, cid)).fetchone()
        if not row:
            return None
        result = dict(row)
        # Check if this user has a pending join request
        if uname:
            pending = conn.execute(
                "SELECT 1 FROM community_join_requests WHERE community_id=? AND username=? AND status='pending'",
                (cid, uname)
            ).fetchone()
            result['has_pending_request'] = bool(pending)
        else:
            result['has_pending_request'] = False
    return result


def delete_community(cid: int, requester: str) -> tuple[bool, str]:
    """Permanently delete a community. Only the admin can do this."""
    with _conn() as conn:
        is_admin = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role='admin'",
            (cid, requester)
        ).fetchone()
        if not is_admin:
            return False, "Only admins can delete this community"
        conn.execute("DELETE FROM communities WHERE id=?", (cid,))
        conn.commit()
    return True, "Community deleted"


def update_community(cid: int, requester: str,
                     name: str | None = None,
                     description: str | None = None,
                     category: str | None = None,
                     is_private: bool | None = None,
                     rules: str | None = None) -> tuple[bool, str]:
    with _conn() as conn:
        is_admin = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role='admin'",
            (cid, requester)
        ).fetchone()
        if not is_admin:
            return False, "Only admins can edit community settings"

        sets, params = [], []
        if name        is not None: sets.append("name=?");        params.append(name.strip()[:80])
        if description is not None: sets.append("description=?"); params.append(description.strip()[:300])
        if category    is not None: sets.append("category=?");    params.append(category)
        if is_private  is not None: sets.append("is_private=?");  params.append(int(is_private))
        if rules       is not None: sets.append("rules=?");       params.append(rules.strip()[:500])

        if not sets:
            return True, "Nothing to update"
        params.append(cid)
        conn.execute(f"UPDATE communities SET {', '.join(sets)} WHERE id=?", params)
        conn.commit()
    return True, "Community updated"


# ── Membership ────────────────────────────────────────────────────────────────

def join_community(cid: int, username: str) -> tuple[bool, str]:
    with _conn() as conn:
        comm = conn.execute(
            "SELECT is_private FROM communities WHERE id=?", (cid,)
        ).fetchone()
        if not comm:
            return False, "Community not found"

        # Check ban
        if conn.execute(
            "SELECT 1 FROM community_bans WHERE community_id=? AND username=?",
            (cid, username)
        ).fetchone():
            return False, "You are banned from this community"

        if comm['is_private']:
            # Create join request
            conn.execute(
                "INSERT OR IGNORE INTO community_join_requests (community_id, username) VALUES (?,?)",
                (cid, username)
            )
            conn.commit()
            return True, "join_request_sent"

        conn.execute(
            "INSERT OR IGNORE INTO community_members (community_id, username, role) VALUES (?,?,?)",
            (cid, username, 'member')
        )
        conn.commit()
    return True, "joined"


def leave_community(cid: int, username: str) -> tuple[bool, str]:
    with _conn() as conn:
        member = conn.execute(
            "SELECT role FROM community_members WHERE community_id=? AND username=?",
            (cid, username)
        ).fetchone()
        if not member:
            return False, "Not a member"
        if member['role'] == 'admin':
            admins = conn.execute(
                "SELECT COUNT(*) as n FROM community_members WHERE community_id=? AND role='admin'",
                (cid,)
            ).fetchone()['n']
            if admins <= 1:
                return False, "You are the only admin. Transfer admin role before leaving."
        conn.execute(
            "DELETE FROM community_members WHERE community_id=? AND username=?",
            (cid, username)
        )
        conn.commit()
    return True, "Left community"


def get_members(cid: int) -> list[dict]:
    with _conn() as conn:
        rows = conn.execute("""
            SELECT username, role, joined_at
            FROM community_members
            WHERE community_id=?
            ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'moderator' THEN 1 ELSE 2 END, joined_at ASC
        """, (cid,)).fetchall()
    return [dict(r) for r in rows]


def promote_member(cid: int, target: str, new_role: str, requester: str) -> tuple[bool, str]:
    """Promote/demote a member. Only admin can promote to moderator or admin."""
    if new_role not in ('admin', 'moderator', 'member'):
        return False, "Invalid role"
    with _conn() as conn:
        req_role = conn.execute(
            "SELECT role FROM community_members WHERE community_id=? AND username=?",
            (cid, requester)
        ).fetchone()
        if not req_role or req_role['role'] != 'admin':
            return False, "Only admins can change roles"
        exists = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=?",
            (cid, target)
        ).fetchone()
        if not exists:
            return False, "User is not a member"
        conn.execute(
            "UPDATE community_members SET role=? WHERE community_id=? AND username=?",
            (new_role, cid, target)
        )
        conn.commit()
    return True, f"Role updated to {new_role}"


def ban_user(cid: int, target: str, reason: str, banned_by: str) -> tuple[bool, str]:
    with _conn() as conn:
        is_mod = conn.execute(
            "SELECT role FROM community_members WHERE community_id=? AND username=?",
            (cid, banned_by)
        ).fetchone()
        if not is_mod or is_mod['role'] not in ('admin', 'moderator'):
            return False, "Only admins and moderators can ban users"
        conn.execute(
            "INSERT OR REPLACE INTO community_bans (community_id, username, reason, banned_by) VALUES (?,?,?,?)",
            (cid, target, reason, banned_by)
        )
        conn.execute(
            "DELETE FROM community_members WHERE community_id=? AND username=?",
            (cid, target)
        )
        conn.commit()
        _notify(conn, target, 'ban',
                f"You were removed from a community. Reason: {reason or 'Violation of community rules'}",
                community_id=cid, from_username=banned_by)
        conn.commit()
    return True, "User banned"


def unban_user(cid: int, target: str, requester: str) -> tuple[bool, str]:
    with _conn() as conn:
        is_admin = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role='admin'",
            (cid, requester)
        ).fetchone()
        if not is_admin:
            return False, "Only admins can unban"
        conn.execute(
            "DELETE FROM community_bans WHERE community_id=? AND username=?",
            (cid, target)
        )
        conn.commit()
    return True, "User unbanned"


# ── Join requests ─────────────────────────────────────────────────────────────

def get_join_requests(cid: int, requester: str) -> list[dict]:
    with _conn() as conn:
        is_mod = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role IN ('admin','moderator')",
            (cid, requester)
        ).fetchone()
        if not is_mod:
            return []
        rows = conn.execute(
            "SELECT * FROM community_join_requests WHERE community_id=? AND status='pending' ORDER BY created_at ASC",
            (cid,)
        ).fetchall()
    return [dict(r) for r in rows]


def handle_join_request(cid: int, target: str, action: str, requester: str) -> tuple[bool, str]:
    with _conn() as conn:
        is_mod = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role IN ('admin','moderator')",
            (cid, requester)
        ).fetchone()
        if not is_mod:
            return False, "Not authorised"
        if action == 'approve':
            conn.execute(
                "UPDATE community_join_requests SET status='approved' WHERE community_id=? AND username=?",
                (cid, target)
            )
            conn.execute(
                "INSERT OR IGNORE INTO community_members (community_id, username, role) VALUES (?,?,?)",
                (cid, target, 'member')
            )
            _notify(conn, target, 'join_approved',
                    "Your join request was approved! Welcome to the community.",
                    community_id=cid, from_username=requester)
        else:
            conn.execute(
                "UPDATE community_join_requests SET status='rejected' WHERE community_id=? AND username=?",
                (cid, target)
            )
            _notify(conn, target, 'join_rejected',
                    "Your join request was not approved this time.",
                    community_id=cid, from_username=requester)
        conn.commit()
    return True, f"Request {action}d"


# ── Posts ─────────────────────────────────────────────────────────────────────

def create_post(cid: int, username: str, content: str) -> tuple[int | None, str | None]:
    content = content.strip()
    if not content:
        return None, "Post content cannot be empty"
    if len(content) > 2000:
        return None, "Post too long (max 2000 chars)"
    with _conn() as conn:
        if conn.execute(
            "SELECT 1 FROM community_bans WHERE community_id=? AND username=?",
            (cid, username)
        ).fetchone():
            return None, "You are banned from this community"
        if not conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=?",
            (cid, username)
        ).fetchone():
            return None, "You must join before posting"
        cur = conn.execute(
            "INSERT INTO community_posts (community_id, username, content) VALUES (?,?,?)",
            (cid, username, content)
        )
        conn.commit()
        return cur.lastrowid, None


def get_posts(cid: int, username: str = '') -> list[dict]:
    with _conn() as conn:
        rows = conn.execute("""
            SELECT
                p.id, p.community_id, p.username, p.content,
                p.is_deleted, p.deleted_reason, p.created_at,
                COUNT(DISTINCT r.id)  AS report_count,
                COUNT(DISTINCT l.id)  AS like_count,
                COUNT(DISTINCT cc.id) AS comment_count,
                MAX(CASE WHEN l.username = ? THEN 1 ELSE 0 END) AS user_liked
            FROM community_posts p
            LEFT JOIN post_reports  r  ON r.post_id   = p.id
            LEFT JOIN post_likes    l  ON l.post_id   = p.id
            LEFT JOIN post_comments cc ON cc.post_id  = p.id AND cc.is_deleted = 0
            WHERE p.community_id=? AND p.is_deleted=0
            GROUP BY p.id
            ORDER BY p.created_at DESC
        """, (username, cid)).fetchall()
    return [dict(r) for r in rows]


def delete_post(post_id: int, requester: str, reason: str = 'admin_deleted') -> tuple[bool, str]:
    with _conn() as conn:
        post = conn.execute(
            "SELECT * FROM community_posts WHERE id=?", (post_id,)
        ).fetchone()
        if not post or post['is_deleted']:
            return False, "Post not found"
        post = dict(post)
        is_mod = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role IN ('admin','moderator')",
            (post['community_id'], requester)
        ).fetchone()
        if not is_mod and post['username'] != requester:
            return False, "Not authorised"
        conn.execute(
            "UPDATE community_posts SET is_deleted=1, deleted_reason=? WHERE id=?",
            (reason, post_id)
        )
        conn.commit()
    return True, "Post deleted"


# ── Likes ─────────────────────────────────────────────────────────────────────

def toggle_post_like(post_id: int, username: str) -> tuple[bool, int]:
    """Returns (now_liked, new_like_count)."""
    with _conn() as conn:
        existing = conn.execute(
            "SELECT id FROM post_likes WHERE post_id=? AND username=?",
            (post_id, username)
        ).fetchone()
        if existing:
            conn.execute("DELETE FROM post_likes WHERE post_id=? AND username=?", (post_id, username))
            liked = False
        else:
            conn.execute("INSERT INTO post_likes (post_id, username) VALUES (?,?)", (post_id, username))
            liked = True
            # Notify post author
            post = conn.execute("SELECT username, community_id FROM community_posts WHERE id=?", (post_id,)).fetchone()
            if post and post['username'] != username:
                _notify(conn, post['username'], 'like',
                        f"{username} liked your post",
                        ref_id=post_id, ref_type='post',
                        community_id=post['community_id'], from_username=username)
        count = conn.execute(
            "SELECT COUNT(*) as n FROM post_likes WHERE post_id=?", (post_id,)
        ).fetchone()['n']
        conn.commit()
    return liked, count


def toggle_comment_like(comment_id: int, username: str) -> tuple[bool, int]:
    with _conn() as conn:
        existing = conn.execute(
            "SELECT id FROM comment_likes WHERE comment_id=? AND username=?",
            (comment_id, username)
        ).fetchone()
        if existing:
            conn.execute("DELETE FROM comment_likes WHERE comment_id=? AND username=?", (comment_id, username))
            liked = False
        else:
            conn.execute("INSERT INTO comment_likes (comment_id, username) VALUES (?,?)", (comment_id, username))
            liked = True
        count = conn.execute(
            "SELECT COUNT(*) as n FROM comment_likes WHERE comment_id=?", (comment_id,)
        ).fetchone()['n']
        conn.commit()
    return liked, count


# ── Comments ──────────────────────────────────────────────────────────────────

def add_comment(post_id: int, username: str, content: str,
                parent_id: int | None = None) -> tuple[int | None, str | None]:
    content = content.strip()
    if not content or len(content) > 1000:
        return None, "Comment must be 1-1000 characters"
    with _conn() as conn:
        post = conn.execute(
            "SELECT * FROM community_posts WHERE id=? AND is_deleted=0", (post_id,)
        ).fetchone()
        if not post:
            return None, "Post not found"
        post = dict(post)
        if not conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=?",
            (post['community_id'], username)
        ).fetchone():
            return None, "You must be a member to comment"

        cur = conn.execute(
            "INSERT INTO post_comments (post_id, username, content, parent_id) VALUES (?,?,?,?)",
            (post_id, username, content, parent_id)
        )
        comment_id = cur.lastrowid

        # Notify post author
        if post['username'] != username:
            _notify(conn, post['username'], 'comment',
                    f"{username} commented on your post",
                    ref_id=post_id, ref_type='post',
                    community_id=post['community_id'], from_username=username)

        # Notify parent comment author (reply)
        if parent_id:
            parent = conn.execute(
                "SELECT username FROM post_comments WHERE id=?", (parent_id,)
            ).fetchone()
            if parent and parent['username'] != username:
                _notify(conn, parent['username'], 'reply',
                        f"{username} replied to your comment",
                        ref_id=post_id, ref_type='post',
                        community_id=post['community_id'], from_username=username)
        conn.commit()
    return comment_id, None


def get_comments(post_id: int, username: str = '') -> list[dict]:
    """Returns flat list ordered so parents come before children."""
    with _conn() as conn:
        rows = conn.execute("""
            SELECT
                c.id, c.post_id, c.username, c.content,
                c.parent_id, c.is_deleted, c.created_at,
                COUNT(DISTINCT cl.id) AS like_count,
                MAX(CASE WHEN cl.username = ? THEN 1 ELSE 0 END) AS user_liked
            FROM post_comments c
            LEFT JOIN comment_likes cl ON cl.comment_id = c.id
            WHERE c.post_id=?
            GROUP BY c.id
            ORDER BY c.created_at ASC
        """, (username, post_id)).fetchall()
    return [dict(r) for r in rows]


def delete_comment(comment_id: int, requester: str) -> tuple[bool, str]:
    with _conn() as conn:
        cm = conn.execute(
            "SELECT c.*, p.community_id FROM post_comments c "
            "JOIN community_posts p ON p.id = c.post_id WHERE c.id=?",
            (comment_id,)
        ).fetchone()
        if not cm or cm['is_deleted']:
            return False, "Comment not found"
        is_mod = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role IN ('admin','moderator')",
            (cm['community_id'], requester)
        ).fetchone()
        if not is_mod and cm['username'] != requester:
            return False, "Not authorised"
        conn.execute(
            "UPDATE post_comments SET is_deleted=1, content='[deleted]' WHERE id=?",
            (comment_id,)
        )
        conn.commit()
    return True, "Comment deleted"


# ── Reports + AI moderation ───────────────────────────────────────────────────

def report_post(post_id: int, reported_by: str, reason: str = '') -> tuple[dict | None, str | None]:
    with _conn() as conn:
        post = conn.execute(
            "SELECT * FROM community_posts WHERE id=? AND is_deleted=0", (post_id,)
        ).fetchone()
        if not post:
            return None, "Post not found or already deleted"
        post = dict(post)
        is_mod = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id=? AND username=? AND role IN ('admin','moderator')",
            (post['community_id'], reported_by)
        ).fetchone()
        if not is_mod:
            return None, "Only admins and moderators can report posts"
        existing = conn.execute(
            "SELECT 1 FROM post_reports WHERE post_id=? AND reported_by=?",
            (post_id, reported_by)
        ).fetchone()
        if existing:
            return post, "already_reported"
        conn.execute(
            "INSERT INTO post_reports (post_id, reported_by, reason) VALUES (?,?,?)",
            (post_id, reported_by, reason)
        )
        conn.commit()
    return post, None


def ai_moderate_post(post_id: int, post_content: str, groq_api_key: str) -> tuple[bool, str]:
    try:
        from groq import Groq
        client = Groq(api_key=groq_api_key)
        resp = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": (
                    "You are a spiritual content moderator for SoulFriend, an Indian spiritual community app. "
                    "Determine whether the post is related to spirituality (prayers, mantras, meditation, yoga, "
                    "Hindu/Buddhist/Jain/Sikh philosophy, Vedas, Upanishads, Bhagavad Gita, karma, dharma, "
                    "moksha, life wisdom, etc.). Non-spiritual: politics, hate, spam, adult, unrelated topics. "
                    "Reply ONLY with YES or NO."
                )},
                {"role": "user", "content": f"Is this post spiritual?\n\n{post_content[:1000]}"},
            ],
            max_tokens=5, temperature=0.1,
        )
        verdict = resp.choices[0].message.content.strip().upper()
    except Exception as e:
        print(f"[CommunityAI] Error: {e}")
        verdict = "ERROR"

    is_spiritual = verdict.startswith("YES")
    with _conn() as conn:
        conn.execute(
            "UPDATE post_reports SET ai_verdict=?, auto_deleted=? WHERE post_id=? AND (ai_verdict='' OR ai_verdict IS NULL)",
            (verdict, 0 if is_spiritual else 1, post_id)
        )
        if not is_spiritual:
            conn.execute(
                "UPDATE community_posts SET is_deleted=1, deleted_reason='ai_moderated' WHERE id=?",
                (post_id,)
            )
        conn.commit()
    return is_spiritual, verdict


# ── Notifications ─────────────────────────────────────────────────────────────

def _notify(conn, username: str, ntype: str, message: str,
            ref_id: int | None = None, ref_type: str = '',
            community_id: int | None = None, from_username: str = ''):
    conn.execute(
        """INSERT INTO notifications
           (username, type, message, ref_id, ref_type, community_id, from_username)
           VALUES (?,?,?,?,?,?,?)""",
        (username, ntype, message, ref_id, ref_type, community_id, from_username)
    )


def get_notifications(username: str, limit: int = 30) -> list[dict]:
    with _conn() as conn:
        rows = conn.execute(
            "SELECT * FROM notifications WHERE username=? ORDER BY created_at DESC LIMIT ?",
            (username, limit)
        ).fetchall()
    return [dict(r) for r in rows]


def mark_notification_read(notif_id: int, username: str) -> bool:
    with _conn() as conn:
        conn.execute(
            "UPDATE notifications SET is_read=1 WHERE id=? AND username=?",
            (notif_id, username)
        )
        conn.commit()
    return True


def mark_all_read(username: str) -> int:
    with _conn() as conn:
        cur = conn.execute(
            "UPDATE notifications SET is_read=1 WHERE username=? AND is_read=0",
            (username,)
        )
        conn.commit()
    return cur.rowcount


def unread_count(username: str) -> int:
    with _conn() as conn:
        return conn.execute(
            "SELECT COUNT(*) as n FROM notifications WHERE username=? AND is_read=0",
            (username,)
        ).fetchone()['n']


# ── AI Recommendations ────────────────────────────────────────────────────────

def get_recommendations(username: str, limit: int = 6) -> list[dict]:
    """Return communities the user hasn't joined, ordered by member count."""
    with _conn() as conn:
        rows = conn.execute("""
            SELECT c.id, c.name, c.description, c.banner_color, c.category,
                   c.is_private, c.created_at,
                   COUNT(DISTINCT cm.username) AS member_count,
                   NULL AS user_role
            FROM communities c
            LEFT JOIN community_members cm  ON cm.community_id = c.id
            LEFT JOIN community_members cm2 ON cm2.community_id = c.id AND cm2.username = ?
            WHERE cm2.username IS NULL
            GROUP BY c.id
            ORDER BY member_count DESC, c.created_at DESC
            LIMIT ?
        """, (username, limit)).fetchall()
    return [dict(r) for r in rows]
