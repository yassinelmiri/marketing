#!/usr/bin/env python3
"""Local asynchronous scraping agent. Data is stored only in SQLite on this computer."""
from __future__ import annotations
import json, os, re, sqlite3, threading, time, uuid, ipaddress, socket
from collections import deque
from datetime import datetime, timezone
from html.parser import HTMLParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen
from urllib.robotparser import RobotFileParser

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.environ.get("SCRAPING_DB_PATH", os.path.join(BASE_DIR, "data", "scraping.sqlite3"))
HOST = "127.0.0.1"
PORT = int(os.environ.get("SCRAPING_AGENT_PORT", "8765"))
ALLOWED_ORIGINS = set(x.strip() for x in os.environ.get("SCRAPING_ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if x.strip())
USER_AGENT = "AnntelMarketingLocalResearchBot/1.0 (+user-initiated public business data collection)"
EMAIL_RE = re.compile(r"(?i)(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE_RE = re.compile(r"(?<!\w)(?:\+?\d[\d .()/-]{6,}\d)(?!\w)")
EMAIL_BLACKLIST = (".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".css", ".js")
queue = deque()
queue_lock = threading.Lock()
db_lock = threading.RLock()
cancelled = set()

def now():
    return datetime.now(timezone.utc).isoformat()

def connect():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    db = sqlite3.connect(DB_PATH, timeout=30, check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    return db

def init_db():
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, mode TEXT NOT NULL, status TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0, found INTEGER NOT NULL DEFAULT 0, query TEXT, payload TEXT NOT NULL, error TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY AUTOINCREMENT, fingerprint TEXT UNIQUE NOT NULL, name TEXT, company TEXT, email TEXT, phone TEXT, website TEXT, address TEXT, source TEXT, job_id TEXT, created_at TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS records_email_idx ON records(email);
        CREATE INDEX IF NOT EXISTS records_phone_idx ON records(phone);
        CREATE INDEX IF NOT EXISTS jobs_created_idx ON jobs(created_at DESC);
        """)
        db.execute("UPDATE jobs SET status='queued', updated_at=? WHERE status='running'", (now(),))
        for row in db.execute("SELECT id FROM jobs WHERE status='queued' ORDER BY created_at").fetchall():
            queue.append(row["id"])

def update_job(job_id, **values):
    if not values: return
    values["updated_at"] = now()
    columns = ", ".join(k + "=?" for k in values)
    with db_lock, connect() as db:
        db.execute("UPDATE jobs SET " + columns + " WHERE id=?", (*values.values(), job_id))

def get_job(job_id):
    with connect() as db:
        row = db.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
    return dict(row) if row else None

def safe_url(url):
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname: return False
    host = parsed.hostname.lower()
    if host in ("localhost", "localhost.localdomain"): return False
    try:
        addresses = socket.getaddrinfo(host, None)
        if any(ipaddress.ip_address(item[4][0]).is_private or ipaddress.ip_address(item[4][0]).is_loopback or ipaddress.ip_address(item[4][0]).is_link_local for item in addresses): return False
    except Exception: return False
    return True

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(); self.title = False; self.title_text = []; self.links = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag.lower() == "title": self.title = True
        if tag.lower() == "a" and attrs.get("href"): self.links.append(attrs["href"])
    def handle_endtag(self, tag):
        if tag.lower() == "title": self.title = False
    def handle_data(self, data):
        if self.title: self.title_text.append(data.strip())

def fetch_page(url):
    if not safe_url(url): raise ValueError("URL refusée : seuls les sites publics HTTP(S) sont autorisés.")
    parsed = urlparse(url); robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    try:
        robot = RobotFileParser(); robot.set_url(robots_url); robot.read()
        if not robot.can_fetch(USER_AGENT, url): return None, None, []
    except Exception:
        pass
    req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"})
    with urlopen(req, timeout=15) as response:
        content_type = response.headers.get("Content-Type", "")
        if "text/html" not in content_type and "application/xhtml+xml" not in content_type: return None, None, []
        raw = response.read(2_000_000)
        charset = response.headers.get_content_charset() or "utf-8"
    html = raw.decode(charset, errors="replace")
    parser = PageParser(); parser.feed(html)
    text = re.sub(r"<[^>]+>", " ", html)
    text = re.sub(r"\s+", " ", text)
    return text, " ".join(parser.title_text).strip(), [urljoin(url, x) for x in parser.links]

def save_record(job_id, **record):
    clean = {k: (str(v).strip() if v else None) for k,v in record.items()}
    identity = "|".join((clean.get("email") or "", clean.get("phone") or "", clean.get("website") or "", clean.get("source") or ""))
    if not identity.strip("|"): identity = (clean.get("name") or clean.get("company") or "") + "|" + (clean.get("address") or "")
    fingerprint = __import__("hashlib").sha256(identity.lower().encode()).hexdigest()
    with db_lock, connect() as db:
        cur = db.execute("""INSERT OR IGNORE INTO records(fingerprint,name,company,email,phone,website,address,source,job_id,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)""",
          (fingerprint, clean.get("name"), clean.get("company"), clean.get("email"), clean.get("phone"), clean.get("website"), clean.get("address"), clean.get("source"), job_id, now()))
        return cur.rowcount > 0

def extract_from_url(job_id, url, fields, found):
    text, title, links = fetch_page(url)
    if text is None: return links
    emails = set(EMAIL_RE.findall(text)) if fields.get("emails", True) else set()
    emails = {e for e in emails if not e.lower().endswith(EMAIL_BLACKLIST)}
    phones = set(PHONE_RE.findall(text)) if fields.get("phones", True) else set()
    if emails or phones or fields.get("websites", False):
        save_record(job_id, name=title, company=title, email="; ".join(sorted(emails)) or None, phone="; ".join(sorted(phones)) or None, website=url, source=url)
        found[0] += 1
    return links

def run_website(job_id, payload):
    seeds = payload.get("urls") or []
    if not seeds and payload.get("keywords"):
        raise ValueError("Pour le mode sites web, ajoutez au moins une URL de départ.")
    max_pages = max(1, min(500, int(payload.get("max_pages", 30))))
    fields = payload.get("fields") or {}
    pending = deque(seeds); visited = set(); found = [0]
    while pending and len(visited) < max_pages:
        if job_id in cancelled: raise InterruptedError("Tâche annulée.")
        url = pending.popleft()
        if url in visited: continue
        visited.add(url)
        try:
            links = extract_from_url(job_id, url, fields, found)
            base = urlparse(url).netloc
            for link in links:
                if urlparse(link).netloc == base and link not in visited and len(pending) < max_pages: pending.append(link)
        except Exception as exc:
            print(f"[scraping] {url}: {exc}", flush=True)
        update_job(job_id, progress=min(99, int(len(visited) / max_pages * 100)), found=found[0])
    return found[0]

def run_maps(job_id, payload):
    key = os.environ.get("GOOGLE_PLACES_API_KEY")
    if not key: raise ValueError("Configurez GOOGLE_PLACES_API_KEY dans l’environnement de l’agent pour utiliser Google Places.")
    query = " ".join(x for x in [payload.get("sector"), payload.get("keywords"), payload.get("city"), payload.get("country")] if x)
    if not query.strip(): raise ValueError("Indiquez un secteur et une zone géographique.")
    body = json.dumps({"textQuery": query, "pageSize": min(20, max(1, int(payload.get("max_pages", 20))))}).encode()
    req = Request("https://places.googleapis.com/v1/places:searchText", data=body, headers={"Content-Type":"application/json","X-Goog-Api-Key":key,"X-Goog-FieldMask":"places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.websiteUri,places.businessStatus"})
    with urlopen(req, timeout=25) as response: data = json.loads(response.read().decode())
    places = data.get("places", [])
    fields = payload.get("fields") or {"emails": True, "phones": True}
    found = [0]
    for index, place in enumerate(places):
        if job_id in cancelled: raise InterruptedError("Tâche annulée.")
        website = place.get("websiteUri")
        name = (place.get("displayName") or {}).get("text")
        save_record(job_id, name=name, company=name, phone=place.get("nationalPhoneNumber"), website=website, address=place.get("formattedAddress"), source="Google Places API")
        found[0] += 1
        if website and (fields.get("emails") or fields.get("phones")):
            try:
                extract_from_url(job_id, website, fields, found)
            except Exception as exc:
                print(f"[scraping] {website}: {exc}", flush=True)
        update_job(job_id, progress=int((index+1)/max(1,len(places))*100), found=found[0])
    return found[0]

def worker():
    while True:
        with queue_lock:
            job_id = queue.popleft() if queue else None
        if not job_id:
            time.sleep(.4); continue
        job = get_job(job_id)
        if not job or job["status"] != "queued": continue
        update_job(job_id, status="running", progress=0, error=None)
        try:
            payload = json.loads(job["payload"])
            if job["mode"] in ("email", "phone", "website"):
                if job["mode"] in ("email", "phone") and not payload.get("urls"):
                    raise ValueError("Ajoutez des URLs de sites publics à analyser. La découverte automatique de domaines n’est pas activée.")
                if job["mode"] == "email": payload["fields"] = {"emails": True, "phones": False, "websites": False}
                if job["mode"] == "phone": payload["fields"] = {"emails": False, "phones": True, "websites": False}
                count = run_website(job_id, payload)
            elif job["mode"] == "maps": count = run_maps(job_id, payload)
            else: raise ValueError("Mode de scraping inconnu.")
            update_job(job_id, status="completed", progress=100, found=count)
        except InterruptedError as exc:
            update_job(job_id, status="failed", error=str(exc))
        except Exception as exc:
            update_job(job_id, status="failed", error=str(exc))
        finally:
            cancelled.discard(job_id)

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args): print("[agent] " + fmt % args, flush=True)
    def cors(self):
        origin = self.headers.get("Origin", "")
        if origin in ALLOWED_ORIGINS:
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        if self.headers.get("Access-Control-Request-Private-Network") == "true": self.send_header("Access-Control-Allow-Private-Network", "true")
    def respond(self, status, data):
        raw = json.dumps(data).encode()
        self.send_response(status); self.send_header("Content-Type","application/json; charset=utf-8"); self.send_header("Content-Length",str(len(raw))); self.cors(); self.end_headers(); self.wfile.write(raw)
    def do_OPTIONS(self): self.send_response(204); self.cors(); self.end_headers()
    def do_GET(self):
        path = urlparse(self.path)
        if path.path == "/health": return self.respond(200, {"ok":True,"storage":"sqlite","database":os.path.basename(DB_PATH),"database_path":os.path.abspath(DB_PATH)})
        if path.path == "/jobs":
            with connect() as db: rows = db.execute("SELECT id,mode,status,progress,found,query,error,created_at FROM jobs ORDER BY created_at DESC LIMIT 100").fetchall()
            return self.respond(200, {"jobs":[dict(r) for r in rows]})
        if path.path == "/stats":
            with connect() as db:
                total = db.execute("SELECT COUNT(*) n FROM records").fetchone()["n"]
                emails = db.execute("SELECT COUNT(*) n FROM records WHERE email IS NOT NULL AND email!=''").fetchone()["n"]
                phones = db.execute("SELECT COUNT(*) n FROM records WHERE phone IS NOT NULL AND phone!=''").fetchone()["n"]
                companies = db.execute("SELECT COUNT(*) n FROM records WHERE company IS NOT NULL AND company!=''").fetchone()["n"]
                counts = {r["status"]:r["n"] for r in db.execute("SELECT status,COUNT(*) n FROM jobs GROUP BY status")}
                jobs = sum(counts.values())
            return self.respond(200, {"total":total,"emails":emails,"phones":phones,"companies":companies,"jobs":jobs,"running":counts.get("running",0),"queued":counts.get("queued",0),"completed":counts.get("completed",0),"failed":counts.get("failed",0)})
        if path.path == "/records":
            from urllib.parse import parse_qs
            params = parse_qs(path.query)
            try:
                limit = min(1000, max(1, int(params.get("limit", ["50"])[0])))
                offset = max(0, int(params.get("offset", ["0"])[0]))
            except (TypeError, ValueError):
                return self.respond(400, {"error": "Pagination invalide."})
            query = (params.get("q", [""])[0] or "").strip()[:120].lower()
            record_type = (params.get("type", ["all"])[0] or "all").lower()
            if record_type not in ("all", "email", "phone", "company"):
                return self.respond(400, {"error": "Filtre invalide."})
            where = []
            values = []
            if query:
                where.append("(lower(coalesce(name,'')) || ' ' || lower(coalesce(company,'')) || ' ' || lower(coalesce(email,'')) || ' ' || lower(coalesce(phone,'')) || ' ' || lower(coalesce(website,'')) || ' ' || lower(coalesce(address,'')) || ' ' || lower(coalesce(source,''))) LIKE ?")
                values.append("%" + query + "%")
            if record_type == "email":
                where.append("email IS NOT NULL AND email != ''")
            elif record_type == "phone":
                where.append("phone IS NOT NULL AND phone != ''")
            elif record_type == "company":
                where.append("(company IS NOT NULL AND company != '') OR (name IS NOT NULL AND name != '')")
            clause = (" WHERE " + " AND ".join("(" + item + ")" for item in where)) if where else ""
            with connect() as db:
                total = db.execute("SELECT COUNT(*) n FROM records" + clause, values).fetchone()["n"]
                rows = db.execute("SELECT id,name,company,email,phone,website,address,source,created_at FROM records" + clause + " ORDER BY id DESC LIMIT ? OFFSET ?", (*values, limit, offset)).fetchall()
            return self.respond(200, {"records": [dict(r) for r in rows], "total": total, "limit": limit, "offset": offset})
        return self.respond(404, {"error":"Route introuvable."})
    def do_POST(self):
        path = urlparse(self.path).path
        if path == "/jobs":
            try: payload = json.loads(self.rfile.read(int(self.headers.get("Content-Length","0"))))
            except Exception: return self.respond(400, {"error":"JSON invalide."})
            mode = payload.get("mode")
            if mode not in ("email","phone","website","maps"): return self.respond(400, {"error":"Mode invalide."})
            job_id = str(uuid.uuid4()); query = " · ".join(str(payload.get(k,"")) for k in ("sector","city","country","keywords") if payload.get(k))
            with connect() as db:
                db.execute("INSERT INTO jobs(id,mode,status,progress,found,query,payload,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)", (job_id,mode,"queued",0,0,query,json.dumps(payload),now(),now()))
            with queue_lock: queue.append(job_id)
            return self.respond(202, {"id":job_id,"status":"queued"})
        if path.startswith("/jobs/") and path.endswith("/cancel"):
            job_id = path.split("/")[2]; job = get_job(job_id)
            if not job: return self.respond(404, {"error":"Tâche introuvable."})
            cancelled.add(job_id); update_job(job_id,status="failed",error="Tâche annulée.")
            return self.respond(200, {"ok":True})
        return self.respond(404, {"error":"Route introuvable."})

if __name__ == "__main__":
    init_db()
    for _ in range(2): threading.Thread(target=worker, daemon=True).start()
    print(f"Scraping local agent listening on http://{HOST}:{PORT} | SQLite: {DB_PATH}", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
