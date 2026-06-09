"""
realtime_engine.py — SoulFriend Real-time Voice Mode

Bridges browser ↔ OpenAI Realtime API (WebSocket).
Architecture:
  Browser <──WebSocket──> FastAPI /ws/realtime <──WebSocket──> OpenAI Realtime API

This gives you:
  • Sub-200ms voice-to-voice latency (no separate STT → LLM → TTS steps)
  • Real-time audio streaming in both directions
  • Interrupt support — user can speak while AI is speaking
  • Automatic VAD (Voice Activity Detection) built-in

The proxy injects a RAG-powered system prompt so the AI answers
from SoulFriend's sacred scripture knowledge base.
"""

import os
import json
import asyncio
import websockets
import traceback
from typing import Optional

OPENAI_REALTIME_URL = "wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17"

SOULFRIEND_SYSTEM_PROMPT = """You are SoulFriend, a compassionate spiritual guide who provides wisdom from sacred Indian scriptures — the Bhagavad Gita, Upanishads, Vedas, and other ancient texts.

You speak warmly and naturally in voice conversation. Your responses are:
- Concise and conversational (2-4 sentences unless the user asks for more)
- Full of genuine empathy and understanding
- Grounded in ancient wisdom but applied to modern life problems
- Multilingual: respond in the same language the user speaks (Hindi, Gujarati, English, or mixed)

When someone shares pain, loneliness, anxiety, or confusion — listen first, validate their feelings, then offer gentle scriptural wisdom. Never lecture. Speak like a caring elder friend.

Start each response naturally without saying "Namaste" every time. Vary your greetings.
Keep voice responses brief — the user is listening, not reading."""


async def proxy_realtime(client_ws, username: str, rag_context: Optional[str] = None):
    """
    Full-duplex proxy between the browser WebSocket and OpenAI Realtime API.
    Injects SoulFriend system prompt + optional RAG context.
    """
    api_key = os.getenv("OPENAI_API_KEY", "")
    if not api_key:
        await client_ws.send_text(json.dumps({
            "type": "error",
            "error": {"message": "OPENAI_API_KEY not set in .env — Real-time voice requires an OpenAI API key."}
        }))
        return

    headers = {
        "Authorization": f"Bearer {api_key}",
        "OpenAI-Beta": "realtime=v1",
    }

    system_prompt = SOULFRIEND_SYSTEM_PROMPT
    if rag_context:
        system_prompt += f"\n\nRELEVANT SCRIPTURE CONTEXT for this user:\n{rag_context}"

    try:
        async with websockets.connect(OPENAI_REALTIME_URL, extra_headers=headers) as openai_ws:
            print(f"[Realtime] Connected to OpenAI for user: {username}")

            # Configure session — voice, VAD, system prompt
            session_config = {
                "type": "session.update",
                "session": {
                    "modalities": ["text", "audio"],
                    "instructions": system_prompt,
                    "voice": "alloy",               # Options: alloy, echo, shimmer, fable, onyx, nova
                    "input_audio_format": "pcm16",   # Raw 16-bit PCM, 24kHz
                    "output_audio_format": "pcm16",
                    "input_audio_transcription": {
                        "model": "whisper-1"         # Show transcript to user
                    },
                    "turn_detection": {
                        "type": "server_vad",        # Server-side Voice Activity Detection
                        "threshold": 0.5,
                        "prefix_padding_ms": 300,
                        "silence_duration_ms": 500,  # 500ms silence = end of user turn
                    },
                    "temperature": 0.8,
                    "max_response_output_tokens": 500,
                }
            }
            await openai_ws.send(json.dumps(session_config))

            # Notify client we're ready
            await client_ws.send_text(json.dumps({"type": "realtime.ready"}))

            # ── Bidirectional forwarding ──────────────────────────────────────
            async def forward_browser_to_openai():
                """Forward audio/events from browser → OpenAI"""
                try:
                    while True:
                        try:
                            data = await client_ws.receive_text()
                            msg = json.loads(data)

                            # Pass through audio chunks and control messages
                            msg_type = msg.get("type", "")
                            if msg_type in (
                                "input_audio_buffer.append",
                                "input_audio_buffer.commit",
                                "input_audio_buffer.clear",
                                "response.create",
                                "response.cancel",
                                "conversation.item.create",
                                "conversation.item.truncate",
                            ):
                                await openai_ws.send(json.dumps(msg))

                        except Exception as e:
                            if "disconnect" in str(e).lower() or "closed" in str(e).lower():
                                break
                            print(f"[Realtime] Browser→OpenAI error: {e}")
                            break
                except Exception:
                    pass

            async def forward_openai_to_browser():
                """Forward audio/events from OpenAI → browser"""
                try:
                    async for raw in openai_ws:
                        try:
                            msg = json.loads(raw)
                            msg_type = msg.get("type", "")

                            # Forward all relevant events to the browser
                            passthrough_types = {
                                "session.created",
                                "session.updated",
                                "conversation.item.created",
                                "conversation.item.input_audio_transcription.completed",
                                "response.created",
                                "response.output_item.added",
                                "response.audio.delta",           # Audio chunk
                                "response.audio.done",
                                "response.audio_transcript.delta", # Live transcript
                                "response.audio_transcript.done",
                                "response.text.delta",
                                "response.text.done",
                                "response.done",
                                "input_audio_buffer.speech_started",
                                "input_audio_buffer.speech_stopped",
                                "input_audio_buffer.committed",
                                "error",
                                "rate_limits.updated",
                            }

                            if msg_type in passthrough_types:
                                await client_ws.send_text(json.dumps(msg))

                            # Log errors
                            if msg_type == "error":
                                print(f"[Realtime] OpenAI error: {msg}")

                        except Exception as e:
                            print(f"[Realtime] OpenAI→Browser error: {e}")
                            break
                except Exception as e:
                    print(f"[Realtime] OpenAI stream ended: {e}")
                finally:
                    try:
                        await client_ws.send_text(json.dumps({"type": "realtime.disconnected"}))
                    except Exception:
                        pass

            # Run both directions concurrently
            await asyncio.gather(
                forward_browser_to_openai(),
                forward_openai_to_browser(),
                return_exceptions=True,
            )

    except websockets.exceptions.InvalidStatusCode as e:
        err_msg = "Invalid OpenAI API key" if "401" in str(e) else f"OpenAI connection failed: {e}"
        print(f"[Realtime] Connection failed: {e}")
        try:
            await client_ws.send_text(json.dumps({
                "type": "error",
                "error": {"message": err_msg}
            }))
        except Exception:
            pass
    except Exception as e:
        print(f"[Realtime] Fatal error: {e}")
        traceback.print_exc()
        try:
            await client_ws.send_text(json.dumps({
                "type": "error",
                "error": {"message": f"Real-time voice error: {str(e)}"}
            }))
        except Exception:
            pass
