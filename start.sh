#!/usr/bin/env bash
# SoulFriend v2 — start script
# Usage: bash start.sh  (from the soulfriend/ project directory)
set -euo pipefail

echo ""
echo " ====================================================="
echo "  SoulFriend v2  —  Starting"
echo " ====================================================="
echo ""

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Detect if we're inside soulfriend/ or its parent
if [[ -f "$ROOT/backend/main.py" ]]; then
  PROJECT="$ROOT"
elif [[ -f "$ROOT/soulfriend/backend/main.py" ]]; then
  PROJECT="$ROOT/soulfriend"
else
  echo " [ERROR] Cannot find backend/main.py. Run this from the soulfriend/ directory."
  exit 1
fi

# 0. Check .env
echo " [0/4] Checking .env file..."
if [[ ! -f "$PROJECT/.env" ]]; then
  echo "GROQ_API_KEY=paste_your_key_here" > "$PROJECT/.env"
  echo ""
  echo " WARNING: .env file created with placeholder key."
  echo " Edit $PROJECT/.env and set your Groq API key."
  echo " Get a free key at: https://console.groq.com"
  echo ""
  read -rp " Press Enter after editing .env..." _
fi
# Copy .env into backend/ so load_dotenv() finds it
cp -f "$PROJECT/.env" "$PROJECT/backend/.env" 2>/dev/null || true

# 1. Backend deps
echo " [1/4] Installing Python backend dependencies..."
cd "$PROJECT/backend"
pip install -r requirements.txt -q 2>&1 | tail -5 || echo " (some packages may have had issues — continuing)"

# 2. Frontend deps
echo " [2/4] Installing frontend npm packages..."
cd "$PROJECT/frontend"
if [[ ! -d "node_modules" ]]; then
  npm install --legacy-peer-deps --silent
  echo " npm packages installed."
else
  echo " node_modules exists — skipping. Delete frontend/node_modules to force reinstall."
fi

# 3. Start backend
echo " [3/4] Starting FastAPI backend on http://localhost:8000 ..."
cd "$PROJECT/backend"
python main.py &
BACKEND_PID=$!
cd "$PROJECT"
sleep 3

# 4. Start frontend
echo " [4/4] Starting React frontend on http://localhost:3000 ..."
cd "$PROJECT/frontend"
npm run dev &
FRONTEND_PID=$!
cd "$PROJECT"

echo ""
echo " ====================================================="
echo "  Backend   →  http://localhost:8000"
echo "  Frontend  →  http://localhost:3000   (open this)"
echo "  Press Ctrl+C to stop both servers"
echo " ====================================================="
echo ""

cleanup() {
  echo ""
  echo " Stopping servers..."
  kill "$BACKEND_PID"  2>/dev/null || true
  kill "$FRONTEND_PID" 2>/dev/null || true
  echo " Done."
}
trap cleanup EXIT INT TERM
wait
