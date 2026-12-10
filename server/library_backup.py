"""Stream private library backups to a new directory; restore into an empty library."""

import argparse
import hashlib
import os
import re
import shutil
import sqlite3
import tempfile
from contextlib import closing
from pathlib import Path

from bulk_api import open_library, directory
from bulk_store import connection, initialize


def file_hash(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def copy_snapshot(source, dest, restoring):
    uri = (source / "library.sqlite").resolve().as_uri() + "?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as src, connection(dest) as dst:
        src.execute("PRAGMA trusted_schema=OFF")
        schema = "SELECT name,type,sql FROM sqlite_master ORDER BY name"
        if src.execute(schema).fetchall() != [tuple(r) for r in dst.execute(schema)]:
            raise ValueError("Unsupported library schema")
        if src.execute("PRAGMA quick_check").fetchone()[0] != "ok":
            raise ValueError("Damaged library")
        src.backup(dst, pages=256)
        for doc, size in dst.execute("SELECT DISTINCT doc,size FROM jobs"):
            if not isinstance(doc, str) or not re.fullmatch("[0-9a-f]{64}", doc):
                raise ValueError("Invalid source identity")
            original = source / doc
            if original.is_symlink() or original.stat().st_size != size:
                raise ValueError("Invalid source document")
            shutil.copyfile(original, dest / doc)
            if file_hash(dest / doc) != doc:
                raise ValueError("Document checksum mismatch")
        if restoring:
            dst.execute(
                "UPDATE jobs SET state='paused' WHERE state IN ('running','queued')"
            )
    with connection(dest) as db:
        db.execute("PRAGMA wal_checkpoint(TRUNCATE)")


def transfer(mode, token, folder):
    if not re.fullmatch("[0-9a-f]{32}", token):
        raise ValueError("Invalid library ID")
    if mode == "export" and not (directory() / token / "library.sqlite").is_file():
        raise ValueError("Source library does not exist")
    if folder.resolve().is_relative_to(Path(__file__).resolve().parents[1]):
        raise ValueError("Choose a backup directory outside the application folder")
    root = open_library(token)
    if mode == "export":
        if folder.exists():
            raise ValueError("Choose a new backup directory")
        source, parent = root, folder.parent
    else:
        with connection(root) as db:
            if any(
                db.execute("SELECT 1 FROM " + table + " LIMIT 1").fetchone()
                for table in ("jobs", "revisions", "images")
            ):
                raise ValueError("Restore requires an empty target library")
        source, parent = folder, root
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        stage = Path(tmp) / "snapshot"
        initialize(stage)
        copy_snapshot(source, stage, mode == "restore")
        if mode == "export":
            stage.rename(folder)
        else:
            for item in stage.iterdir():
                if re.fullmatch("[a-f0-9]{64}", item.name):
                    os.replace(item, root / item.name)
            with connection(stage) as src, connection(root) as dst:
                src.backup(dst, pages=256)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["export", "restore"])
    parser.add_argument("library_id")
    parser.add_argument("folder", type=Path)
    args = parser.parse_args()
    try:
        transfer(args.action, args.library_id, args.folder)
    except (ValueError, OSError, sqlite3.Error) as e:
        parser.exit(1, str(e) + "\n")
