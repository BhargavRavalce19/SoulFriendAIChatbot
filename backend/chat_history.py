"""
chat_history.py — Persistent chat sessions & messages in SQLite.
"""

import sqlite3
from auth import DB_FILE


def init_chat_tables():
    conn = sqlite3.connect(DB_FILE)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS chat_sessions (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            username   TEXT    NOT NULL,
            title      TEXT    NOT NULL DEFAULT 'New Chat',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS chat_messages (
            id         INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER NOT NULL,
            role       TEXT    NOT NULL,
            content    TEXT    NOT NULL,
            language   TEXT    DEFAULT '',
            refused    INTEGER DEFAULT 0,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (session_id) REFERENCES chat_sessions(id)
        )
    """)
    conn.commit()
    conn.close()


# ── Sessions ──────────────────────────────────────────────────────

def create_session(username: str, title: str = "New Chat") -> int:
    conn = sqlite3.connect(DB_FILE)
    cur  = conn.execute(
        "INSERT INTO chat_sessions (username, title) VALUES (?, ?)",
        (username.lower(), title)
    )
    sid = cur.lastrowid
    conn.commit()
    conn.close()
    return sid


def get_user_sessions(username: str) -> list[dict]:
    conn = sqlite3.connect(DB_FILE)
    rows = conn.execute(
        "SELECT id, title, created_at, updated_at FROM chat_sessions "
        "WHERE username = ? ORDER BY updated_at DESC",
        (username.lower(),)
    ).fetchall()
    conn.close()
    return [{"id": r[0], "title": r[1], "created_at": r[2], "updated_at": r[3]} for r in rows]


def update_session_title(session_id: int, title: str):
    conn = sqlite3.connect(DB_FILE)
    conn.execute(
        "UPDATE chat_sessions SET title = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (title[:60], session_id)
    )
    conn.commit()
    conn.close()


def touch_session(session_id: int):
    conn = sqlite3.connect(DB_FILE)
    conn.execute(
        "UPDATE chat_sessions SET updated_at = CURRENT_TIMESTAMP WHERE id = ?",
        (session_id,)
    )
    conn.commit()
    conn.close()


def delete_session(session_id: int):
    conn = sqlite3.connect(DB_FILE)
    conn.execute("DELETE FROM chat_messages WHERE session_id = ?", (session_id,))
    conn.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
    conn.commit()
    conn.close()


# ── Messages ──────────────────────────────────────────────────────

def save_message(session_id: int, role: str, content: str,
                 language: str = "", refused: bool = False):
    conn = sqlite3.connect(DB_FILE)
    conn.execute(
        "INSERT INTO chat_messages (session_id, role, content, language, refused) VALUES (?, ?, ?, ?, ?)",
        (session_id, role, content, language, 1 if refused else 0)
    )
    conn.commit()
    conn.close()
    touch_session(session_id)


def get_session_messages(session_id: int) -> list[dict]:
    conn = sqlite3.connect(DB_FILE)
    rows = conn.execute(
        "SELECT role, content, language, refused, created_at FROM chat_messages "
        "WHERE session_id = ? ORDER BY id ASC",
        (session_id,)
    ).fetchall()
    conn.close()
    return [
        {"role": r[0], "content": r[1], "language": r[2],
         "refused": bool(r[3]), "created_at": r[4]}
        for r in rows
    ]


def get_session_message_count(session_id: int) -> int:
    conn = sqlite3.connect(DB_FILE)
    n = conn.execute(
        "SELECT COUNT(*) FROM chat_messages WHERE session_id = ?", (session_id,)
    ).fetchone()[0]
    conn.close()
    return n


def auto_title_from_question(question: str) -> str:
    title = question.strip().replace("\n", " ")
    return title[:42] + "..." if len(title) > 45 else title


init_chat_tables()
