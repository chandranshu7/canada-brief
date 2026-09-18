import sys
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    import database
    monkeypatch.delenv('DATABASE_URL', raising=False)
    monkeypatch.delenv('OPENAI_API_KEY', raising=False)
    monkeypatch.setattr(database, '_engine', None)
    monkeypatch.setattr(database, 'DB_PATH', str(tmp_path / 'test.db'))
    database.init_db()
    yield
    database.get_engine().dispose()

@pytest.fixture
def article():
    return dict(title='Ottawa opens a new public library', summary='Residents can visit the new library. It opens on Monday.', summary_status='ready', source='CBC', link='https://example.com/library', published='2026-09-10T12:00:00Z', rank_score=10, local_tier=1, local_score=10, rss_excerpt='Residents can visit the new public library on Monday.')
