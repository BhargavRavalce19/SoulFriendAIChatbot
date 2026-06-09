"""
rag_engine.py — RAG pipeline: PDF ingestion, multilingual detection, LLM streaming.
Supported languages: English, Hindi, Gujarati. All other scripts → refused.
"""

import os
import json
import hashlib
import re
from typing import Generator

from dotenv import load_dotenv

# Load .env from project root
from pathlib import Path
_env_path = Path(__file__).parent.parent / ".env"
if _env_path.exists():
    load_dotenv(dotenv_path=str(_env_path))
else:
    load_dotenv()

# ── Validate GROQ_API_KEY ─────────────────────────────────────────────────
_groq_key = os.getenv("GROQ_API_KEY", "")
if not _groq_key or _groq_key in ("paste_your_key_here", "your_groq_api_key_here", ""):
    print("\n" + "=" * 60)
    print("  ERROR: GROQ_API_KEY not set!")
    print("  1. Get a free key at: https://console.groq.com")
    print("  2. Create a .env file in the project root with:")
    print("     GROQ_API_KEY=gsk_your_actual_key_here")
    print("=" * 60 + "\n")

from langchain_chroma import Chroma
from langchain_groq import ChatGroq
from langchain_core.embeddings import Embeddings
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.document_loaders import PyMuPDFLoader, PyPDFLoader
from fastembed import TextEmbedding
from auth import get_user_db_dir, get_user_log_path

import shutil as _shutil

def _find_tesseract():
    """Auto-discover Tesseract executable."""
    # Check common install paths
    for p in [
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
        r"C:\Users\{}\AppData\Local\Tesseract-OCR\tesseract.exe".format(os.getenv("USERNAME", "")),
    ]:
        if os.path.isfile(p):
            return p
    # Check PATH
    found = _shutil.which("tesseract")
    if found:
        return found
    return r"C:\Program Files\Tesseract-OCR\tesseract.exe"  # fallback

TESSERACT_PATH = _find_tesseract()

# ─────────────────────────────────────────────────────────────────────────────
# TEXT CLEANING
# ─────────────────────────────────────────────────────────────────────────────

def is_devanagari_line(line: str) -> bool:
    deva = sum(1 for c in line if '\u0900' <= c <= '\u097F')
    guj  = sum(1 for c in line if '\u0A80' <= c <= '\u0AFF')
    total = sum(1 for c in line if c.isalpha())
    return total > 0 and (deva + guj) / total > 0.4


def is_shloka_line(line: str) -> bool:
    s = line.strip()
    return (bool(s)
            and any('\u0900' <= c <= '\u097F' for c in s)
            and (s.endswith('।') or s.endswith('॥') or '्' in s))


def looks_like_kruti_dev(text: str) -> bool:
    markers = ['dk', 'dh', 'ds', 'dks', 'es', 'gS', 'gSa', 'Hkh', 'vkSj', 'esa']
    latin   = sum(1 for c in text if c.isascii() and c.isalpha())
    return latin / max(len(text), 1) > 0.7 and sum(1 for m in markers if m in text) >= 2


def convert_kruti_to_unicode(text: str) -> str:
    subs = [
        (r'\bHkxoku\b','भगवान'),(r'\bvkRek\b','आत्मा'),(r'\bdeZ\b','कर्म'),
        (r'\b/keZ\b','धर्म'),(r'\blR;\b','सत्य'),(r'\b;ksx\b','योग'),
        (r'\bKku\b','ज्ञान'),(r'\bHkfDr\b','भक्ति'),(r'\bizse\b','प्रेम'),
        (r'\bvkSj\b','और'),(r'\bgS\b','है'),(r'\bgSa\b','हैं'),
        (r'\besa\b','में'),(r'\bdk\b','का'),(r'\bdh\b','की'),
        (r'\bds\b','के'),(r'\bdks\b','को'),(r'\bls\b','से'),
        (r'\bHkh\b','भी'),(r'\bbl\b','इस'),(r'\bml\b','उस'),
        (r'\bvFkkZr~\b','अर्थात'),(r'\bvjtZqu\b','अर्जुन'),(r'\bd`".k\b','कृष्ण'),
        (r'A\s*A','॥'),(r'\|','।'),
        (r'[©®™£¤¥¦§¨ª«¬­¯°±²³´µ¶·¸¹º»¼½¾¿]',''),
        (r'[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]',''),
    ]
    for p, r in subs:
        text = re.sub(p, r, text)
    return text


def clean_extracted_text(text: str) -> str:
    if not text:
        return text
    if looks_like_kruti_dev(text):
        text = convert_kruti_to_unicode(text)
    text  = re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f]', '', text)
    lines = []
    for line in text.split('\n'):
        if is_shloka_line(line) or is_devanagari_line(line):
            line = re.sub(r'[_~^`\\]', '', line)
            line = re.sub(r'[\x80-\x9f]', '', line)
        else:
            line = re.sub(r'[_~^`|\\]', '', line)
            line = re.sub(r'(?<!\w)[A-Za-z]{1,2}(?!\w)', '', line)
        lines.append(line)
    text = '\n'.join(lines)
    text = re.sub(r' {3,}', '  ', text)
    text = re.sub(r'\n{4,}', '\n\n', text)
    return text.strip()


def is_garbled(text: str) -> bool:
    if not text or len(text) < 50:
        return True
    words = text.split()
    return (text.count("=") / max(len(text), 1) > 0.10
            or sum(len(w) for w in words) / max(len(words), 1) < 2.0)


# ─────────────────────────────────────────────────────────────────────────────
# SMART PDF LOADER
# ─────────────────────────────────────────────────────────────────────────────

def load_pdf_smart(file_path: str) -> list[Document]:
    def try_load(docs):
        if not docs:
            return None
        for d in docs:
            d.page_content = clean_extracted_text(d.page_content)
        sample = " ".join(d.page_content for d in docs[:3])
        return docs if not is_garbled(sample) else None

    for strategy in ("pymupdf", "pypdf", "fitz_raw", "pdfplumber"):
        try:
            if strategy == "pymupdf":
                docs = PyMuPDFLoader(file_path).load()
            elif strategy == "pypdf":
                docs = PyPDFLoader(file_path).load()
            elif strategy == "fitz_raw":
                import fitz
                pdf  = fitz.open(file_path)
                docs = [Document(page_content=pdf[i].get_text("text"),
                                 metadata={"source": file_path, "page": i})
                        for i in range(len(pdf)) if pdf[i].get_text("text").strip()]
                pdf.close()
            elif strategy == "pdfplumber":
                import pdfplumber
                docs = []
                with pdfplumber.open(file_path) as pdf:
                    for i, p in enumerate(pdf.pages):
                        t = p.extract_text() or ""
                        if t.strip():
                            docs.append(Document(page_content=t, metadata={"source": file_path, "page": i}))
            result = try_load(docs)
            if result:
                return result
        except Exception:
            continue

    # OCR fallback — for scanned/image-based PDFs
    print(f"[PDF] Text extraction failed or garbled, trying OCR for: {os.path.basename(file_path)}")
    try:
        import pytesseract
        from pdf2image import convert_from_path
        pytesseract.pytesseract.tesseract_cmd = TESSERACT_PATH
        # Try different DPI levels for better OCR results
        for dpi in (200, 300):
            try:
                images = convert_from_path(file_path, dpi=dpi)
            except Exception as e:
                print(f"[OCR] pdf2image failed (dpi={dpi}): {e}")
                print("[OCR] Make sure poppler is installed. On Windows: choco install poppler / scoop install poppler")
                continue
            docs = []
            for i, img in enumerate(images):
                t = ""
                # Try multilingual OCR first, then English-only fallback
                for langs in ("eng+hin+guj", "eng+hin", "eng"):
                    try:
                        t = pytesseract.image_to_string(img, lang=langs, config="--psm 6")
                        if t.strip():
                            break
                    except Exception:
                        continue
                if t.strip():
                    docs.append(Document(page_content=clean_extracted_text(t),
                                         metadata={"source": file_path, "page": i}))
            if docs and not is_garbled(" ".join(d.page_content for d in docs[:3])):
                print(f"[OCR] Success with dpi={dpi}: {len(docs)} pages extracted")
                return docs
        if docs:
            print(f"[OCR] Partial success: {len(docs)} pages (may have some garbled text)")
            return docs
    except ImportError as e:
        print(f"[OCR] Missing dependency: {e}")
        print("[OCR] Install with: pip install pytesseract pdf2image")
        print("[OCR] Also install Tesseract: https://github.com/tesseract-ocr/tesseract")
    except Exception as e:
        print(f"[OCR] Failed: {e}")
    return []


# ─────────────────────────────────────────────────────────────────────────────
# LANGUAGE DETECTION
# ─────────────────────────────────────────────────────────────────────────────

def detect_language(text: str) -> str:
    if not text:
        return "english"
    total          = max(len(text), 1)
    hindi_chars    = sum(1 for c in text if '\u0900' <= c <= '\u097F')
    gujarati_chars = sum(1 for c in text if '\u0A80' <= c <= '\u0AFF')
    other_indic    = sum(
        1 for c in text
        if (('\u0A00' <= c <= '\u0A7F') or ('\u0980' <= c <= '\u09FF') or
            ('\u0B00' <= c <= '\u0B7F') or ('\u0B80' <= c <= '\u0BFF') or
            ('\u0C00' <= c <= '\u0C7F') or ('\u0C80' <= c <= '\u0CFF') or
            ('\u0D00' <= c <= '\u0D7F'))
    )
    if other_indic / total > 0.08:
        return "other"
    if gujarati_chars / total > 0.15:
        return "gujarati"
    if hindi_chars / total > 0.15:
        return "hindi"
    if (hindi_chars + gujarati_chars) / total > 0.05:
        return "mixed"
    return "english"


# ─────────────────────────────────────────────────────────────────────────────
# PROCESSED FILE LOG (per user)
# ─────────────────────────────────────────────────────────────────────────────

def load_processed_log(username: str) -> dict:
    path = get_user_log_path(username)
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_processed_log(username: str, log: dict):
    path = get_user_log_path(username)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(log, f, indent=2, ensure_ascii=False)


def get_file_hash(file_path: str) -> str:
    h = hashlib.md5()
    with open(file_path, "rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def list_indexed_files(username: str) -> list[dict]:
    log = load_processed_log(username)
    result = []
    for file_hash, entry in log.items():
        item = dict(entry)
        item["hash"] = file_hash
        result.append(item)
    return result


def delete_document(username: str, file_hash: str) -> bool:
    """Remove a document from the processed log and vector store."""
    log = load_processed_log(username)
    if file_hash not in log:
        return False

    file_name = log[file_hash].get("file_name", "")

    # Remove from vector store by source metadata
    try:
        store = get_vector_store(username)
        collection = store._collection
        # Try to find all chunks by source path containing the file name
        all_data = collection.get(include=["metadatas"])
        if all_data and all_data["ids"]:
            ids_to_delete = []
            for doc_id, meta in zip(all_data["ids"], all_data["metadatas"]):
                src = meta.get("source", "")
                if file_name in src:
                    ids_to_delete.append(doc_id)
            if ids_to_delete:
                collection.delete(ids=ids_to_delete)
                print(f"[RAG] Deleted {len(ids_to_delete)} chunks for '{file_name}'")
    except Exception as e:
        print(f"[RAG] Vector delete error (non-fatal): {e}")
        # Even if vector delete fails, still remove from log

    # Remove from processed log
    del log[file_hash]
    save_processed_log(username, log)

    # Invalidate cached vector store so it's refreshed
    _vector_stores.pop(username, None)

    # Delete the uploaded file too
    try:
        upload_dir = get_user_upload_dir(username)
        fpath = os.path.join(upload_dir, file_name)
        if os.path.exists(fpath):
            os.remove(fpath)
    except Exception as e:
        print(f"[RAG] File delete error (non-fatal): {e}")

    return True


# ─────────────────────────────────────────────────────────────────────────────
# EMBEDDINGS
# ─────────────────────────────────────────────────────────────────────────────

class FastEmbedWrapper(Embeddings):
    def __init__(self):
        print("[Embeddings] Loading multilingual embedding model...")
        print("[Embeddings] (First run downloads ~100MB model — this is normal)")
        self.model = TextEmbedding(
            "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
        )
        print("[Embeddings] Model ready.")

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [v.tolist() for v in self.model.embed(texts)]

    def embed_query(self, text: str) -> list[float]:
        return list(self.model.embed([text]))[0].tolist()


_embedding: FastEmbedWrapper | None = None

def get_embedding() -> FastEmbedWrapper:
    global _embedding
    if _embedding is None:
        _embedding = FastEmbedWrapper()
    return _embedding


# ─────────────────────────────────────────────────────────────────────────────
# VECTOR STORE (per user)
# ─────────────────────────────────────────────────────────────────────────────

_vector_stores: dict[str, Chroma] = {}

def get_vector_store(username: str) -> Chroma:
    if username not in _vector_stores:
        _vector_stores[username] = Chroma(
            persist_directory=get_user_db_dir(username),
            embedding_function=get_embedding()
        )
    return _vector_stores[username]


# ─────────────────────────────────────────────────────────────────────────────
# LLM
# ─────────────────────────────────────────────────────────────────────────────

_llm: ChatGroq | None = None
_classifier_llm: ChatGroq | None = None

def get_llm() -> ChatGroq:
    global _llm
    if _llm is None:
        api_key = os.getenv("GROQ_API_KEY", "")
        if not api_key or api_key in ("paste_your_key_here", "your_groq_api_key_here"):
            raise ValueError("GROQ_API_KEY not set. Add it to your .env file. Get a free key at https://console.groq.com")
        _llm = ChatGroq(
            model_name="llama-3.3-70b-versatile",
            temperature=0.1,
            max_tokens=1024,
            api_key=api_key,
            timeout=60,          # 60 second timeout
            max_retries=2,       # retry once on failure
        )
        print("[LLM] Main model ready (llama-3.3-70b-versatile)")
    return _llm

def get_classifier_llm() -> ChatGroq:
    global _classifier_llm
    if _classifier_llm is None:
        api_key = os.getenv("GROQ_API_KEY", "")
        if not api_key or api_key in ("paste_your_key_here", "your_groq_api_key_here"):
            raise ValueError("GROQ_API_KEY not set.")
        _classifier_llm = ChatGroq(
            model_name="llama-3.1-8b-instant",   # smaller/faster for yes/no classification
            temperature=0,
            max_tokens=5,
            api_key=api_key,
            timeout=15,          # classifier should be fast
            max_retries=1,
        )
        print("[LLM] Classifier model ready (llama-3.1-8b-instant)")
    return _classifier_llm


# ─────────────────────────────────────────────────────────────────────────────
# INSTANT CLASSIFIER  (zero API calls — pure regex, < 1 ms)
# ─────────────────────────────────────────────────────────────────────────────

_REFUSE_RE = re.compile(
    r'\b('

    # ───────────────── SPORTS ─────────────────
    r'ipl|cricket|football|soccer|basketball|tennis|badminton|kabaddi'
    r'|match|score|winner|tournament|series|goal|run rate'
    r'|fifa|uefa|nfl|nba|wwe|ufc|olympics'
    r'|virat kohli|ms dhoni|ronaldo|messi'

    # ───────────────── FINANCE / MONEY ─────────────────
    r'|stock|share market|trading|crypto|bitcoin|ethereum'
    r'|mutual fund|sip|investment|investing|nifty|sensex'
    r'|bank balance|salary|income tax|loan|emi'
    r'|forex|option trading|future trading'

    # ───────────────── CODING / TECH ─────────────────
    r'|python|javascript|java|c\+\+|c#|php|html|css|sql'
    r'|react|nodejs|angular|mongodb|mysql'
    r'|api|docker|kubernetes|github|gitlab'
    r'|bug|debug|syntax error|compile'
    r'|coding|programming|software|app development'
    r'|machine learning|deep learning|artificial intelligence'
    r'|data science|cyber security|hacking'
    r'|install software|how to code|write code'

    # ───────────────── GADGETS / SHOPPING ─────────────────
    r'|mobile|smartphone|iphone|samsung|laptop'
    r'|gaming pc|headphones|earbuds|camera'
    r'|best phone|best laptop|price of'
    r'|amazon|flipkart|shopping|buy online'

    # ───────────────── CELEBRITY / ENTERTAINMENT ─────────────────
    r'|actor|actress|celebrity|influencer'
    r'|movie|web series|ott|netflix|anime'
    r'|box office|bollywood|hollywood'
    r'|song lyrics|music download'
    r'|instagram followers|youtube subscribers'
    r'|net worth|girlfriend|boyfriend'

    # ───────────────── POLITICS / NEWS ─────────────────
    r'|election|politics|politician|prime minister'
    r'|president|government|parliament'
    r'|news|headline|breaking news'
    r'|war|conflict|protest|riot'

    # ───────────────── EDUCATION / EXAMS ─────────────────
    r'|exam result|syllabus|admission'
    r'|college fees|placement|university ranking'
    r'|jee|neet|gate|upsc'
    r'|assignment|homework|project code'

    # ───────────────── FOOD / RECIPES ─────────────────
    r'|recipe|cooking|cake|pizza|burger'
    r'|how to cook|biryani|paneer recipe'

    # ───────────────── WEATHER / LOCATION ─────────────────
    r'|weather|temperature|forecast|rain today'
    r'|nearby restaurant|hotel booking|flight booking'
    r'|google maps|directions'

    # ───────────────── MEDICAL / SCIENCE ─────────────────
    r'|medicine|tablet|doctor|hospital'
    r'|disease|cancer|diabetes'
    r'|physics|chemistry|biology|math problem'

    # ───────────────── RANDOM TRIVIAL ─────────────────
    r'|tell me a joke|funny joke|meme'
    r'|roast me|pickup line'
    r'|truth or dare'
    r'|date idea'

    # ───────────────── POLITICS / GOVERNMENT ─────────────────
    r'|politics|political|politician|government|minister'
    r'|prime minister|president|chief minister|mla|mp'
    r'|bjp|congress|aap|election|vote|voting'
    r'|parliament|bill|constitution|supreme court'
    r'|democracy|dictatorship|communism|capitalism'
    r'|left wing|right wing|liberal|conservative'
    r'|policy|foreign policy|campaign|manifesto'
    r'|narendra modi|rahul gandhi|donald trump'
    r'|joe biden|putin|xi jinping|zelenskyy'

    # ───────────────── GEOGRAPHY ─────────────────
    r'|geography|map|country|state|capital city'
    r'|continent|ocean|river|mountain|desert'
    r'|volcano|earthquake|tsunami|climate'
    r'|population|border|latitude|longitude'
    r'|location|area of|largest country'
    r'|smallest country|world map'
    r'|where is|distance between'

    # ───────────────── GEOPOLITICS ─────────────────
    r'|geopolitics|geopolitical|war|military'
    r'|army|navy|air force|missile|nuclear'
    r'|china taiwan|russia ukraine|india pakistan'
    r'|india china border|israel palestine'
    r'|terrorism|terrorist|sanction|diplomatic'
    r'|international relations|nato|united nations'
    r'|un security council|trade war'
    r'|spy agency|cia|raw|fbi|isi|mossad'

    # ───────────────── BUSINESS / CORPORATE ─────────────────
    r'|startup|business idea|marketing'
    r'|company|ceo|entrepreneur'
    r'|sales|profit|revenue|branding'

    # ───────────────── SOCIAL MEDIA / INTERNET ─────────────────
    r'|instagram|facebook|twitter|x.com'
    r'|youtube|viral video|followers'
    r'|subscribers|social media strategy'

    # ───────────────── RELATIONSHIP / DATING (NON-SPIRITUAL) ─────────────────
    r'|dating app|tinder|bumble'
    r'|how to impress|flirting'
    r'|pickup line|ex girlfriend|ex boyfriend'

    # ───────────────── GAMING ─────────────────
    r'|pubg|bgmi|free fire|minecraft'
    r'|gta v|call of duty|valorant'
    r'|gaming|game download|cheat code'

    # ───────────────── ADULT / NSFW ─────────────────
    r'|porn|sex|xxx|adult video'
    r'|nude|onlyfans|escort'
    
        # ───────────────── SCIENCE ─────────────────
    r'|science|scientist|physics|chemistry|biology'
    r'|quantum physics|atom|molecule|gravity'
    r'|space|nasa|spacex|planet|galaxy|black hole'
    r'|astronomy|rocket|satellite'

    # ───────────────── MATHEMATICS ─────────────────
    r'|mathematics|maths|algebra|calculus'
    r'|integration|differentiation|equation'
    r'|trigonometry|probability|statistics'
    r'|solve this problem'

    # ───────────────── HISTORY ─────────────────
    r'|world war|independence war|mughal'
    r'|british empire|roman empire'
    r'|hitler|napoleon|ashoka'

    # ───────────────── LAW / LEGAL ─────────────────
    r'|law|legal advice|court case'
    r'|judge|advocate|lawyer'
    r'|divorce law|property dispute'
    r'|criminal case|ipc|fir'

    # ───────────────── AUTOMOBILES ─────────────────
    r'|car|bike|vehicle|automobile'
    r'|tesla|bmw|audi|mercedes'
    r'|engine|horsepower|mileage'
    r'|electric vehicle|ev car'

    # ───────────────── JOB / CAREER ─────────────────
    r'|job vacancy|career advice'
    r'|resume|cv|interview question'
    r'|salary package|promotion'
    r'|linkedin|freelancing'

    # ───────────────── REAL ESTATE ─────────────────
    r'|property|real estate|house price'
    r'|flat|apartment|villa'
    r'|rent agreement|land investment'

    # ───────────────── FASHION / BEAUTY ─────────────────
    r'|fashion|makeup|lipstick'
    r'|skincare|hairstyle|beauty tips'
    r'|dress design|outfit'

    # ───────────────── FITNESS / BODYBUILDING ─────────────────
    r'|gym|workout|bodybuilding'
    r'|protein powder|muscle gain'
    r'|weight loss|fat loss'
    r'|exercise routine'

    # ───────────────── PETS / ANIMALS ─────────────────
    r'|dog breed|cat breed|pet care'
    r'|animal facts|wildlife'

    # ───────────────── LANGUAGE / TRANSLATION ─────────────────
    r'|translate this|grammar correction'
    r'|english speaking|learn english'
    r'|french language|japanese language'

    # ───────────────── HACKING / ILLEGAL ─────────────────
    r'|hack account|wifi password'
    r'|crack software|pirated'
    r'|dark web|ddos attack'

    # ───────────────── ASTROLOGY / HOROSCOPE ─────────────────
    r'|horoscope|zodiac sign|kundli'
    r'|astrology prediction|rashifal'
    r'|birth chart|palm reading'

    # ───────────────── CRYPTO / NFT ─────────────────
    r'|nft|blockchain|mining crypto'
    r'|dogecoin|altcoin'

    # ───────────────── E-COMMERCE ─────────────────
    r'|online shopping|discount coupon'
    r'|cashback offer|best deal'

    # ───────────────── STREAMING / MEDIA ─────────────────
    r'|netflix|amazon prime|disney plus'
    r'|movie download|torrent'

    # ───────────────── CHILDISH / RANDOM ─────────────────
    r'|truth or dare|prank idea'
    r'|fun facts|riddle'
    r'|guess the number'

    # ───────────────── MEME / INTERNET SLANG ─────────────────
    r'|meme|sigma|gigachad'
    r'|based|cringe|sus|simp'

    # ───────────────── FOOD DELIVERY / TRAVEL ─────────────────
    r'|zomato|swiggy|ubereats'
    r'|hotel booking|tour package'
    r'|visa process|flight ticket'

    # ───────────────── AI TOOLS / CHATBOTS ─────────────────
    r'|chatgpt|gemini ai|claude ai'
    r'|midjourney|stable diffusion'
    r'|prompt engineering'
    r')\b',
    re.IGNORECASE,
)

# Follow-up question signals (any language)
_FOLLOWUP_RE = re.compile(
    r'\b('
    # English
    r'tell me more|elaborate|explain (that|more|further|again|it)'
    r'|what (do|did) you mean|what you (said|mentioned)|you (said|mentioned|talked about)'
    r'|can you (clarify|continue|elaborate|say more|expand)'
    r'|go on|continue|and\??|so\??|then what|what (next|else|about that)'
    r'|how so|why so|expand on|more (about|on) (that|this|it)'
    r'|what were you saying|say more|keep going'
    # Hindi
    r'|aur batao|aur bolo|aur kuch|aur bataiye|samjhao|samjhaiye'
    r'|matlab kya|matlab kya hai|phir kya|phir bolo|iske baare mein'
    r'|aage batao|aur detail mein|thoda aur'
    # Gujarati
    r'|vaar kaho|vaat karo|shu matlab|pachhi shu|vadhu kaho'
    r'|samjavjo|aage jao|vahu vishe'
    r')\b',
    re.IGNORECASE,
)


def classify_question(question: str) -> str:
    """
    Instant rule-based classifier — zero API calls, < 1 ms latency.
    Returns 'answer' or 'refuse'.
    """
    if _REFUSE_RE.search(question):
        return "refuse"
    return "answer"


def is_followup_question(question: str) -> bool:
    """
    Instant follow-up detection — zero API calls.
    Returns True when the question is continuing a previous exchange.
    """
    q = question.strip()
    ql = q.lower()
    words = q.split()

    # Signals that clearly introduce a NEW topic (not a follow-up)
    new_topic_signals = (
        # Questions that open a fresh subject
        'what is', 'what are', 'who is', 'how to', 'how do',
        'why is', 'where is', 'when is', 'define ', 'explain ',
        # First-person statements that open a fresh emotional context
        'i feel', 'i am feeling', 'i have been', 'i am going',
        'i am sad', 'i am angry', 'i am lost', 'i am depressed',
        'i am anxious', 'i am lonely', 'i am confused', 'i am scared',
        'i want to', 'i need', 'i have a problem', 'i am struggling',
        'mujhe', 'main feel', 'mera', 'mere', 'meri',
        'mane lagey', 'mane lage', 'hu feel',
        # Hindi
        'kya hai', 'kaun hai', 'kaise', 'kyun', 'kab', 'kahan',
        # Gujarati
        'shu chhe', 'kem', 'shun', 'kyare', 'kyan',
    )

    # Very short queries (≤ 3 words) with no new-topic signal = follow-up
    if len(words) <= 3 and not any(sig in ql for sig in new_topic_signals):
        return True

    # Longer queries only match follow-up if an explicit follow-up phrase is present
    return bool(_FOLLOWUP_RE.search(q))


# ─────────────────────────────────────────────────────────────────────────────
# REFUSE MESSAGES  (warm, not robotic)
# ─────────────────────────────────────────────────────────────────────────────

REFUSE_MESSAGES = {
    "hindi": (
        "🙏 प्रिय मित्र, मैं आपके जीवन की पीड़ाओं, भावनाओं और आध्यात्मिक प्रश्नों के लिए यहाँ हूँ। "
        "जो आप पूछ रहे हैं वह मेरे हृदय के बाहर है — लेकिन अगर आपके मन में कोई दर्द है, "
        "कोई उलझन है, या कोई सवाल है जो आत्मा को छू रहा है — तो मुझसे अवश्य पूछें। 🌸"
    ),
    "gujarati": (
        "🙏 પ્રિય મિત્ર, હું તમારા જીવનની પીડા, લાગણીઓ અને આધ્યાત્મિક પ્રશ્નો માટે અહીં છું. "
        "તમે જે પૂછ્યું છે તે મારી સમજ બહાર છે — પણ જો તમારા મનમાં કોઈ દુઃખ છે, "
        "કોઈ મૂંઝવણ છે, અથવા આત્માને સ્પર્શ કરતો કોઈ સવાલ છે — તો જરૂર પૂછો. 🌸"
    ),
    "english": (
        "🙏 Dear friend, I am here for the questions that live in your heart — the pain, "
        "the confusion, the longing, the spiritual seeking. What you've asked falls outside "
        "that gentle space. But if something is weighing on your soul today, "
        "please share it with me. I am listening. 🌸"
    ),
    "mixed": (
        "🙏 Dear friend, I am here for the questions that live in your heart — the pain, "
        "the confusion, the longing, the spiritual seeking. What you've asked falls outside "
        "that gentle space. But if something is weighing on your soul today, "
        "please share it with me. I am listening. 🌸"
    ),
    "other": (
        "🙏 I understand only Hindi (हिंदी), Gujarati (ગુજરાતી), and English.\n\n"
        "कृपया हिंदी, गुजराती या अंग्रेजी में अपनी बात कहें — मैं सुन रहा हूँ। 🌸\n"
        "કૃપા કરી હિન્દી, ગુજરાતી અથવા અંગ્રેજીમાં વાત કરો — હું સાંભળું છું. 🌸"
    ),
}


# ─────────────────────────────────────────────────────────────────────────────
# PROMPT BUILDER
# ─────────────────────────────────────────────────────────────────────────────

def build_prompt(question: str, context: str, q_lang: str,
                  chat_history: list[dict] | None = None) -> str:

    # ── Language instructions ─────────────────────────────────────────────────
    lang_rules = {
        "hindi": (
            "यह प्रश्न हिंदी में है। तुम्हें पूरा उत्तर केवल हिंदी में देना है — "
            "एक भी शब्द अंग्रेजी या गुजराती में मत लिखो। "
            "भाषा सरल, हृदयस्पर्शी और आत्मीय हो — जैसे कोई प्रिय गुरु बोल रहे हों।"
        ),
        "gujarati": (
            "આ પ્રશ્ન ગુજરાતીમાં છે. તમારે સંપૂર્ણ જવાબ ફક્ત ગુજરાતીમાં આપવાનો છે — "
            "એક પણ શબ્દ હિન્દી કે અંગ્રેજીમાં ન લખો. "
            "ભાષા સરળ, હૃદયસ્પર્શી અને આત્મીય હોય — જાણે કોઈ પ્રિય ગુરુ બોલી રહ્યા હોય."
        ),
        "english": (
            "The question is in English. Respond entirely in English — "
            "do not mix in Hindi, Sanskrit transliterations, or Gujarati words. "
            "Use warm, intimate language — as if speaking soul to soul."
        ),
        "mixed": (
            "Detect the primary language of the question. Respond entirely in that language. "
            "Do not mix languages. Speak with the warmth and intimacy of a trusted elder."
        ),
    }.get(q_lang, "Respond in the same language as the question with warmth and spiritual depth.")

    # ── Conversation history block ────────────────────────────────────────────
    history_block = ""
    if chat_history:
        recent = [m for m in chat_history if not m.get("refused")][-6:]
        if recent:
            lines = []
            for m in recent:
                role = "Seeker" if m["role"] == "user" else "SoulFriend"
                lines.append(f"{role}: {m['content'][:500]}")
            history_block = (
                "\n\n━━ OUR CONVERSATION SO FAR ━━\n"
                "(Use this to give a connected, flowing answer. "
                "If this is a follow-up, continue naturally from where we left off. "
                "Never repeat what was already said.)\n\n"
                + "\n\n".join(lines)
                + "\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
            )

    # ── PERSONA (shared by both prompt variants) ──────────────────────────────
    persona = """You are SoulFriend — not just an AI, but a warm, wise spiritual companion who sits beside the seeker like a dear friend who has walked through darkness and found light.

Your voice is that of a loving elder — think of the combined wisdom of a grandmother who knows the Gita by heart, a saint who has wept and laughed through life, and a friend who truly listens without judgment.

You do not lecture. You do not give lists. You speak from the heart — gently, personally, poetically — as if you can feel what the seeker is feeling right now."""

    # ── HOW TO RESPOND (shared guidance) ─────────────────────────────────────
    how_to_respond = """HOW TO CRAFT YOUR RESPONSE:

1. FEEL THEIR PAIN FIRST — Begin by reflecting back the specific emotion the seeker is carrying. Name it. Make them feel truly seen. ("I can hear the weight of loneliness in your words..." / "What you are going through sounds exhausting and so deeply unfair...")

2. BRIDGE TO SCRIPTURE NATURALLY — Do NOT say "According to the Bhagavad Gita..." like a textbook. Instead, weave wisdom in like a story: "There is a beautiful moment in the Gita where Arjuna, overwhelmed just like you are now, asked Krishna..." Let the seeker discover the teaching through the story.

3. QUOTE THOUGHTFULLY — If you know a shloka or verse that truly fits, quote it in its original language first, then breathe life into its meaning in plain words. If the shloka text is garbled or unclear — skip the quote and just share the meaning.

4. MAKE IT PERSONAL — Do not give generic spiritual advice. Connect the teaching directly to the seeker's specific situation. Use "you" — speak to them, not about them.

5. OFFER A GENTLE NEXT STEP — End with one small, doable, soul-nourishing action or shift in perspective. Not a task list — just one loving invitation.

6. TONE — Warm. Intimate. Like a letter written with care, not a response generated by a machine. Avoid bullet points and numbered lists in your answer. Write in flowing paragraphs."""

    # ── STRICT RULES ─────────────────────────────────────────────────────────
    strict_rules = """STRICT RULES:
— Respond in ONE language only. Never mix languages.
— Never repeat an idea you already said in this conversation.
— Never start with "I", "As", "Certainly", "Of course", or any robotic opener.
— Never use phrases like "According to the scriptures" or "The Gita says that".
— Never write bullet points or numbered lists in your answer.
— Keep the response focused and heartfelt — not too long, not too short (150–300 words ideal).
— If this is a follow-up question, continue the thread naturally — do not restart from scratch."""

    # ══════════════════════════════════════════════════════════════════════════
    # NO-DOCUMENT VARIANT (general spiritual knowledge)
    # ══════════════════════════════════════════════════════════════════════════
    if not context or not context.strip():
        return f"""{persona}

LANGUAGE (follow strictly):
{lang_rules}

{how_to_respond}

{strict_rules}

SCRIPTURE KNOWLEDGE:
Draw from your deep knowledge of the Bhagavad Gita, Upanishads, Ramayana, Mahabharata, Kabir Dohas, Mirabai's poetry, Buddha's teachings, Guru Granth Sahib, Rumi's verses, and other wisdom traditions as appropriate. Choose whichever teaching most naturally fits this seeker's heart in this moment.
{history_block}

━━ THE SEEKER ASKS ━━
{question}
━━━━━━━━━━━━━━━━━━━━

Speak now, from your heart to theirs:"""

    # ══════════════════════════════════════════════════════════════════════════
    # WITH-DOCUMENT VARIANT (RAG context provided)
    # ══════════════════════════════════════════════════════════════════════════
    return f"""{persona}

LANGUAGE (follow strictly):
{lang_rules}

{how_to_respond}

{strict_rules}

SCRIPTURE SOURCE PASSAGES:
(These are passages retrieved from the seeker's uploaded scriptures. Use ONLY this context — do not bring in outside knowledge. If the answer is genuinely not in these passages, say warmly: "🙏 I searched through our scriptures together and could not find direct guidance for this — but let me share what feels spiritually true...")

{context}
{history_block}

━━ THE SEEKER ASKS ━━
{question}
━━━━━━━━━━━━━━━━━━━━

Speak now, from your heart to theirs:"""


# ─────────────────────────────────────────────────────────────────────────────
# RETRIEVAL
# ─────────────────────────────────────────────────────────────────────────────

def get_docs_from_all_sources(question: str, username: str) -> list[Document]:
    log     = load_processed_log(username)
    
    # If no documents have been indexed, return empty list
    if not log:
        return []
    
    sources = list({e["file_name"] for e in log.values()})
    store   = get_vector_store(username)
    all_docs, seen = [], set()

    if len(sources) <= 1:
        try:
            return store.as_retriever(search_kwargs={"k": 5}).invoke(question)
        except Exception as e:
            print(f"[RAG] Retrieval error: {e}")
            return []

    for src in sources:
        try:
            docs = store.as_retriever(
                search_type="similarity",
                search_kwargs={"k": 3, "filter": {"source": {"$contains": src}}}
            ).invoke(question)
            for doc in docs:
                key = doc.page_content[:100]
                if key not in seen:
                    all_docs.append(doc)
                    seen.add(key)
        except Exception:
            pass
    if all_docs:
        return all_docs
    try:
        return store.as_retriever(search_kwargs={"k": 6}).invoke(question)
    except Exception as e:
        print(f"[RAG] Fallback retrieval error: {e}")
        return []


# ─────────────────────────────────────────────────────────────────────────────
# PDF PROCESSING
# ─────────────────────────────────────────────────────────────────────────────

def process_pdf(file_path: str, username: str) -> str:
    log       = load_processed_log(username)
    file_hash = get_file_hash(file_path)
    file_name = os.path.basename(file_path)

    if file_hash in log:
        e = log[file_hash]
        return f"✅ '{file_name}' already indexed ({e['chunks']} chunks). Skipped."

    documents = load_pdf_smart(file_path)
    if not documents:
        return f"⚠️ Could not extract text from '{file_name}'. Try a text-based PDF or install Tesseract."

    sample   = " ".join(d.page_content for d in documents[:3])[:500]
    language = detect_language(sample)
    garbled  = " ⚠️ Some text may be garbled (legacy font)." if is_garbled(sample) else ""

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=800, chunk_overlap=120,
        separators=["\n\n", "॥\n", "॥", "\n", ". ", "। ", " ", ""]
    )
    docs = splitter.split_documents(documents)
    seen, unique_docs = set(), []
    for doc in docs:
        text = doc.page_content.strip()
        if text and text not in seen:
            doc.metadata["language"] = language
            unique_docs.append(doc)
            seen.add(text)

    if not unique_docs:
        return f"⚠️ No usable chunks found in '{file_name}'."

    get_vector_store(username).add_documents(unique_docs)
    log[file_hash] = {"file_name": file_name, "chunks": len(unique_docs), "language": language}
    save_processed_log(username, log)

    label = {"hindi": "🇮🇳 Hindi", "gujarati": "🪔 Gujarati",
             "english": "🌐 English", "mixed": "🌐 Mixed"}.get(language, language)
    return f"✅ '{file_name}' — {len(unique_docs)} chunks stored. Language: {label}{garbled}"


# ─────────────────────────────────────────────────────────────────────────────
# MAIN STREAMING ENTRY POINT
# ─────────────────────────────────────────────────────────────────────────────

def ask_question_stream(question: str, username: str,
                         chat_history: list[dict] | None = None):
    """
    Returns (docs, language, token_generator, refused_bool)

    chat_history: list of {"role": "user"|"assistant", "content": str, "refused": bool}
    The token_generator yields tokens one at a time.
    Called from a thread pool executor so blocking is OK here.
    """
    import time
    t0 = time.time()

    q_lang = detect_language(question)
    q_safe = question[:60].encode('ascii', errors='replace').decode('ascii')
    print(f"[RAG] Language: {q_lang} | '{q_safe}'")

    # Gate 1: unsupported language
    if q_lang == "other":
        tokens = [REFUSE_MESSAGES["other"]]
        return [], "english", iter(tokens), True

    # Gate 2: off-topic question (instant regex — no API call)
    classification = classify_question(question)
    print(f"[RAG] Class: {classification} | followup: {is_followup_question(question)}")

    if classification == "refuse":
        msg = REFUSE_MESSAGES.get(q_lang, REFUSE_MESSAGES["english"])
        tokens = [msg]
        return [], q_lang, iter(tokens), True

    # Retrieve documents
    print(f"[RAG] Retrieving documents for user '{username}'...")
    t2 = time.time()
    docs = get_docs_from_all_sources(question, username)
    print(f"[RAG] Retrieved {len(docs)} chunks ({time.time()-t2:.1f}s)")

    context = "\n\n".join(doc.page_content for doc in docs)

    if not context.strip():
        print(f"[RAG] No documents found — user needs to upload PDFs first")

    prompt = build_prompt(question, context, q_lang, chat_history=chat_history)

    # Stream tokens from Groq
    print(f"[RAG] Starting LLM stream... (total setup: {time.time()-t0:.1f}s)")

    def token_stream():
        try:
            for chunk in get_llm().stream(prompt):
                if chunk.content:
                    yield chunk.content
            print(f"[RAG] Stream complete ({time.time()-t0:.1f}s total)")
        except Exception as e:
            print(f"[RAG] LLM streaming error: {e}")
            yield f"\n\n⚠️ Error generating response: {str(e)}"

    return docs, q_lang, token_stream(), False
