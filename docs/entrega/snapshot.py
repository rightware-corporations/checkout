"""Snapshot SQLite coerente para um ficheiro novo, em directório privado."""
import os
import sqlite3
import sys
from contextlib import closing
from pathlib import Path

source, target = map(Path, sys.argv[1:])
os.umask(0o077)
with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)) as src:
    # Reserva destino único e recusa qualquer ficheiro existente.
    with target.open("xb"):
        pass
    try:
        with closing(sqlite3.connect(target)) as dst:
            src.backup(dst, pages=256)
            if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                raise ValueError("Falha de integridade")
            if dst.execute("PRAGMA foreign_key_check").fetchone():
                raise ValueError("Chave externa inválida")
    except BaseException:
        target.unlink(missing_ok=True)
        raise
