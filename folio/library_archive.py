"""Versioned local library snapshots. Never execute SQL from a backup."""
import base64
import json
import re
import shutil
import tempfile
import zipfile
from pathlib import Path

from fastapi import HTTPException

TABLES = ("books", "sources", "pages", "chunks", "entries", "desk",
          "review_plans", "review_cards", "review_log")
ASSET = re.compile(r"original\.(?:pdf|ppt|pptx)|[0-9]+-[0-9]+\.png")
MAX_SIZE = 1024 * 1024 * 1024


def init(c):
    c.execute("create table if not exists library_version (revision text not null)")
    c.execute("insert into library_version select hex(randomblob(16)) where not exists(select 1 from library_version)")
    for table in TABLES:
        for event in ("insert", "update", "delete"):
            c.execute(f"""create trigger if not exists version_{table}_{event}
                after {event} on {table} begin
                update library_version set revision=hex(randomblob(16)); end""")


def revision(c):
    return c.execute("select revision from library_version").fetchone()[0]


def source_id(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-f]{32}", value):
        raise ValueError("Invalid source ID")
    return value


def export(c, root: Path, path: Path):
    c.execute("begin")
    version = revision(c)
    with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_STORED) as archive:
        data = {}
        for table in TABLES:
            rows = [dict(row) for row in c.execute(f"select * from {table} order by rowid")]
            if table == "chunks":
                for row in rows:
                    row["vec"] = base64.b64encode(row["vec"]).decode("ascii")
            data[table] = rows
        for source in data["sources"]:
            folder = root / source_id(source["id"])
            if folder.is_symlink() or not any(folder.glob("original.*")):
                raise ValueError("An original document is unavailable")
            for asset in folder.iterdir():
                if ASSET.fullmatch(asset.name) and asset.is_file() and not asset.is_symlink():
                    archive.write(asset, folder.name + "/" + asset.name)
        archive.writestr("desktop.json", json.dumps({"version": 1, "tables": data}))
    if path.stat().st_size > MAX_SIZE:
        raise HTTPException(413, "This library exceeds the 1 GB Drive backup limit.")
    return version


def restore(c, root: Path, stream, expected: str):
    created = []
    try:
        with tempfile.TemporaryDirectory(dir=root) as temp, zipfile.ZipFile(stream) as archive:
            info = archive.infolist()
            if sum(i.file_size for i in info) > MAX_SIZE or len(info) > 50000:
                raise ValueError("Archive too large")
            meta = json.loads(archive.read("desktop.json"))
            data = meta["tables"]
            if meta["version"] != 1 or set(data) != set(TABLES):
                raise ValueError("Incompatible library")
            sources = {source_id(row["id"]) for row in data["sources"]}
            originals = set()
            for item in info:
                if item.filename == "desktop.json":
                    continue
                sid, name = item.filename.split("/", 1)
                if sid not in sources or not ASSET.fullmatch(name):
                    raise ValueError("Unexpected asset")
                if name.startswith("original."):
                    if sid in originals:
                        raise ValueError("Duplicate original")
                    originals.add(sid)
                folder = Path(temp) / sid
                folder.mkdir(exist_ok=True)
                with archive.open(item) as src, (folder / name).open("xb") as dst:
                    shutil.copyfileobj(src, dst)
            if sources != originals:
                raise ValueError("Missing original")
            for row in data["chunks"]:
                row["vec"] = base64.b64decode(row["vec"], validate=True)
                if len(row["vec"]) != 384 * 4:
                    raise ValueError("Incompatible index")
            c.execute("begin immediate")
            if revision(c) != expected:
                raise HTTPException(409, "Local work changed during restore. Try again.")
            c.execute("delete from books")
            for table in TABLES:
                columns = [row[1] for row in c.execute(f"pragma table_info({table})")]
                query = f"insert into {table} values ({','.join('?' for _ in columns)})"
                c.executemany(query, ([row[key] for key in columns] for row in data[table]))
            for sid in sources:
                dest = root / sid
                folder = Path(temp) / sid
                if dest.exists():
                    # Source IDs are immutable. Never overwrite files on disk.
                    if dest.is_symlink() or any((dest / f.name).is_symlink() or
                                               (dest / f.name).read_bytes() != f.read_bytes()
                                               for f in folder.iterdir()):
                        raise ValueError("Source conflict")
                else:
                    folder.rename(dest)
                    created.append(dest)
            c.execute("update library_version set revision=hex(randomblob(16))")
            result = revision(c)
            c.commit()
            return result
    except Exception as exc:
        c.rollback()
        for folder in created:
            shutil.rmtree(folder, ignore_errors=True)
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(400, "Could not restore this Folio desktop backup. The library was left unchanged.") from exc
