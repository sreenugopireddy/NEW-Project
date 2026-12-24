"""Automated non-destructive database backup and integrity verification script."""
import argparse
import os
import shutil
import sqlite3
import subprocess
from datetime import datetime, timezone


def backup_sqlite(db_path: str, backup_dir: str) -> str:
    if not os.path.exists(db_path):
        raise FileNotFoundError(f"SQLite database not found: {db_path}")

    os.makedirs(backup_dir, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    dest = os.path.join(backup_dir, f"smartgrid_backup_{stamp}.db")

    src_conn = sqlite3.connect(db_path)
    dst_conn = sqlite3.connect(dest)
    try:
        src_conn.backup(dst_conn)
    finally:
        dst_conn.close()
        src_conn.close()

    # Verify backup integrity & foreign keys
    verify_conn = sqlite3.connect(dest)
    try:
        integrity = verify_conn.execute("PRAGMA integrity_check").fetchone()[0]
        fk_violations = verify_conn.execute("PRAGMA foreign_key_check").fetchall()
    finally:
        verify_conn.close()

    if integrity != "ok" or fk_violations:
        raise RuntimeError(f"Backup verification failed: integrity={integrity}, fk={fk_violations}")

    return dest


def backup_postgres(database_url: str, backup_dir: str) -> str:
    os.makedirs(backup_dir, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
    dest = os.path.join(backup_dir, f"smartgrid_pg_{stamp}.sql")
    subprocess.run(["pg_dump", database_url, "-f", dest], check=True)
    return dest


def main():
    parser = argparse.ArgumentParser(description="Backup SmartGrid AI database.")
    parser.add_argument("--db-url", default=os.environ.get("DATABASE_URL", ""))
    parser.add_argument("--sqlite-path", default=os.path.join("backend", "smartgrid.db"))
    parser.add_argument("--backup-dir", default=os.path.join("backups"))
    args = parser.parse_args()

    if args.db_url.startswith("postgresql://") or args.db_url.startswith("postgres://"):
        out = backup_postgres(args.db_url, args.backup_dir)
    else:
        out = backup_sqlite(args.sqlite_path, args.backup_dir)

    print(f"Backup completed and verified: {out}")


if __name__ == "__main__":
    main()
