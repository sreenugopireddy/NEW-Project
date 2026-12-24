"""Non-destructive SQLite to PostgreSQL data migration script for SmartGrid AI."""
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "backend")))

from sqlalchemy import create_engine, MetaData, text
from app import create_app
from config import Config, _normalize_database_url


def migrate_sqlite_to_postgres(sqlite_url: str, postgres_url: str):
    pg_url = _normalize_database_url(postgres_url)
    if not pg_url.startswith("postgresql://"):
        raise ValueError("Target DATABASE_URL must be a postgresql:// URI.")

    # Ensure all target tables exist in PostgreSQL using SQLAlchemy models
    class PgConfig(Config):
        SQLALCHEMY_DATABASE_URI = pg_url

    pg_app = create_app(PgConfig)
    src_engine = create_engine(sqlite_url)
    dst_engine = create_engine(pg_url)

    src_meta = MetaData()
    src_meta.reflect(bind=src_engine)

    with pg_app.app_context():
        with dst_engine.begin() as dst_conn:
            for table in src_meta.sorted_tables:
                rows = src_engine.connect().execute(table.select()).mappings().all()
                if not rows:
                    continue
                existing_count = dst_conn.execute(
                    text(f'SELECT COUNT(*) FROM "{table.name}"')
                ).scalar()
                if existing_count and existing_count > 0:
                    print(f"Skipping {table.name}: target already has {existing_count} rows.")
                    continue
                dst_conn.execute(table.insert(), [dict(r) for r in rows])
                print(f"Migrated {len(rows)} rows into {table.name}.")


if __name__ == "__main__":
    src = os.environ.get("SOURCE_SQLITE_URL", "sqlite:///backend/smartgrid.db")
    dst = os.environ.get("TARGET_DATABASE_URL", "")
    if not dst:
        print("Set TARGET_DATABASE_URL=postgresql://user:pass@host:5432/smartgrid before running.")
        sys.exit(1)
    migrate_sqlite_to_postgres(src, dst)
