"""
avatar_engine.py — Wav2Lip talking avatar via subprocess.
No 'lipsync' pip package — avoids av/C++ build issues on Windows.

SETUP (one time):
  1. git clone https://github.com/Rudrabha/Wav2Lip.git
  2. cd Wav2Lip && pip install -r requirements.txt
  3. Download wav2lip_gan.pth → Wav2Lip/checkpoints/wav2lip_gan.pth
  4. Place face image/video: assets/avatar.png  OR  assets/avatar.mp4
"""

import os
import io
import subprocess
import tempfile

WAV2LIP_DIR  = "Wav2Lip"
CHECKPOINT   = "Wav2Lip/checkpoints/wav2lip_gan.pth"
AVATAR_VIDEO = "assets/avatar.mp4"
AVATAR_IMAGE = "assets/avatar.png"
OUTPUT_DIR   = "avatar_outputs"


def _face_input() -> str | None:
    if os.path.exists(AVATAR_VIDEO):
        return AVATAR_VIDEO
    if os.path.exists(AVATAR_IMAGE):
        return AVATAR_IMAGE
    return None


def is_avatar_ready() -> bool:
    face = _face_input()
    ok = (os.path.exists(os.path.join(WAV2LIP_DIR, "inference.py"))
          and os.path.exists(CHECKPOINT)
          and face is not None)
    if not ok:
        missing = []
        if not os.path.exists(os.path.join(WAV2LIP_DIR, "inference.py")):
            missing.append("Wav2Lip repo")
        if not os.path.exists(CHECKPOINT):
            missing.append("checkpoint")
        if face is None:
            missing.append("avatar face")
        print(f"[Avatar] Missing: {', '.join(missing)}")
    return ok


def warmup_avatar():
    if is_avatar_ready():
        print("[Avatar] Wav2Lip ready.")
    else:
        print("[Avatar] Not configured — avatar disabled.")


def _crop_face(image_path: str) -> str | None:
    """Pre-crop face region for Wav2Lip (improves detection reliability)."""
    try:
        import cv2
        img = cv2.imread(image_path)
        if img is None:
            return None
        gray    = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        cascade = cv2.CascadeClassifier(
            cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
        )
        for scale, neighbors in [(1.05, 3), (1.01, 1)]:
            faces = cascade.detectMultiScale(gray, scaleFactor=scale,
                                              minNeighbors=neighbors, minSize=(20, 20))
            if len(faces):
                break
        if not len(faces):
            return None

        x, y, w, h = sorted(faces, key=lambda f: f[2]*f[3], reverse=True)[0]
        px, py     = int(w * 0.5), int(h * 0.5)
        x1, y1     = max(0, x-px), max(0, y-py)
        x2, y2     = min(img.shape[1], x+w+px), min(img.shape[0], y+h+py)
        crop       = cv2.resize(img[y1:y2, x1:x2], (480, 480),
                                interpolation=cv2.INTER_LANCZOS4)
        os.makedirs(OUTPUT_DIR, exist_ok=True)
        path = os.path.join(OUTPUT_DIR, "face_cropped.png")
        cv2.imwrite(path, crop)
        return os.path.abspath(path)
    except Exception as e:
        print(f"[Avatar] Face crop failed: {e}")
        return None


def generate_talking_avatar(mp3_bytes: bytes) -> str | None:
    """
    mp3_bytes → lip-synced .mp4 path (silent video, audio played separately)
    Returns None if Wav2Lip not set up or generation fails.
    """
    if not is_avatar_ready() or not mp3_bytes:
        return None

    os.makedirs(OUTPUT_DIR, exist_ok=True)
    tmp_wav = None

    try:
        from pydub import AudioSegment
        audio   = AudioSegment.from_mp3(io.BytesIO(mp3_bytes))
        audio   = audio.set_frame_rate(16000).set_channels(1)
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            audio.export(f.name, format="wav")
            tmp_wav = f.name

        out_path    = os.path.abspath(os.path.join(OUTPUT_DIR, "avatar_response.mp4"))
        face_src    = _face_input()
        face_abs    = os.path.abspath(face_src)
        is_video    = face_src.endswith(".mp4")

        if is_video:
            face_input = face_abs
        else:
            cropped    = _crop_face(face_abs)
            face_input = cropped or face_abs

        import torch
        gpu            = torch.cuda.is_available()
        face_det_batch = "16" if gpu else "4"
        wav2lip_batch  = "128" if gpu else "32"

        cmd = [
            "python", "inference.py",
            "--checkpoint_path",     os.path.abspath(CHECKPOINT),
            "--face",                face_input,
            "--audio",               os.path.abspath(tmp_wav),
            "--outfile",             out_path,
            "--fps",                 "25",
            "--pads",                "0", "10", "0", "0",
            "--resize_factor",       "1",
            "--nosmooth",
            "--face_det_batch_size", face_det_batch,
            "--wav2lip_batch_size",  wav2lip_batch,
        ]
        if not is_video:
            cmd += ["--static", "True"]

        result = subprocess.run(
            cmd, cwd=os.path.abspath(WAV2LIP_DIR),
            capture_output=True, text=True, timeout=300
        )

        if result.returncode != 0:
            print(f"[Avatar] Wav2Lip error:\n{result.stderr[-500:]}")
            return None

        if not (os.path.exists(out_path) and os.path.getsize(out_path) > 0):
            print("[Avatar] Output file empty or missing.")
            return None

        # Strip audio so browser doesn't double-play
        silent = out_path.replace(".mp4", "_silent.mp4")
        try:
            subprocess.run(
                ["ffmpeg", "-y", "-i", out_path, "-an", "-c:v", "copy", silent],
                capture_output=True, timeout=30
            )
            if os.path.exists(silent) and os.path.getsize(silent) > 0:
                return silent
        except Exception as e:
            print(f"[Avatar] ffmpeg strip failed: {e}")

        return out_path

    except subprocess.TimeoutExpired:
        print("[Avatar] Timed out.")
        return None
    except Exception as e:
        print(f"[Avatar] Exception: {e}")
        return None
    finally:
        if tmp_wav and os.path.exists(tmp_wav):
            try:
                os.unlink(tmp_wav)
            except Exception:
                pass
