"""Reads the source: texts, icons, error codes, events. Nothing is started."""
import glob, re
from lib import *
read = lambda *p: "\n".join(open(f, encoding="utf-8").read() for x in p for f in sorted(glob.glob(os.path.join(ROOT, x), recursive=True)))
cs = read("backend/src/Sova.Api/*.cs"); i18n = read("frontend/src/i18n.ts"); ts = "\n".join(open(f, encoding="utf-8").read() for f in glob.glob(os.path.join(ROOT, "frontend/src/**/*.ts*"), recursive=True) if not f.endswith("i18n.ts")); css = read("frontend/src/styles.css"); icons = read("frontend/src/icons.tsx")
with section("texts"):
    pairs = re.findall(r'(?:^|[\s,{])(?:"([\w.]+)"|(\w+)): "((?:[^"\\]|\\.)*)"', i18n); T = {a or b: v for a, b, v in pairs}
    check("the texts are read", len(T) > 300, len(T))
    dup = {k for k in T if sum((a or b) == k for a, b, _ in pairs) > 1}; same("no text is there twice", sorted(dup), [])
    used = set(re.findall(r'\bt\(\s*"([\w.]+)"', ts)) | {x for m in re.findall(r'\bt\(([^()]*\?[^()]*)\)', ts) for x in re.findall(r'[?:]\s*"([\w.]+)"', m)}
    same("every text the pages ask for exists", sorted(k for k in used if k not in T), [])
    dyn = tuple(set(re.findall(r'`([\w.]+\.)\$\{', ts))); free = sorted(k for k in T if k not in used and not k.startswith(dyn) and not re.search(rf'["`]{re.escape(k)}["`]', ts)); same("no text is left over", free, [])
    same("no text is empty or has spaces around it", [k for k, v in T.items() if not v.strip() or v != v.strip()], [])
    params = {k: set(re.findall(r"\{(\w+)\}", v)) for k, v in T.items()}; bad = []
    for k, a in re.findall(r'\bt\("([\w.]+)",\s*\{([^{}]*)\}\)', ts):
        have = set(re.findall(r'(?:^|,)\s*(\w+)\s*(?=[:,]|$)', a))
        if params.get(k) and not params[k] <= have and "..." not in a: bad.append(f"{k}: {sorted(params[k] - have)}")
    same("every text gets the values it has places for", bad, [])
    eng = [k for k, v in T.items() if re.search(r"\b(the|and|with|drawing|order|zone|error|please|cannot|save|delete|loading)\b", re.sub(r"\{\w+\}|Delete izbriše", "", v), re.I)]; same("no English text is left on the screen", eng, [])
with section("errors and events"):
    codes = set(re.findall(r'new Refused\(\s*"(\w+)"', cs)) | set(re.findall(r'\?\s*"(\w+)"\s*:\s*"(\w+)"', "")) | {"noEzdxf", "unreadable", "badRequest", "database"}
    same("every error of the server has a text", sorted(c for c in codes if f"e.{c}" not in T), [])
    acts = re.findall(r'"([a-z]+\.[a-z]+)" =>', cs.split("Func<Act, Task> f = act switch")[1].split("};")[0]); logs = re.findall(r'Log\(c, who, "([\w.]+)"', cs)
    same("every action has a text for the history", sorted(a for a in {*acts, *logs, "undo"} if f"ev.{a}" not in T), [])
    sent = set(re.findall(r'"((?:hall|zone|person|item|stage|order|parts|part|drawing|advice)\.[a-z]+)"', ts)); same("the pages send only actions the server knows", sorted(x for x in sent if x not in acts and f"ev.{x}" not in T), [])
    same("every action can be done from the pages", sorted(a for a in acts if not re.search(rf'"{re.escape(a)}"', ts) and not (a.startswith("advice.") and "advice." in ts)), [])
with section("icons and styles"):
    names = set(re.findall(r'\b(\w+): "[Mm][\d.-]', icons)); used = set(re.findall(r'<Icon n="(\w+)"', ts)); same("every icon exists", sorted(used - names), [])
    db = read("backend/src/Sova.Api/Data/*.sql"); kinds = set(re.findall(r"\('(\w+)', '[^']+', '(\w+)', \d+, (?:true|false)", db)); same("every stage starts with an icon that exists", sorted(i for _, i in kinds if i not in names), [])
    vars_ = set(re.findall(r"var\((--[\w-]+)", css + ts)); have = set(re.findall(r"(--[\w-]+)\s*:", css)) | set(re.findall(r'"(--[\w-]+)"', ts)); same("every color and size used is set", sorted(vars_ - have), [])
with section("the public repository"):
    files = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True).stdout.split("\n"); txt = {f: open(os.path.join(ROOT, f), encoding="utf-8", errors="replace").read() for f in files if f and os.path.isfile(os.path.join(ROOT, f)) and not re.search(r"\.(png|bin|woff2?|ico|jpg|dwg)$|package-lock|/public/", f)}
    same("no address of a real server", [f for f, t in txt.items() if any(not re.fullmatch(r"192\.168\.1\.(10|11|20|50)", x) for x in re.findall(r"\b192\.168\.\d+\.\d+\b|\b10\.\d+\.\d+\.\d+\b", t))], [])
    same("no key in it", [f for f, t in txt.items() if re.search(r"\bsova_[A-Za-z0-9_-]{30,}|\bgh[pous]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9]{30,}", t)], [])
    v = {re.search(p, txt[f]).group(1) for f, p in (("backend/src/Sova.Api/Sova.Api.csproj", r"<Version>(.*?)<"), ("frontend/package.json", r'"version": "(.*?)"'), ("README.md", r"Newest build: (\d+\.\d+\.\d+)"))}; same("one version number everywhere", len(v), 1)
finish()
