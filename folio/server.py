import json
import logging
import os
import shutil
import sqlite3
import time
import tempfile
from starlette.background import BackgroundTask
import uuid
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import documents, retrieval, revision, library_archive

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("FOLIO_DATA", ROOT/".study")).resolve()


def uid():
    return uuid.uuid4().hex


@contextmanager
def db():
    conn = sqlite3.connect(DATA/"study.sqlite", timeout=20)
    conn.row_factory = sqlite3.Row
    conn.execute("pragma foreign_keys=on")
    try:
        with conn:
            yield conn
    finally:
        conn.close()


def init():
    DATA.mkdir(parents=True, exist_ok=True)
    with db() as c:
        c.executescript("""
            pragma journal_mode=wal;
            create table if not exists books(id text primary key,name text, sample integer);
            create table if not exists desk(
              book text references books on delete cascade, name text, value text,
              primary key(book,name));
            create table if not exists sources(
              id text primary key,book text references books on delete cascade,
              name text,count integer,gaps text,preview text);
            create table if not exists pages(
              source text references sources on delete cascade,n integer, title text,
              content text,primary key(source,n));
            create table if not exists chunks(
              source text,n integer,field text,body text,vec blob,
              foreign key(source,n) references pages on delete cascade);
            create index if not exists chunk_page on chunks(source,n);
            create table if not exists entries(
              id text primary key, book text references books on delete cascade,
              kind text, title text, parts text, scope text, mode text, created real);
        """)
        revision.init(c)
        library_archive.init(c)
        # Add labels without changing the IDs of existing citations.
        for table, labels in (("books", ("subject","semester")), ("sources", ("unit",))):
            fields = {r[1] for r in c.execute(f"pragma table_info({table})")}
            for label in labels:
                if label not in fields:
                    c.execute(f"alter table {table} add column {label} text not null default ''")
        c.execute("create table if not exists preferences(name text primary key, value text)")
        saved = c.execute("select value from preferences where name='model'").fetchone()
        if saved and saved[0] in retrieval.models():
            retrieval.select_model(saved[0])
        # Once personal files have been added, treat the starter book as personal.
        c.execute("""update books set sample=0 where sample=1 and exists(
             select 1 from sources s where s.book=books.id and not exists(
               select 1 from entries e where e.book=books.id and e.mode='Illustrated example'
               and instr(e.scope,s.id)>0))""")


@asynccontextmanager
async def lifespan(_):
    init()
    yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)
app.include_router(revision.router)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1","localhost","testserver"])


@app.middleware("http")
async def same_origin(request, call_next):
    origin = request.headers.get("origin")
    if origin and urlsplit(origin).netloc != request.headers.get("host"):
        return Response(status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


def get(c, table, key):
    row = c.execute(f"select * from {table} where id=?", (key,)).fetchone()
    if not row:
        raise HTTPException(404, "This item no longer exists.")
    return row


class Name(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class BookDetails(Name):
    subject: str = Field(default="",max_length=80)
    semester: str = Field(default="",max_length=50)


class Unit(BaseModel):
    unit: str = Field(default="",max_length=80)


class Study(BaseModel):
    marks: int = 0
    sources: list[str] = Field(min_length=1, max_length=300)
    question: str = Field(default="", max_length=1200)


class AnswerReference(BaseModel):
    source: str
    n: int
    field: str
    quote: str = Field(min_length=1, max_length=20000)


class AnswerPoint(BaseModel):
    text: str = Field(min_length=1, max_length=2400)
    ref: AnswerReference


class ModelAnswer(Study):
    provider: str = Field(pattern="^(openai|gemini|claude|ollama)$")
    points: list[AnswerPoint] = Field(min_length=1, max_length=6)


class Passage(BaseModel):
    color: str | None = Field(default=None, pattern="^(yellow|pink|mint|lilac)$")
    offset: int | None = Field(default=None, ge=0)
    source: str
    n: int
    field: str
    quote: str = Field(min_length=1, max_length=5000)


class Note(BaseModel):
    sticky: str | None = Field(default=None, pattern="^(yellow|pink|mint|lilac)$")
    ref: Passage | None = None
    title: str = Field(min_length=1, max_length=160)
    text: str = Field(default="", max_length=80000)
    entry: str = ""


@app.get("/api/archive/revision")
def archive_revision():
    with db() as c:
        return {"revision": library_archive.revision(c)}


@app.get("/api/archive")
def archive_download():
    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp:
        path = Path(tmp.name)
    try:
        with db() as c:
            version = library_archive.export(c, DATA, path)
        return FileResponse(path, media_type="application/zip", headers={"X-Folio-Revision": version},
                            background=BackgroundTask(path.unlink, missing_ok=True))
    except Exception:
        path.unlink(missing_ok=True)
        raise


@app.post("/api/archive")
def archive_restore(expected: str, file: UploadFile):
    with db() as c:
        return {"revision": library_archive.restore(c, DATA, file.file, expected)}


@app.get("/api/books")
def books():
    with db() as c:
        rows = c.execute("""select b.*,
          (select count(*) from sources where book=b.id) as files,
          (select coalesce(sum(count),0) from sources where book=b.id) as pages,
          (select count(*) from entries where book=b.id and kind!='chat') as notes,
          (select max(created) from entries where book=b.id) as updated
          from books b order by b.rowid""")
        return {"books":[dict(b) for b in rows], "ai":retrieval.available(),
                "models":retrieval.models(), "model":retrieval.current_model(),
                "rerank":retrieval.has_reranker()}


@app.put("/api/model")
def change_model(body: Name):
    if body.name not in retrieval.models():
        raise HTTPException(400,"Choose a locally installed model.")
    try:
        retrieval.select_model(body.name, verify=True)
    except Exception as exc:
        raise HTTPException(422,"Could not load this GGUF. Check compatibility and available memory.") from exc
    with db() as c:
        c.execute("insert or replace into preferences values ('model',?)",(body.name,))


@app.patch("/api/sources/{sid}")
def unit(sid: str, body: Unit):
    with db() as c:
        get(c,"sources",sid)
        c.execute("update sources set unit=? where id=?",(body.unit.strip(),sid))


@app.get("/api/sources/{sid}/outline")
def outline(sid: str):
    with db() as c:
        get(c,"sources",sid)
        return [dict(p) for p in c.execute(
            "select n,title from pages where source=? order by n",(sid,))]


@app.post("/api/books")
def create(body: BookDetails):
    key = uid()
    with db() as c:
        c.execute("insert into books(id,name,sample,subject,semester) values (?,?,0,?,?)",
                  (key,body.name.strip() or "Untitled",body.subject.strip(),body.semester.strip()))
    return {"id":key}


@app.patch("/api/books/{bid}")
def rename(bid: str, body: BookDetails):
    with db() as c:
        get(c, "books", bid)
        c.execute("update books set name=?,subject=?,semester=? where id=?",
                  (body.name.strip() or "Untitled",body.subject.strip(),body.semester.strip(),bid))


@app.delete("/api/books/{bid}")
def remove_book(bid: str):
    with db() as c:
        get(c, "books", bid)
        ids = [s[0] for s in c.execute("select id from sources where book=?", (bid,))]
        c.execute("delete from books where id=?", (bid,))
    for sid in ids:
        shutil.rmtree(DATA/sid, ignore_errors=True)


def decode(row):
    return dict(dict(row), parts=json.loads(row["parts"]), scope=json.loads(row["scope"]))


@app.get("/api/books/{bid}/desk")
def get_desk(bid: str):
    with db() as c:
        get(c, "books", bid)
        return {key: json.loads(value) for key, value in c.execute(
            "select name,value from desk where book=?", (bid,))}


@app.put("/api/books/{bid}/desk")
def update_desk(bid: str, body: dict):
    with db() as c:
        get(c, "books", bid)
        for name, value in body.items():
            if name not in ("tasks", "layout") and not name.startswith("reading-"):
                raise HTTPException(400, "Unknown desk item")
            if name.startswith("reading-"):
                validate(c, bid, [name[8:]])
            c.execute("insert or replace into desk values(?,?,?)", (bid,name,json.dumps(value)))
    return {"saved": True}


@app.get("/api/books/{bid}")
def notebook(bid: str):
    with db() as c:
        book = get(c, "books", bid)
        sources = [dict(dict(s), gaps=json.loads(s["gaps"])) for s in
                   c.execute("select * from sources where book=? order by rowid", (bid,))]
        entries = [decode(e) for e in c.execute("select * from entries where book=? order by rowid",(bid,))]
        return dict(dict(book), sources=sources, entries=entries)


def store(c, bid, sid, name, path):
    pages, preview = documents.extract(path)
    vectors = retrieval.chunks(pages)
    gaps = [n for n,p in enumerate(pages,1) if not p["text"] and not p["notes"]]
    get(c, "books", bid)
    total = c.execute("select coalesce(sum(count),0) from sources where book=?", (bid,)).fetchone()[0]
    if total + len(pages) > 2000:
        raise ValueError("This notebook would exceed 2,000 pages. Try a new notebook.")
    c.execute("insert into sources(id,book,name,count,gaps,preview) values (?,?,?,?,?,?)", (sid, bid, name, len(pages), json.dumps(gaps), preview))
    c.executemany("insert into pages values (?,?,?,?)",
                  [(sid,n,p["title"],json.dumps(p)) for n,p in enumerate(pages,1)])
    c.executemany("insert into chunks values (?,?,?,?,?)", [(sid,*v) for v in vectors])
    return gaps


@app.post("/api/books/{bid}/sources")
def upload(bid: str, file: UploadFile):
    with db() as c:
        get(c,"books",bid)
    sid = uid()
    name = Path(file.filename or "").name[:240]
    ext = Path(name).suffix.lower()
    if ext not in {".pdf",".pptx",".ppt"} or not file.size or file.size > 50*1024*1024:
        raise HTTPException(400, "Choose a nonempty PPT, PPTX or PDF up to 50 MB.")
    folder = DATA/sid
    folder.mkdir()
    path = folder/("original"+ext)
    try:
        with path.open("wb") as f:
            shutil.copyfileobj(file.file, f)
        with db() as c:
            gaps = store(c,bid,sid,name,path)
            c.execute("update books set sample=0 where id=?",(bid,))
    except Exception as exc:
        shutil.rmtree(folder, ignore_errors=True)
        if isinstance(exc, HTTPException):
            raise
        logging.exception("Import failed")
        error = str(exc) if isinstance(exc,ValueError) else "Could not read this document. Check its format and password protection."
        raise HTTPException(422,error) from exc
    return {"id":sid, "gaps":gaps if ext==".pdf" else []}


@app.delete("/api/sources/{sid}")
def remove_source(sid: str):
    with db() as c:
        s = get(c,"sources",sid)
        c.execute("delete from desk where book=? and name=?", (s["book"], "reading-"+sid))
        c.execute("delete from entries where book=? and instr(scope,?)>0", (s["book"],sid))
        c.execute("delete from sources where id=?", (sid,))
    shutil.rmtree(DATA/sid, ignore_errors=True)


@app.get("/api/sources/{sid}/original")
def original(sid: str):
    with db() as c:
        s = get(c,"sources",sid)
        return FileResponse(next((DATA/sid).glob("original.*")), filename=s["name"])


class OcrPage(BaseModel):
    n: int = Field(ge=1, le=300)
    text: str = Field(min_length=1, max_length=80000)
    replace: bool = False


@app.post("/api/sources/{sid}/ocr")
def index_ocr(sid: str, body: OcrPage):
    text = body.text.strip()
    with db() as c:
        source = get(c, "sources", sid)
        if source["preview"] != "pdf" or body.n > source["count"] or not text:
            raise HTTPException(400, "Invalid PDF page or OCR text.")
        content = c.execute("select content from pages where source=? and n=?", (sid,body.n)).fetchone()[0]
        page = json.loads(content)
        if page["text"].strip() and not body.replace:
            raise HTTPException(409, "Page already has text.")
        page.update(text=text, title=text.splitlines()[0][:120], ocr=True)
        chunks = retrieval.chunks([page])
        updated = c.execute("update pages set title=?,content=? where source=? and n=? and content=?",
                            (page["title"],json.dumps(page),sid,body.n,content))
        if not updated.rowcount:
            raise HTTPException(409, "Page changed during recognition.")
        c.execute("delete from chunks where source=? and n=?", (sid, body.n))
        c.executemany("insert into chunks values (?,?,?,?,?)",
                      [(sid, body.n, *row[1:]) for row in chunks])
        gaps = json.loads(get(c, "sources", sid)["gaps"])
        c.execute("update sources set gaps=? where id=?", (json.dumps([n for n in gaps if n != body.n]),sid))
    return {"saved": True}


@app.get("/api/sources/{sid}/pages/{n}")
def page(sid: str,n: int):
    with db() as c:
        p = c.execute("select content from pages where source=? and n=?", (sid,n)).fetchone()
        if not p:
            raise HTTPException(404, "Page not found.")
        return json.loads(p[0])


@app.get("/api/sources/{sid}/image/{asset}")
def image(sid: str, asset: str):
    import re
    with db() as c:
        s = get(c, "sources", sid)
        if s["preview"] == "pdf" and asset.isdecimal() and 1 <= int(asset) <= s["count"]:
            return Response(documents.pdf_image(DATA/sid/"original.pdf", int(asset)),media_type="image/png")
        if re.fullmatch(r"\d+-\d+\.png", asset) and (DATA/sid/asset).is_file():
            return FileResponse(DATA/sid/asset)
        raise HTTPException(404)


def entry(c,bid,kind,title,parts,scope=(),mode="",eid=None):
    key = eid or uid()
    if eid:
        c.execute("delete from entries where id=? and book=? and kind='note'",(eid,bid))
    c.execute("insert into entries values (?,?,?,?,?,?,?,?)",
              (key,bid,kind,title,json.dumps(parts),json.dumps(scope),mode,time.time()))
    return decode(get(c,"entries",key))


def validate(c,bid,scope):
    get(c,"books",bid)
    allowed = {s[0] for s in c.execute("select id from sources where book=?", (bid,))}
    if not set(scope) <= allowed:
        raise HTTPException(409, "Sources changed. Refresh and try again.")


@app.post("/api/books/{bid}/reading")
def reading(bid: str, body: Study):
    with db() as c:
        validate(c, bid, body.sources)
        result = []
        for sid in dict.fromkeys(body.sources):
            for n, content in c.execute("select n,content from pages where source=? order by n", (sid,)):
                page = json.loads(content)
                result.append(dict(source=sid, n=n, title=page["title"], text=page["text"], notes=page.get("notes", "")))
        return result


def study_rows(c, bid, sources):
    return c.execute("""select ch.*,p.title,s.name,s.unit from chunks ch join pages p using(source,n)
                        join sources s on s.id=ch.source where s.book=? and
                        ch.source in (select value from json_each(?)) order by s.rowid,ch.n,ch.rowid""",
                         (bid,json.dumps(sources))).fetchall()

@app.post("/api/books/{bid}/model-answer")
def model_answer(bid: str, body: ModelAnswer):
    with db() as c:
        validate(c, bid, body.sources)
        if not body.question.strip() or body.marks not in (0, 2, 5, 10, 15):
            raise HTTPException(400, "Check your question and marks.")
        if retrieval.unsafe(body.question) or retrieval.subject_query(body.question):
            raise HTTPException(400, "Ask a study question.")
        for point in body.points:
            ref = point.ref
            if retrieval.unsafe(point.text) or retrieval.unsafe(ref.quote) or "://" in point.text:
                raise HTTPException(400, "This answer cannot be included in chat.")
            if ref.source not in body.sources or not c.execute(
                "select 1 from chunks where source=? and n=? and field=? and body=?",
                (ref.source, ref.n, ref.field, ref.quote),
            ).fetchone():
                raise HTTPException(409, "Source passage changed. Ask again.")
        mode = {"openai": "OpenAI", "claude": "Claude", "gemini": "Gemini", "ollama": "Ollama"}[body.provider]
        if body.marks:
            mode += f" · {body.marks} marks"
        parts = [point.model_dump() for point in body.points]
        if retrieval.topic_query(body.question):
            rows = retrieval.safe_rows(study_rows(c, bid, body.sources))
            parts.extend(retrieval.topic_index(body.question, rows))
        return entry(c, bid, "chat", body.question.strip(), parts, body.sources, mode)


@app.post("/api/books/{bid}/study/{action}")
def study(bid: str,action: str,body: Study):
    with db() as c:
        validate(c,bid,body.sources)
        if action in ("chat", "context"):
            if retrieval.unsafe(body.question):
                raise HTTPException(400, "Ask a study question without sensitive information or commands.")
            if retrieval.subject_query(body.question):
                if action == "context":
                    return []
                subject = get(c, "books", bid)["subject"]
                text = ("Subject: " + subject if subject and not retrieval.unsafe(subject)
                        else "No subject is available. Set one in Account → Notebook settings → Edit notebook details.")
                return entry(c, bid, "chat", body.question.strip(), [{"text": text}], body.sources, "Notebook details")
        rows = study_rows(c, bid, body.sources)
        last = c.execute("select title from entries where book=? and kind='chat' and scope=? order by rowid desc limit 1",
                         (bid,json.dumps(body.sources))).fetchone()
    q = body.question.strip()
    if action in ("chat", "context"):
        rows = retrieval.safe_rows(rows)
        if last and retrieval.unsafe(last[0]):
            last = None
    if action == "chat" and q:
        if retrieval.overview_query(q):
            hits = retrieval.overview_rows(q, rows)
            mode = "Source overview"
            index = retrieval.topic_index(q, rows) if retrieval.topic_query(q) else []
            parts = retrieval.overview(hits) + (index or retrieval.summarize(hits))
            if not parts:
                parts = [{"text": "No eligible text found. Check the selected files, extracted text and OCR. Sensitive passages are excluded."}]
        elif body.marks:
            if body.marks not in (2,5,10,15):
                raise HTTPException(400,"Choose 2, 5, 10 or 15 marks.")
            mode,parts = retrieval.exam(q,rows,body.marks)
        else:
            mode,parts = retrieval.respond(q,rows,last[0] if last else "")
        title = q
        if not parts:
            parts = [{"text":"I couldn't find an answer in the selected sources. Try a different term or include more sources."}]
    elif action in ("summary","guide"):
        title = "Source summary" if action == "summary" else "Study guide"
        mode = "Page highlights" if action == "summary" else "Reading notes"
        parts = retrieval.summarize(rows,action)
        if action=="summary":
            overview = retrieval.overview(retrieval.answer_rows("",rows))
            if overview:
                mode = "AI overview and page highlights"
                parts = overview + parts
    elif action == "map":
        title,mode = "Mind map","Semantic topics"
        parts = retrieval.mindmap(rows)
    elif action == "formulas":
        title,mode = "Formula sheet","Equations and context"
        parts = retrieval.formulas(rows)
        if not parts:
            raise HTTPException(422,"No readable equations found. Equations inside pictures need manual review.")
    elif action in ("cards","quiz"):
        title = "Flashcards" if action == "cards" else "Practice quiz"
        parts = retrieval.practice(rows)
        mode = "Fill in the blank"
    elif action in ("search", "context"):
        matches = retrieval.overview_rows(q, rows) if retrieval.overview_query(q) else retrieval.rank(q, rows)
        return [dict(text=r["body"],heading=r["title"],ref=retrieval.cite(r)) for r in matches]
    else:
        raise HTTPException(400,"Choose a study tool or ask a question.")
    if not parts:
        raise HTTPException(422,"There isn't enough readable text for this tool. Select another source.")
    with db() as c:
        validate(c,bid,body.sources)
        return entry(c,bid,action,title,parts,body.sources,mode)


@app.post("/api/books/{bid}/notes")
def save_note(bid: str, body: Note):
    with db() as c:
        get(c,"books",bid)
        if body.ref:
            ref = body.ref
            validate(c, bid, [ref.source])
            row = c.execute("select content from pages where source=? and n=?", (ref.source, ref.n)).fetchone()
            if not row or ref.field not in ("text", "notes") or ref.quote not in json.loads(row[0]).get(ref.field, ""):
                raise HTTPException(400, "Select text from this page.")
            return entry(c, bid, "note", body.title, [{"text": body.text, "ref": ref.model_dump(exclude_none=True)}],
                         [ref.source], "Annotation")
        if body.entry:
            old = decode(get(c,"entries",body.entry))
            if old["book"] != bid:
                raise HTTPException(404)
            if old["kind"] != "note":
                return entry(c,bid,"note",body.title,old["parts"],old["scope"],"Saved answer")
        part = {"text": body.text}
        if body.sticky:
            part["sticky"] = body.sticky
        return entry(c,bid,"note",body.title,[part],eid=body.entry or None)


@app.delete("/api/entries/{eid}")
def delete_entry(eid:str):
    with db() as c:
        c.execute("delete from entries where id=?", (eid,))


if (ROOT/"dist").exists():
    app.mount("/",StaticFiles(directory=ROOT/"dist",html=True),name="web")

