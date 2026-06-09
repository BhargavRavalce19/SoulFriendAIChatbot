"""
main.py — SoulFriend v2 FastAPI backend.
WebSocket streaming: audio -> STT -> RAG/LLM tokens -> TTS -> Avatar
"""

import os
import sys
import json
import asyncio
import base64
import urllib.error
import urllib.request
import tempfile
import traceback
from pathlib import Path
from typing import Optional
from concurrent.futures import ThreadPoolExecutor

# ── Make sure Python finds our backend modules ────────────────────────────────
sys.path.insert(0, str(Path(__file__).parent))

from dotenv import load_dotenv

# ── Load .env BEFORE importing anything that needs API keys ───────────────────
env_path = Path(__file__).parent.parent / ".env"
if env_path.exists():
    load_dotenv(dotenv_path=str(env_path))
else:
    # Also try backend/.env and current directory
    load_dotenv()

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel
import uvicorn

# ── Startup diagnostics ──────────────────────────────────────────────────────
print()
print("=" * 55)
print("  SoulFriend v2 — Startup Diagnostics")
print("=" * 55)

groq_key = os.getenv("GROQ_API_KEY", "")
if not groq_key or groq_key in ("paste_your_key_here", "your_groq_api_key_here", ""):
    print("[WARN] GROQ_API_KEY is missing or still a placeholder!")
    print("       → Create a .env file in the project root with:")
    print("         GROQ_API_KEY=gsk_xxxxxxxxxxxxx")
    print("       → Get a free key at: https://console.groq.com")
    print()
else:
    print(f"[OK] GROQ_API_KEY found ({groq_key[:8]}...)")

# ── Import SoulFriend backend modules ─────────────────────────────────────────
MODULES_OK = False
IMPORT_ERROR = ""
try:
    from auth import login_user, register_user, get_user_upload_dir, get_user_log_path, get_user_db_dir
    from chat_history import (
        create_session, get_user_sessions, get_session_messages, save_message,
        delete_session, update_session_title, auto_title_from_question, get_session_message_count
    )
    from rag_engine import ask_question_stream, process_pdf, list_indexed_files, delete_document, get_embedding, is_followup_question
    from voice_engine import transcribe_audio, text_to_speech
    MODULES_OK = True
    print("[OK] All SoulFriend modules loaded.")
except ImportError as e:
    IMPORT_ERROR = str(e)
    print(f"[ERROR] Could not load modules: {e}")
    print("[FIX]  Run: pip install -r requirements.txt")
    print()

try:
    from avatar_engine import generate_talking_avatar, is_avatar_ready, warmup_avatar
    AVATAR_OK = True
except ImportError:
    AVATAR_OK = False
    def is_avatar_ready(): return False
    def generate_talking_avatar(x): return None
    def warmup_avatar(): pass

# ── Profile module ───────────────────────────────────────────────────────────
try:
    from user_profile import (
        init_profile_tables, get_profile, get_full_profile,
        update_bio, save_photo, change_username,
        get_photo_path, suggest_bio,
    )
    init_profile_tables()
    PROFILE_OK = True
    print("[OK] Profile module loaded.")
except Exception as _pe:
    PROFILE_OK = False
    print(f"[WARN] Profile module failed: {_pe}")

# ── Community module ──────────────────────────────────────────────────────────
try:
    from community import (
        init_community_tables, create_community, list_communities,
        get_community, update_community, delete_community, join_community, leave_community,
        get_members, promote_member, ban_user, unban_user,
        get_join_requests, handle_join_request,
        create_post, get_posts, delete_post, report_post, ai_moderate_post,
        toggle_post_like, toggle_comment_like,
        add_comment, get_comments, delete_comment,
        get_notifications, mark_notification_read, mark_all_read, unread_count,
        get_recommendations, CATEGORIES,
    )
    init_community_tables()
    COMMUNITY_OK = True
    print("[OK] Community module loaded.")
except Exception as _ce:
    COMMUNITY_OK = False
    print(f"[WARN] Community module failed: {_ce}")

print("=" * 55)
print()

# ─────────────────────────────────────────────────────────────────────────────
# APP SETUP
# ─────────────────────────────────────────────────────────────────────────────

app = FastAPI(title="SoulFriend v2", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Serve React build (production)
FRONTEND_DIST = Path(__file__).parent.parent / "frontend" / "dist"
if FRONTEND_DIST.exists():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")
    print(f"[OK] Serving frontend from {FRONTEND_DIST}")
else:
    print(f"[INFO] No frontend/dist found — run 'npm run build' in frontend/ for production mode")
    print(f"[INFO] For development, run 'npm run dev' in frontend/ separately")

executor = ThreadPoolExecutor(max_workers=4)

try:
    warmup_avatar()
except Exception:
    pass

# Pre-load embedding model at startup (downloads ~100MB on first run)
if MODULES_OK:
    try:
        print("[Startup] Pre-loading embedding model (first run may download ~100MB)...")
        get_embedding()
        print("[Startup] Embedding model ready.")
    except Exception as e:
        print(f"[Startup] Embedding warmup failed: {e}")
        print("[Startup] Model will download on first query instead.")

LANG_BADGE = {
    "hindi": "India Hindi",
    "gujarati": "Gujarati",
    "english": "English",
    "mixed": "Mixed",
}

# ─────────────────────────────────────────────────────────────────────────────
# MODELS
# ─────────────────────────────────────────────────────────────────────────────

class LoginReq(BaseModel):
    username: str
    password: str

class RegisterReq(BaseModel):
    username: str
    password: str

class NewSessionReq(BaseModel):
    username: str

class UpdateProfileReq(BaseModel):
    username: str
    bio: str = ""
    new_username: str = ""

class CreateCommunityReq(BaseModel):
    name: str
    description: str = ""
    created_by: str
    banner_color: str = "#7060FF"
    category: str = "General"
    is_private: bool = False
    rules: str = ""

class JoinLeaveReq(BaseModel):
    username: str

class CreatePostReq(BaseModel):
    username: str
    content: str

class DeletePostReq(BaseModel):
    username: str

class ReportPostReq(BaseModel):
    reported_by: str
    reason: str = ""

class CreateCommentReq(BaseModel):
    username: str
    content: str
    parent_id: Optional[int] = None

class LikeReq(BaseModel):
    username: str

class PromoteReq(BaseModel):
    requester: str
    new_role: str

class BanReq(BaseModel):
    requester: str
    target: str
    reason: str = ""

class UnbanReq(BaseModel):
    requester: str
    target: str

class JoinRequestActionReq(BaseModel):
    requester: str

class UpdateCommunityReq(BaseModel):
    requester: str
    name: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    is_private: Optional[bool] = None
    rules: Optional[str] = None

class GroqTTSReq(BaseModel):
    text: str
    voice: str = "dan"

class TTSReq(BaseModel):
    text: str
    lang: str = "en-US"   # browser lang code e.g. hi-IN, en-US, gu-IN

# ─────────────────────────────────────────────────────────────────────────────
# HEALTH CHECK
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/status")
async def api_status():
    groq_ok = bool(os.getenv("GROQ_API_KEY", "")) and os.getenv("GROQ_API_KEY") not in ("paste_your_key_here", "your_groq_api_key_here")
    return {
        "ok": True,
        "modules": MODULES_OK,
        "groq_key_set": groq_ok,
        "avatar": AVATAR_OK,
        "avatar_ready": is_avatar_ready() if AVATAR_OK else False,
        "import_error": IMPORT_ERROR if not MODULES_OK else "",
    }

# ─────────────────────────────────────────────────────────────────────────────
# AUTH
# ─────────────────────────────────────────────────────────────────────────────

def _groq_tts(text: str, voice: str = "dan") -> bytes:
    api_key = os.getenv("GROQ_API_KEY", "")
    if not api_key or api_key in ("paste_your_key_here", "your_groq_api_key_here", ""):
        raise ValueError("GROQ_API_KEY not set.")

    try:
        from groq import Groq
    except ImportError:
        raise RuntimeError("groq package not installed. Run: pip install groq")

    client = Groq(api_key=api_key)
    response = client.audio.speech.create(
        model="canopylabs/orpheus-v1-english",
        input=text.strip()[:900],
        voice=voice or "dan",
        response_format="wav",
    )
    # response is an HttpxBinaryResponseContent — read all bytes
    return response.read()

@app.post("/api/groq-tts")
async def api_groq_tts(req: GroqTTSReq):
    text = (req.text or "").strip()
    if not text:
        return JSONResponse({"error": "Missing text."}, status_code=400)

    try:
        loop = asyncio.get_running_loop()
        audio = await loop.run_in_executor(executor, _groq_tts, text, req.voice)
        return {
            "format": "wav",
            "sample_rate": 24000,
            "audio": base64.b64encode(audio).decode("ascii"),
        }
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)

# ── Browser lang code → gTTS language name ───────────────────────────────────
_BROWSER_LANG_TO_GTTS = {
    "hi-IN": "hindi",
    "en-US": "english",
    "en-GB": "english",
    "en-IN": "english",
    "gu-IN": "gujarati",
    "pa-IN": "punjabi",
    "bn-IN": "bengali",
    "ta-IN": "tamil",
    "te-IN": "telugu",
    "kn-IN": "kannada",
    "ml-IN": "malayalam",
}

@app.post("/api/tts")
async def api_tts(req: TTSReq):
    """Free TTS using gTTS — no API key required."""
    text = (req.text or "").strip()
    if not text:
        return JSONResponse({"error": "Missing text."}, status_code=400)
    if not MODULES_OK:
        return JSONResponse({"error": "Backend modules not loaded."}, status_code=503)

    language = _BROWSER_LANG_TO_GTTS.get(req.lang, "english")
    try:
        loop = asyncio.get_running_loop()
        mp3_bytes = await loop.run_in_executor(executor, text_to_speech, text, language)
        if not mp3_bytes:
            return JSONResponse({"error": "gTTS returned empty audio."}, status_code=500)
        return {
            "format": "mp3",
            "audio": base64.b64encode(mp3_bytes).decode("ascii"),
        }
    except Exception as e:
        return JSONResponse({"error": str(e)}, status_code=500)

@app.post("/api/auth/login")
async def api_login(req: LoginReq):
    if not MODULES_OK:
        return {"success": False, "message": f"Backend modules not loaded: {IMPORT_ERROR}. Run: pip install -r requirements.txt"}
    ok, msg = login_user(req.username, req.password)
    return {"success": ok, "message": msg, "username": req.username.strip().lower() if ok else ""}

@app.post("/api/auth/register")
async def api_register(req: RegisterReq):
    if not MODULES_OK:
        return {"success": False, "message": f"Backend modules not loaded: {IMPORT_ERROR}. Run: pip install -r requirements.txt"}
    ok, msg = register_user(req.username, req.password)
    return {"success": ok, "message": msg}

# ─────────────────────────────────────────────────────────────────────────────
# SESSIONS
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/sessions/{username}")
async def api_get_sessions(username: str):
    if not MODULES_OK:
        return {"sessions": []}
    return {"sessions": get_user_sessions(username)}

@app.get("/api/messages/{session_id}")
async def api_get_messages(session_id: int):
    if not MODULES_OK:
        return {"messages": []}
    return {"messages": get_session_messages(session_id)}

@app.delete("/api/sessions/{session_id}")
async def api_delete_session(session_id: int):
    if not MODULES_OK:
        return {"success": False}
    delete_session(session_id)
    return {"success": True}

@app.post("/api/sessions")
async def api_create_session(req: NewSessionReq):
    if not MODULES_OK:
        return {"session_id": None}
    sid = create_session(req.username, "New Chat")
    return {"session_id": sid}

# ─────────────────────────────────────────────────────────────────────────────
# DOCUMENTS
# ─────────────────────────────────────────────────────────────────────────────

@app.post("/api/upload")
async def api_upload(file: UploadFile = File(...), username: str = Form(...)):
    if not MODULES_OK:
        return {"success": False, "message": "Backend not ready"}
    upload_dir = get_user_upload_dir(username)
    os.makedirs(upload_dir, exist_ok=True)
    fpath = os.path.join(upload_dir, file.filename)
    content = await file.read()
    with open(fpath, "wb") as f:
        f.write(content)
    loop = asyncio.get_running_loop()
    msg = await loop.run_in_executor(executor, process_pdf, fpath, username)
    return {"success": True, "message": msg}

@app.get("/api/documents/{username}")
async def api_get_docs(username: str):
    if not MODULES_OK:
        return {"documents": []}
    return {"documents": list_indexed_files(username)}

@app.delete("/api/documents/{username}/{file_hash}")
async def api_delete_doc(username: str, file_hash: str):
    if not MODULES_OK:
        return {"success": False, "message": "Backend not ready"}
    ok = delete_document(username, file_hash)
    if ok:
        return {"success": True, "message": "Document removed."}
    return {"success": False, "message": "Document not found."}

# ─────────────────────────────────────────────────────────────────────────────
# WEBSOCKET — FULL STREAMING PIPELINE
# ─────────────────────────────────────────────────────────────────────────────

async def _send(ws: WebSocket, data: dict):
    try:
        await ws.send_json(data)
    except Exception:
        pass

@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await ws.accept()
    print("[WS] Client connected")

    try:
        while True:
            raw = await ws.receive_text()
            try:
                msg = json.loads(raw)
            except Exception:
                continue

            t = msg.get("type", "")

            # Ping
            if t == "ping":
                await _send(ws, {"type": "pong"})
                continue

            # Voice audio input
            if t == "audio":
                if not MODULES_OK:
                    await _send(ws, {"type": "error", "msg": "Backend modules not loaded."})
                    continue
                await _send(ws, {"type": "status", "state": "transcribing"})
                try:
                    raw_bytes = base64.b64decode(msg.get("data", ""))
                    loop = asyncio.get_running_loop()
                    text, method = await loop.run_in_executor(executor, transcribe_audio, raw_bytes)
                    if text and len(text.strip()) > 3:
                        await _send(ws, {"type": "transcription", "text": text, "method": method})
                    else:
                        await _send(ws, {"type": "error", "msg": "Could not understand. Please speak clearly."})
                except Exception as e:
                    await _send(ws, {"type": "error", "msg": f"Transcription error: {e}"})
                await _send(ws, {"type": "status", "state": "listening"})
                continue

            # Chat message
            if t == "chat":
                if not MODULES_OK:
                    await _send(ws, {"type": "error", "msg": f"Backend modules not loaded: {IMPORT_ERROR}"})
                    continue

                # Check Groq API key
                groq_key = os.getenv("GROQ_API_KEY", "")
                if not groq_key or groq_key in ("paste_your_key_here", "your_groq_api_key_here"):
                    await _send(ws, {"type": "error", "msg": "GROQ_API_KEY not set. Add it to your .env file. Get a free key at console.groq.com"})
                    continue

                question   = msg.get("question", "").strip()
                username   = msg.get("username", "").strip()
                session_id = msg.get("session_id")
                do_tts     = msg.get("tts", False)
                do_avatar  = msg.get("avatar", False)

                if not question or not username:
                    await _send(ws, {"type": "error", "msg": "Missing question or username."})
                    continue

                await _send(ws, {"type": "status", "state": "thinking"})

                # Session management
                try:
                    if not session_id:
                        title = auto_title_from_question(question)
                        session_id = create_session(username, title)
                        await _send(ws, {"type": "session", "session_id": session_id, "title": title})
                    elif get_session_message_count(session_id) == 0:
                        title = auto_title_from_question(question)
                        update_session_title(session_id, title)
                        await _send(ws, {"type": "session", "session_id": session_id, "title": title})
                    else:
                        await _send(ws, {"type": "session", "session_id": session_id, "title": None})
                except Exception as e:
                    await _send(ws, {"type": "error", "msg": f"Session error: {e}"})
                    continue

                # Save user message
                try:
                    save_message(session_id, "user", question)
                except Exception as e:
                    print(f"[WS] save_message error: {e}")

                full_answer = ""
                q_lang = "english"
                docs = []
                refused = False

                # ── Smart history fetch: only for follow-up questions ──────────
                # is_followup_question() is instant (regex, no API call).
                # For fresh questions we skip the DB round-trip entirely → instant start.
                chat_history = []
                if session_id and MODULES_OK and is_followup_question(question):
                    try:
                        all_msgs = get_session_messages(session_id)
                        # Last 6 messages (3 Q&A pairs), skip refused ones
                        chat_history = [m for m in all_msgs if not m.get("refused")][-6:]
                        print(f"[WS] Follow-up detected — loaded {len(chat_history)} history msgs")
                    except Exception:
                        chat_history = []

                # Run RAG pipeline
                try:
                    loop = asyncio.get_running_loop()
                    result = await loop.run_in_executor(
                        executor, ask_question_stream, question, username, chat_history
                    )
                    docs, q_lang, token_gen, refused = result

                    badge = LANG_BADGE.get(q_lang, "")
                    if badge:
                        await _send(ws, {"type": "lang", "code": q_lang, "badge": badge})

                    # Stream tokens — collect from blocking generator in executor
                    import queue as queue_mod
                    token_q = queue_mod.Queue()

                    def _drain_generator():
                        try:
                            for tok in token_gen:
                                token_q.put(tok)
                        except Exception as e:
                            token_q.put(e)
                        finally:
                            token_q.put(None)  # sentinel

                    drain_fut = loop.run_in_executor(executor, _drain_generator)

                    while True:
                        # Non-blocking poll + async sleep to stay responsive
                        try:
                            item = token_q.get_nowait()
                        except queue_mod.Empty:
                            await asyncio.sleep(0.02)
                            continue
                        if item is None:
                            break
                        if isinstance(item, Exception):
                            raise item
                        full_answer += item
                        await _send(ws, {"type": "token", "text": item})

                    await drain_fut  # ensure thread finishes

                    await _send(ws, {"type": "done", "refused": refused})

                    # Send sources
                    if docs and not refused:
                        seen, items = set(), []
                        for doc in docs:
                            page   = doc.metadata.get("page", "?")
                            source = os.path.basename(doc.metadata.get("source", "Document"))
                            lang   = doc.metadata.get("language", "")
                            label  = f"Page {int(page)+1} - {source}"
                            if label not in seen:
                                items.append({
                                    "label":   label,
                                    "badge":   "📄",
                                    "lang":    lang,
                                    "preview": doc.page_content[:300],
                                })
                                seen.add(label)
                        if items:
                            await _send(ws, {"type": "sources", "items": items})

                except Exception as e:
                    err_detail = traceback.format_exc()
                    print(f"[WS] Pipeline error:\n{err_detail}")
                    
                    # Give user-friendly error messages
                    err_str = str(e)
                    if "API key" in err_str or "authentication" in err_str.lower() or "401" in err_str:
                        user_msg = "Invalid GROQ_API_KEY. Please check your .env file. Get a free key at console.groq.com"
                    elif "rate" in err_str.lower() and "limit" in err_str.lower():
                        user_msg = "Rate limited by Groq API. Please wait a moment and try again."
                    elif "connect" in err_str.lower() or "timeout" in err_str.lower():
                        user_msg = "Cannot reach Groq API. Check your internet connection."
                    else:
                        user_msg = f"AI error: {err_str}"
                    
                    await _send(ws, {"type": "error", "msg": user_msg})
                    await _send(ws, {"type": "done", "refused": True})

                # Save assistant message
                if full_answer:
                    try:
                        save_message(session_id, "assistant", full_answer, language=q_lang, refused=refused)
                    except Exception as e:
                        print(f"[WS] save assistant error: {e}")

                # TTS
                if do_tts and full_answer and not refused:
                    await _send(ws, {"type": "status", "state": "speaking"})
                    try:
                        loop = asyncio.get_running_loop()
                        mp3 = await loop.run_in_executor(executor, text_to_speech, full_answer, q_lang)
                        if mp3:
                            await _send(ws, {"type": "tts", "data": base64.b64encode(mp3).decode()})

                            # Avatar
                            if do_avatar and is_avatar_ready():
                                await _send(ws, {"type": "status", "state": "avatar"})
                                vid_path = await loop.run_in_executor(executor, generate_talking_avatar, mp3)
                                if vid_path and os.path.exists(vid_path):
                                    with open(vid_path, "rb") as vf:
                                        await _send(ws, {"type": "avatar", "data": base64.b64encode(vf.read()).decode()})
                    except Exception as e:
                        print(f"[WS] TTS/Avatar error: {e}")

                await _send(ws, {"type": "status", "state": "listening"})

    except WebSocketDisconnect:
        print("[WS] Client disconnected")
    except Exception as e:
        print(f"[WS] Fatal error: {e}")
        traceback.print_exc()

# ─────────────────────────────────────────────────────────────────────────────
# REAL-TIME VOICE  (OpenAI Realtime API proxy)
# ─────────────────────────────────────────────────────────────────────────────

try:
    from realtime_engine import proxy_realtime
    REALTIME_OK = True
    print("[OK] Realtime voice engine loaded.")
except ImportError as e:
    REALTIME_OK = False
    print(f"[INFO] Realtime engine not loaded: {e}")


@app.websocket("/ws/realtime")
async def realtime_websocket(ws: WebSocket, username: str = "guest"):
    """
    Real-time voice WebSocket — proxies browser ↔ OpenAI Realtime API.
    Query param: ?username=<username>
    """
    await ws.accept()
    print(f"[Realtime WS] Client connected: {username}")

    if not REALTIME_OK:
        await ws.send_text(json.dumps({
            "type": "error",
            "error": {"message": "Realtime engine not available. Run: pip install websockets"}
        }))
        await ws.close()
        return

    # Optionally inject RAG context (top docs for the user's uploaded files)
    rag_context = None
    if MODULES_OK:
        try:
            loop = asyncio.get_running_loop()
            # Get a short context snippet from the user's knowledge base
            result = await loop.run_in_executor(
                executor,
                lambda: _get_rag_context_for_realtime(username)
            )
            rag_context = result
        except Exception as e:
            print(f"[Realtime] RAG context fetch failed: {e}")

    await proxy_realtime(ws, username, rag_context)
    print(f"[Realtime WS] Client disconnected: {username}")


def _get_rag_context_for_realtime(username: str) -> str | None:
    """Grab a concise context snippet from the user's indexed docs."""
    try:
        from rag_engine import list_indexed_files
        files = list_indexed_files(username)
        if not files:
            return None
        file_names = ", ".join(files[:5])
        return f"User has indexed these documents: {file_names}. Answer questions using wisdom from these scriptures when relevant."
    except Exception:
        return None


# ─────────────────────────────────────────────────────────────────────────────
# PROFILE
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/api/profile/{username}")
async def api_get_profile(username: str):
    if not PROFILE_OK:
        # Return a minimal valid profile so the frontend doesn't crash
        return {
            "username": username, "bio": "", "has_photo": False,
            "communities": [], "recent_posts": [], "badges": [],
            "stats": {"posts": 0, "communities": 0},
        }
    try:
        return get_full_profile(username)
    except Exception as e:
        print(f"[Profile] get_full_profile error for {username}: {e}")
        return {
            "username": username, "bio": "", "has_photo": False,
            "communities": [], "recent_posts": [], "badges": [],
            "stats": {"posts": 0, "communities": 0},
        }


@app.put("/api/profile/update")
async def api_update_profile(req: UpdateProfileReq):
    if not PROFILE_OK:
        return {"success": False, "message": "Profile module not ready"}
    results = {}

    # Update bio
    ok, msg = update_bio(req.username, req.bio)
    results['bio'] = {'ok': ok, 'msg': msg}

    # Rename username if requested
    if req.new_username and req.new_username.strip().lower() != req.username.strip().lower():
        ok2, msg2 = change_username(req.username, req.new_username.strip())
        results['username'] = {'ok': ok2, 'msg': msg2}
        if ok2:
            results['new_username'] = req.new_username.strip().lower()
    else:
        results['username'] = {'ok': True, 'msg': ''}
        results['new_username'] = req.username

    overall = results['bio']['ok'] and results['username']['ok']
    return {"success": overall, "results": results}


@app.post("/api/profile/upload-photo")
async def api_upload_photo(file: UploadFile = File(...), username: str = Form(...)):
    if not PROFILE_OK:
        return {"success": False, "message": "Profile module not ready"}
    content = await file.read()
    ok, msg = save_photo(username, content, file.content_type or 'image/jpeg')
    return {"success": ok, "message": msg}


@app.get("/api/profile/{username}/photo")
async def api_get_photo(username: str):
    if not PROFILE_OK:
        from fastapi import HTTPException; raise HTTPException(404)
    path = get_photo_path(username)
    if not path:
        from fastapi import HTTPException; raise HTTPException(404)
    ext = path.rsplit('.', 1)[-1].lower()
    mime = {'jpg': 'image/jpeg', 'jpeg': 'image/jpeg', 'png': 'image/png', 'webp': 'image/webp'}.get(ext, 'image/jpeg')
    return FileResponse(path, media_type=mime, headers={"Cache-Control": "max-age=300"})


@app.post("/api/profile/{username}/suggest-bio")
async def api_suggest_bio(username: str):
    if not PROFILE_OK:
        return {"bio": ""}
    groq_key = os.getenv("GROQ_API_KEY", "")
    if not groq_key:
        return {"bio": "Seeking peace, wisdom, and spiritual growth on this sacred journey."}
    loop = asyncio.get_running_loop()
    bio = await loop.run_in_executor(executor, suggest_bio, username, groq_key)
    return {"bio": bio}


# ─────────────────────────────────────────────────────────────────────────────
# COMMUNITY
# ─────────────────────────────────────────────────────────────────────────────

# ── Community: List / Create / Explore ───────────────────────────────────────

@app.get("/api/communities/categories")
async def api_get_categories():
    if not COMMUNITY_OK:
        return {"categories": []}
    return {"categories": CATEGORIES}


@app.get("/api/communities/explore")
async def api_explore_communities(
    username: str = "",
    category: str = "",
    search: str = "",
):
    if not COMMUNITY_OK:
        return {"communities": []}
    comms = list_communities(
        username=username or None,
        category=category or None,
        search=search or None,
        only_joined=False,
    )
    return {"communities": comms}


@app.get("/api/communities/recommendations/{username}")
async def api_recommendations(username: str):
    if not COMMUNITY_OK:
        return {"communities": []}
    return {"communities": get_recommendations(username)}


@app.get("/api/communities")
async def api_list_communities(username: str = "", only_joined: bool = False):
    if not COMMUNITY_OK:
        return {"communities": []}
    return {"communities": list_communities(username=username or None, only_joined=only_joined)}


@app.post("/api/communities")
async def api_create_community(req: CreateCommunityReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    if not req.name.strip():
        return {"success": False, "message": "Community name is required"}
    cid = create_community(
        req.name, req.description, req.created_by, req.banner_color,
        req.category, req.is_private, req.rules,
    )
    return {"success": True, "community_id": cid}


@app.get("/api/communities/{cid}")
async def api_get_community(cid: int, username: str = ""):
    if not COMMUNITY_OK:
        return {"community": None}
    c = get_community(cid, username or None)
    return {"community": c}


@app.delete("/api/communities/{cid}")
async def api_delete_community(cid: int, username: str = ""):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    if not username:
        return {"success": False, "message": "username required"}
    ok, msg = delete_community(cid, username)
    return {"success": ok, "message": msg}


@app.put("/api/communities/{cid}/settings")
async def api_update_community(cid: int, req: UpdateCommunityReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = update_community(
        cid, req.requester,
        name=req.name, description=req.description,
        category=req.category, is_private=req.is_private, rules=req.rules,
    )
    return {"success": ok, "message": msg}


# ── Community: Membership ─────────────────────────────────────────────────────

@app.post("/api/communities/{cid}/join")
async def api_join_community(cid: int, req: JoinLeaveReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = join_community(cid, req.username)
    return {"success": ok, "message": msg}


@app.post("/api/communities/{cid}/leave")
async def api_leave_community(cid: int, req: JoinLeaveReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = leave_community(cid, req.username)
    return {"success": ok, "message": msg}


@app.get("/api/communities/{cid}/members")
async def api_get_members(cid: int):
    if not COMMUNITY_OK:
        return {"members": []}
    return {"members": get_members(cid)}


@app.post("/api/communities/{cid}/members/{target}/promote")
async def api_promote_member(cid: int, target: str, req: PromoteReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = promote_member(cid, target, req.new_role, req.requester)
    return {"success": ok, "message": msg}


@app.post("/api/communities/{cid}/members/{target}/ban")
async def api_ban_member(cid: int, target: str, req: BanReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = ban_user(cid, target, req.reason, req.requester)
    return {"success": ok, "message": msg}


@app.delete("/api/communities/{cid}/members/{target}/ban")
async def api_unban_member(cid: int, target: str, requester: str = ""):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    if not requester:
        return {"success": False, "message": "requester required"}
    ok, msg = unban_user(cid, target, requester)
    return {"success": ok, "message": msg}


# ── Community: Join Requests ──────────────────────────────────────────────────

@app.get("/api/communities/{cid}/join-requests")
async def api_get_join_requests(cid: int, requester: str = ""):
    if not COMMUNITY_OK:
        return {"requests": []}
    return {"requests": get_join_requests(cid, requester)}


@app.post("/api/communities/{cid}/join-requests/{target}/approve")
async def api_approve_join(cid: int, target: str, req: JoinRequestActionReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = handle_join_request(cid, target, 'approve', req.requester)
    return {"success": ok, "message": msg}


@app.post("/api/communities/{cid}/join-requests/{target}/reject")
async def api_reject_join(cid: int, target: str, req: JoinRequestActionReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    ok, msg = handle_join_request(cid, target, 'reject', req.requester)
    return {"success": ok, "message": msg}


# ── Community: Posts ──────────────────────────────────────────────────────────

@app.get("/api/communities/{cid}/posts")
async def api_get_posts(cid: int, username: str = ""):
    if not COMMUNITY_OK:
        return {"posts": []}
    return {"posts": get_posts(cid, username)}


@app.post("/api/communities/{cid}/posts")
async def api_create_post(cid: int, req: CreatePostReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    pid, err = create_post(cid, req.username, req.content)
    if err:
        return {"success": False, "message": err}
    return {"success": True, "post_id": pid}


@app.delete("/api/communities/{cid}/posts/{post_id}")
async def api_delete_post(cid: int, post_id: int, username: str = ""):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    if not username:
        return {"success": False, "message": "username required"}
    ok, msg = delete_post(post_id, username)
    return {"success": ok, "message": msg}


@app.post("/api/communities/{cid}/posts/{post_id}/report")
async def api_report_post(cid: int, post_id: int, req: ReportPostReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    post, err = report_post(post_id, req.reported_by, req.reason)
    if err == "already_reported":
        return {"success": False, "message": "You have already reported this post"}
    if err:
        return {"success": False, "message": err}

    # Run AI moderation in background thread
    groq_key = os.getenv("GROQ_API_KEY", "")
    loop = asyncio.get_running_loop()
    is_spiritual, verdict = await loop.run_in_executor(
        executor, ai_moderate_post, post_id, post["content"], groq_key
    )

    if is_spiritual:
        return {
            "success": True,
            "message": "Post reported. AI reviewed it and found it spiritual — it stays.",
            "ai_verdict": verdict,
            "auto_deleted": False,
        }
    else:
        return {
            "success": True,
            "message": "Post reported. AI found it non-spiritual and it has been automatically removed.",
            "ai_verdict": verdict,
            "auto_deleted": True,
        }


# ── Community: Likes ──────────────────────────────────────────────────────────

@app.post("/api/communities/{cid}/posts/{post_id}/like")
async def api_toggle_post_like(cid: int, post_id: int, req: LikeReq):
    if not COMMUNITY_OK:
        return {"success": False}
    liked, count = toggle_post_like(post_id, req.username)
    return {"success": True, "liked": liked, "like_count": count}


@app.post("/api/communities/{cid}/posts/{post_id}/comments/{comment_id}/like")
async def api_toggle_comment_like(cid: int, post_id: int, comment_id: int, req: LikeReq):
    if not COMMUNITY_OK:
        return {"success": False}
    liked, count = toggle_comment_like(comment_id, req.username)
    return {"success": True, "liked": liked, "like_count": count}


# ── Community: Comments ───────────────────────────────────────────────────────

@app.get("/api/communities/{cid}/posts/{post_id}/comments")
async def api_get_comments(cid: int, post_id: int, username: str = ""):
    if not COMMUNITY_OK:
        return {"comments": []}
    return {"comments": get_comments(post_id, username)}


@app.post("/api/communities/{cid}/posts/{post_id}/comments")
async def api_add_comment(cid: int, post_id: int, req: CreateCommentReq):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    comment_id, err = add_comment(post_id, req.username, req.content, req.parent_id)
    if err:
        return {"success": False, "message": err}
    return {"success": True, "comment_id": comment_id}


@app.delete("/api/communities/{cid}/posts/{post_id}/comments/{comment_id}")
async def api_delete_comment(cid: int, post_id: int, comment_id: int, username: str = ""):
    if not COMMUNITY_OK:
        return {"success": False, "message": "Community module not ready"}
    if not username:
        return {"success": False, "message": "username required"}
    ok, msg = delete_comment(comment_id, username)
    return {"success": ok, "message": msg}


# ── Notifications ─────────────────────────────────────────────────────────────

@app.get("/api/notifications/{username}")
async def api_get_notifications(username: str, limit: int = 30):
    if not COMMUNITY_OK:
        return {"notifications": []}
    return {"notifications": get_notifications(username, limit)}


@app.get("/api/notifications/unread-count/{username}")
async def api_unread_count(username: str):
    if not COMMUNITY_OK:
        return {"count": 0}
    return {"count": unread_count(username)}


@app.post("/api/notifications/{notif_id}/read")
async def api_mark_read(notif_id: int, req: LikeReq):
    if not COMMUNITY_OK:
        return {"success": False}
    ok = mark_notification_read(notif_id, req.username)
    return {"success": ok}


@app.post("/api/notifications/read-all/{username}")
async def api_mark_all_read(username: str):
    if not COMMUNITY_OK:
        return {"success": False, "count": 0}
    n = mark_all_read(username)
    return {"success": True, "count": n}


# ─────────────────────────────────────────────────────────────────────────────
# SERVE REACT FRONTEND
# ─────────────────────────────────────────────────────────────────────────────

@app.get("/")
async def root():
    idx = FRONTEND_DIST / "index.html"
    if idx.exists():
        return FileResponse(str(idx))
    return JSONResponse({
        "message": "SoulFriend v2 API running",
        "docs": "/docs",
        "status": "/api/status",
        "note": "Frontend not built. Run 'npm run dev' in frontend/ for development, or 'npm run build' for production."
    })

@app.get("/{path:path}")
async def spa_fallback(path: str):
    if path.startswith("api/") or path.startswith("ws"):
        from fastapi import HTTPException
        raise HTTPException(404)
    idx = FRONTEND_DIST / "index.html"
    if idx.exists():
        return FileResponse(str(idx))
    from fastapi import HTTPException
    raise HTTPException(404)

# ─────────────────────────────────────────────────────────────────────────────
# ENTRY POINT
# ─────────────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    # ── Validate critical environment ──
    from dotenv import load_dotenv
    load_dotenv()
    load_dotenv(os.path.join(os.path.dirname(__file__), "..", ".env"))

    groq_key = os.getenv("GROQ_API_KEY", "")
    if not groq_key or groq_key in ("your_groq_api_key_here", "paste_your_key_here", ""):
        print()
        print("!" * 50)
        print("  ERROR: GROQ_API_KEY is not set!")
        print()
        print("  1. Get a free API key at:")
        print("     https://console.groq.com")
        print("  2. Create a .env file in the project root with:")
        print("     GROQ_API_KEY=your_actual_key_here")
        print("!" * 50)
        print()

    print()
    print("=" * 50)
    print("  SoulFriend v2 Backend")
    print("  http://localhost:8000")
    print("  http://localhost:8000/docs  (API docs)")
    print("=" * 50)
    print()
    uvicorn.run(
        app,
        host="0.0.0.0",
        port=8000,
        reload=False,
        log_level="info",
    )
