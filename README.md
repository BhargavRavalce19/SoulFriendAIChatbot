# 🙏 SoulFriend v2 — Spiritual AI Companion

A multilingual spiritual counselor that uses RAG (Retrieval-Augmented Generation) to provide guidance from sacred scriptures in **English**, **Hindi (हिंदी)**, and **Gujarati (ગુજરાતી)**.

## 📸 App Preview

Aligning screenshots side-by-side to showcase all key features:

| 🔐 1. Secure Authentication | 💬 2. Main Chat Dashboard (Initial) |
| :---: | :---: |
| ![Login & Registration Screen](screenshots/login_screen.png) | ![Chat Interface - Empty State](screenshots/chat_initial.png) |
| Secure user registration and login portal with PBKDF2 password hashing. | A distraction-free dashboard with clickable suggested scripture topics. |

| 📖 3. Spiritual Consultation (Active Chat) | 📁 4. Interactive Sidebar (RAG) |
| :---: | :---: |
| ![Spiritual Chat in Action](screenshots/chat_active.png) | ![Scriptures Upload & Profile Sidebar](screenshots/sidebar_rag.png) |
| Interactive chat offering guidance derived from sacred scriptures with sources. | Ingest custom scripture PDFs to feed context into the RAG engine. |

| 🎙️ 5. Real-time Live Voice Mode | 🤖 6. Interactive Avatar Panel |
| :---: | :---: |
| ![Real-time Live Voice Interface](screenshots/live_voice_modal.png) | ![Avatar Side Panel](screenshots/avatar_panel.png) |
| Latency-free bidirectional voice chat (~300ms) with interruption support. | Optional animated avatar panel that supports Wav2Lip lip-sync. |

| 👥 7. Community & Spiritual Circles | 👤 8. User Profile Customization |
| :---: | :---: |
| ![Community Page](screenshots/community_page.png) | ![Profile Modal](screenshots/profile_page.png) |
| Connect, browse, and participate in discussion groups centered on specific texts. | Customize your spiritual profile, user bio, name, and profile photo. |

---

## ⚡ Quick Setup (3 Steps)

### Step 1: Get a Groq API Key (FREE)
1. Go to [console.groq.com](https://console.groq.com)
2. Sign up / log in
3. Create an API key
4. Create a `.env` file in the project root:
```
GROQ_API_KEY=gsk_your_actual_key_here
```

### Step 2: Install Dependencies

**Python backend:**
```bash
cd backend
pip install -r requirements.txt
```

**Frontend:**
```bash
cd frontend
npm install --legacy-peer-deps
```

### Step 3: Start the App

**Option A — Two terminals (recommended for development):**

Terminal 1 (Backend):
```bash
cd backend
python main.py
```

Terminal 2 (Frontend):
```bash
cd frontend
npm run dev
```
Then open **http://localhost:3000**

**Option B — Windows batch file:**
```
start.bat
```

**Option C — Linux/Mac:**
```bash
bash start.sh
```

## 🔧 Troubleshooting

| Problem | Solution |
|---------|----------|
| **"Add OPENAI_API_KEY…" in Live Voice** | Add `OPENAI_API_KEY=sk-...` to your `.env` and restart backend |
| **Live Voice connects then drops** | Check your OpenAI account has credits; `gpt-4o-realtime-preview` requires a paid account |
| **Live Voice: no audio plays** | Browser may block AudioContext — click anywhere on the page first to unblock autoplay |
| **Live Voice: mic not detected** | Browser needs HTTPS or localhost for mic access; make sure you're on `http://localhost:3000` |
| "Backend modules not loaded" | Run `pip install -r requirements.txt` in the `backend/` folder |
| "GROQ_API_KEY not set" | Create `.env` file in project root AND in `backend/` with your key |
| Blank page at localhost:8000 | You need to also run the frontend (`npm run dev` in `frontend/`) |
| WebSocket connection failed | Make sure backend is running on port 8000 first |
| "Cannot reach server" on login | Backend isn't running — start it first |
| Chat works but no scripture context | Upload a PDF first (Gita, Ramayana, etc.) via the sidebar |
| `npm install` fails | Try `npm install --legacy-peer-deps` |
| Python import errors | Make sure you ran `pip install -r requirements.txt` (not just a few packages) |

## 📁 Project Structure

```
soulfriend/
├── .env                    ← YOUR API KEYS GO HERE (GROQ + OPENAI)
├── backend/
│   ├── main.py            ← FastAPI server + WebSocket
│   ├── auth.py            ← User registration/login
│   ├── chat_history.py    ← SQLite chat persistence
│   ├── rag_engine.py      ← PDF ingestion + LLM streaming
│   ├── voice_engine.py    ← Whisper STT + gTTS (classic mode)
│   ├── realtime_engine.py ← OpenAI Realtime API proxy (live voice)
│   ├── avatar_engine.py   ← Wav2Lip (optional)
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── ChatPanel.jsx         ← Main chat UI
│   │   │   ├── RealtimeVoiceModal.jsx ← Live voice UI (NEW)
│   │   │   ├── Sidebar.jsx
│   │   │   └── AvatarPanel.jsx
│   │   ├── pages/         ← AuthPage, MainApp
│   │   ├── hooks/
│   │   │   ├── useSocket.js          ← Chat WebSocket
│   │   │   ├── useMic.js             ← Classic mic recording
│   │   │   └── useRealtimeVoice.js   ← Live voice hook (NEW)
│   │   ├── store/         ← Zustand state
│   │   └── utils/         ← API helpers
│   ├── package.json
│   └── vite.config.js
├── start.bat              ← Windows launcher
└── start.sh               ← Linux/Mac launcher
```

## 🛠️ Tech Stack & Architecture

- **Frontend**:
  - **React (Vite)**: For a fast, responsive UI.
  - **Tailwind CSS**: Modern styling for a premium aesthetic.
  - **Zustand**: Clean state management.
  - **WebSockets**: Custom singleton architecture for low-overhead, persistent chat streams.
- **Backend**:
  - **FastAPI**: Asynchronous high-performance API server.
  - **ChromaDB & Fastembed**: Local vector database utilizing the multilingual `MiniLM-L12-v2` model for high-accuracy semantic RAG.
  - **SQLite**: Structured database utilizing WAL (Write-Ahead Logging) mode to prevent concurrency locks during read/write cycles.
  - **LangChain**: Pipeline framework managing PDF ingestion, text splitting, embeddings, and prompt structures.
- **AI Models & Integrations**:
  - **Groq Llama-3/Gemma**: Extreme speed chat and RAG stream generation.
  - **OpenAI Realtime API**: Dedicated WebSocket proxy for bidirectional, low-latency Live Voice.
  - **Whisper STT**: Voice transcription for classic mic recording.
  - **gTTS (Google TTS)**: Audio generation fallback for classic voice responses.

## 🚀 Features

- **🎙️ Real-time Voice Mode**: Claude/Gemini Live-style voice — speak and hear answers instantly with no lag (requires OpenAI API key)
- **Multilingual**: Hindi, Gujarati, English — auto-detected
- **RAG Pipeline**: Upload PDFs of scriptures, ask questions, get answers with sources
- **Voice Input**: Whisper + Google STT for speech-to-text (classic mode)
- **Text-to-Speech**: gTTS for audio responses (classic mode)
- **Avatar** (optional): Wav2Lip lip-sync avatar
- **Chat History**: Persistent sessions with SQLite
- **User Auth**: Registration + login with PBKDF2 hashing

## 🎙️ Real-time Voice Mode Setup

The **Live Voice** button (top-right of chat) opens a Claude-style voice interface with ~300ms latency.

1. Add your OpenAI API key to `.env`:
   ```
   OPENAI_API_KEY=sk-your-key-here
   ```
   Get one at [platform.openai.com](https://platform.openai.com/api-keys)

2. Restart the backend

3. Click **"🔴 Live Voice"** in the chat header

**How it works**: Unlike the classic voice mode (Record → Upload → Whisper → LLM → gTTS → Download), the realtime mode uses a single persistent WebSocket directly to OpenAI's Realtime API. Audio streams continuously in both directions — no buffering, no steps, just natural conversation.

**Cost**: ~$0.06/min for your speech + ~$0.24/min for AI speech (gpt-4o-realtime-preview)

**Features**:
- Speak naturally — the AI detects when you pause and responds
- Interrupt the AI mid-sentence by speaking over it
- Live transcript of both sides shown on screen
- Works in Hindi, English, and Gujarati

## 📝 Notes

- The app works even without uploaded PDFs — it will use general spiritual knowledge
- For best results, upload scripture PDFs (Bhagavad Gita, Ramayana, Upanishads, etc.)
- Voice features require a microphone and internet connection
- Avatar feature requires additional setup (Wav2Lip + face image)

## 🔄 Changelog (v2 Fixed)

### Bugs Fixed:
1. **start.bat only installed 4 Python packages** — now installs ALL from requirements.txt
2. **Triple WebSocket connections** — useSocket() was called 3 times (MainApp + ChatPanel + MicBtn), creating 3 separate connections. Now uses a singleton pattern.
3. **Blocking event loop during LLM streaming** — the token generator from Groq was iterated synchronously on the main async loop, freezing the WebSocket. Now uses a background thread with async queue polling.
4. **.env file not found by backend** — start.bat created .env in project root but Python looked in backend/. Now copies .env to both locations and Python checks both paths.
5. **Vite WebSocket proxy misconfigured** — target used `ws://` protocol instead of `http://` with `ws: true`. Fixed with proper `changeOrigin` settings.
6. **SQLite "database is locked" errors** — enabled WAL journal mode for concurrent access safety.
7. **start.bat deleted node_modules on every launch** — forced 2-3 min reinstall every time. Now only installs if node_modules is missing.
8. **No GROQ_API_KEY validation** — app started silently and failed on first chat. Now shows a clear error message at startup.
9. **Example prompts not clickable** — empty state suggestions were non-interactive divs. Now they're buttons that send the question directly.
10. **Message text not preserving line breaks** — added `whiteSpace: pre-wrap` to message bubbles.
