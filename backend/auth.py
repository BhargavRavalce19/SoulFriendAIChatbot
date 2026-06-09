"""
auth.py — User authentication using SQLite + PBKDF2-SHA256
"""

import os
import sqlite3
import hashlib
import hmac
import secrets
from pathlib import Path

# ── Use project root for data storage (not cwd) ──────────────────────────────
_BACKEND_DIR = Path(__file__).parent
_PROJECT_ROOT = _BACKEND_DIR.parent

# Store DB in backend directory so it's consistent regardless of cwd
DB_FILE = str(_BACKEND_DIR / "soulfriend.db")


def init_db():
    conn = sqlite3.connect(DB_FILE)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id            INTEGER PRIMARY KEY AUTOINCREMENT,
            username      TEXT    UNIQUE NOT NULL COLLATE NOCASE,
            password_hash TEXT    NOT NULL,
            salt          TEXT    NOT NULL,
            created_at    DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    """)
    conn.commit()
    conn.close()


def _hash_password(password: str, salt: str) -> str:
    key = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt.encode("utf-8"),
        iterations=260_000
    )
    return key.hex()


def _verify_password(password: str, salt: str, stored_hash: str) -> bool:
    return hmac.compare_digest(_hash_password(password, salt), stored_hash)


def register_user(username: str, password: str) -> tuple[bool, str]:
    username = username.strip()
    if len(username) < 3:
        return False, "Username must be at least 3 characters."
    if len(password) < 6:
        return False, "Password must be at least 6 characters."
    if not username.isalnum():
        return False, "Username can only contain letters and numbers."

    salt          = secrets.token_hex(32)
    password_hash = _hash_password(password, salt)

    try:
        conn = sqlite3.connect(DB_FILE)
        conn.execute(
            "INSERT INTO users (username, password_hash, salt) VALUES (?, ?, ?)",
            (username.lower(), password_hash, salt)
        )
        conn.commit()
        conn.close()
        os.makedirs(get_user_upload_dir(username), exist_ok=True)
        os.makedirs(get_user_db_dir(username), exist_ok=True)
        return True, f"Account created successfully! Welcome, {username}."
    except sqlite3.IntegrityError:
        return False, "Username already exists. Please choose another."
    except Exception as e:
        return False, f"Registration failed: {str(e)}"


def login_user(username: str, password: str) -> tuple[bool, str]:
    username = username.strip().lower()
    try:
        conn = sqlite3.connect(DB_FILE)
        row  = conn.execute(
            "SELECT password_hash, salt FROM users WHERE username = ?",
            (username,)
        ).fetchone()
        conn.close()
        if not row:
            return False, "Username not found."
        if not _verify_password(password, row[1], row[0]):
            return False, "Incorrect password."
        os.makedirs(get_user_upload_dir(username), exist_ok=True)
        os.makedirs(get_user_db_dir(username), exist_ok=True)
        return True, f"Welcome back, {username}!"
    except Exception as e:
        return False, f"Login failed: {str(e)}"


def get_user_upload_dir(username: str) -> str:
    return str(_BACKEND_DIR / "uploads" / username.strip().lower())


def get_user_db_dir(username: str) -> str:
    return str(_BACKEND_DIR / "chroma_db" / username.strip().lower())


def get_user_log_path(username: str) -> str:
    return str(_BACKEND_DIR / "user_data" / f"{username.strip().lower()}_processed.json")


os.makedirs(str(_BACKEND_DIR / "user_data"), exist_ok=True)
init_db()
