"""Copy a stopped Folio library to a new directory, including originals."""
import argparse
import os
import shutil
import sqlite3
from pathlib import Path


def copy_library(source, destination):
    source, destination = source.resolve(), destination.resolve()
    if destination.exists() or destination.is_relative_to(source):
        raise ValueError("Choose a new directory outside the source library.")
    if not (source / "study.sqlite").is_file():
        raise ValueError("Missing Folio database.")
    with sqlite3.connect((source / "study.sqlite").as_uri() + "?mode=ro", uri=True) as db:
        if db.execute("pragma quick_check").fetchone()[0] != "ok":
            raise ValueError("Database integrity check failed.")
        db.execute("select id from books limit 1")
    db.close()
    shutil.copytree(source, destination, ignore=shutil.ignore_patterns("study.sqlite-shm"))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--from-folder", type=Path, default=Path(os.getenv("FOLIO_DATA", Path(__file__).parent / ".study")))
    args = parser.parse_args()
    copy_library(args.from_folder, args.destination)
    print("Library copied to", args.destination.resolve())
