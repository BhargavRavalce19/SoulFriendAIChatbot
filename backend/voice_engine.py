"""
voice_engine.py — STT (Whisper + Google fallback) & TTS (gTTS)
"""

import os
import io
import tempfile
import whisper
import speech_recognition as sr
from gtts import gTTS

_whisper_model = None

def get_whisper_model():
    global _whisper_model
    if _whisper_model is None:
        _whisper_model = whisper.load_model("base")
        print("[Whisper] Model loaded.")
    return _whisper_model


# ─────────────────────────────────────────────────────────────────────────────
# SPEECH → TEXT
# ─────────────────────────────────────────────────────────────────────────────

def transcribe_audio(audio_bytes: bytes) -> tuple[str, str]:
    """
    Convert audio bytes to text.
    Returns (text, method) where method ∈ {'whisper', 'google', 'failed'}
    """
    if not audio_bytes:
        return "", "failed"

    tmp_path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tmp:
            tmp.write(audio_bytes)
            tmp_path = tmp.name

        # Primary: Whisper
        try:
            model  = get_whisper_model()
            result = model.transcribe(
                tmp_path,
                task="transcribe",
                condition_on_previous_text=False,
                no_speech_threshold=0.6,
                logprob_threshold=-1.0,
            )
            text          = result.get("text", "").strip()
            no_speech_p   = (result.get("segments") or [{}])[0].get("no_speech_prob", 0)
            if text and len(text) > 3 and no_speech_p < 0.6:
                return text, "whisper"
        except Exception as e:
            print(f"[Whisper] Error: {e}")

        # Fallback: Google
        try:
            rec = sr.Recognizer()
            with sr.AudioFile(tmp_path) as source:
                audio_data = rec.record(source)
            for lang in ("hi-IN", "en-IN", "gu-IN"):
                try:
                    text = rec.recognize_google(audio_data, language=lang)
                    if text:
                        return text.strip(), "google"
                except sr.UnknownValueError:
                    continue
                except sr.RequestError:
                    break
        except Exception as e:
            print(f"[Google STT] Error: {e}")

    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.unlink(tmp_path)
            except Exception:
                pass

    return "", "failed"


# ─────────────────────────────────────────────────────────────────────────────
# TEXT → SPEECH
# ─────────────────────────────────────────────────────────────────────────────

GTTS_LANG_MAP = {
    "hindi":    "hi",
    "gujarati": "gu",
    "english":  "en",
    "mixed":    "hi",
    "punjabi":  "pa",
    "bengali":  "bn",
    "tamil":    "ta",
    "telugu":   "te",
    "kannada":  "kn",
    "malayalam":"ml",
}

def text_to_speech(text: str, language: str = "english") -> bytes | None:
    if not text or not text.strip():
        return None

    lang_code = GTTS_LANG_MAP.get(language, "en")
    MAX_CHARS  = 4500
    chunks     = [text[i:i+MAX_CHARS] for i in range(0, len(text), MAX_CHARS)]
    parts      = []

    try:
        for chunk in chunks:
            tts = gTTS(text=chunk.strip(), lang=lang_code, slow=False)
            buf = io.BytesIO()
            tts.write_to_fp(buf)
            parts.append(buf.getvalue())
        return b"".join(parts)
    except Exception as e:
        print(f"[gTTS] Error ({lang_code}): {e}")
        if lang_code != "en":
            try:
                tts = gTTS(text=text[:MAX_CHARS].strip(), lang="en", slow=False)
                buf = io.BytesIO()
                tts.write_to_fp(buf)
                return buf.getvalue()
            except Exception as e2:
                print(f"[gTTS] English fallback failed: {e2}")
    return None
