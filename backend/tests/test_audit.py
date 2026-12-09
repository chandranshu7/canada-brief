import pytest
import database as db
from sqlalchemy import text
from services import page_summary_coordinator as coordinator
from services.deterministic_summary import clamp_summary_display


def test_failed_general_replace_preserves_feed(article):
    db.save_news_items([article])
    with pytest.raises(Exception):
        db.save_news_items([{**article, 'title': None}])
    assert db.count_articles() == 1


def test_failed_local_replace_preserves_feed(article):
    db.save_local_news_items([article], 'Ottawa', 'Ontario')
    with pytest.raises(Exception):
        db.save_local_news_items([{**article, 'title': None}], 'Ottawa', 'Ontario')
    assert db.count_local_articles('Ottawa', 'Ontario') == 1


def test_page_locks_are_scoped():
    assert coordinator.try_acquire_page_summarize(1, mode='local', city='Ottawa', province='Ontario')
    try:
        assert coordinator.try_acquire_page_summarize(1, mode='local', city='Toronto', province='Ontario')
        assert not coordinator.try_acquire_page_summarize(1, mode='local', city='Ottawa', province='Ontario')
    finally:
        coordinator.release_page_summarize(1, mode='local', city='Ottawa', province='Ontario')
        coordinator.release_page_summarize(1, mode='local', city='Toronto', province='Ontario')


@pytest.mark.parametrize('s', ['x' * 220, 'x' * 221, 'abc ' * 80])
def test_summary_length_cap(s):
    assert len(clamp_summary_display(s)) <= 220


def test_pagination_and_search(article):
    db.save_news_items([{**article, 'title': f'Library story {i}', 'link': f'https://example.com/{i}', 'rank_score': i} for i in range(35)])
    pages = [db.get_articles_page(i * 15, 15) for i in range(3)]
    assert list(map(len, pages)) == [15, 15, 5]
    assert len({r['id'] for p in pages for r in p}) == 35
    assert db.count_news_search("' OR 1=1 --") == 0
    assert db.count_news_search('%') == 0
    assert db.count_news_search('library') == 35


def test_local_scope_isolation(article):
    db.save_local_news_items([article], 'Ottawa', 'Ontario')
    db.save_local_news_items([{**article, 'title': 'Toronto transit'}], 'Toronto', 'Ontario')
    assert db.get_local_ranked_page(0, 15, 'Ottawa', 'Ontario')[0]['title'] == article['title']
    assert db.count_news_local_search('Ottawa', 'Ontario', 'Toronto') == 0


def test_merge_deduplicates(article):
    assert db.merge_news_articles([article, article])[0] == 1
    assert db.merge_news_articles([article])[0] == 0


def test_ranked_read_uses_index(article):
    db.save_news_items([article])
    with db.get_engine().connect() as c:
        plan = str(c.execute(text('EXPLAIN QUERY PLAN SELECT id FROM news ORDER BY COALESCE(rank_score,0) DESC,id DESC LIMIT 15')).fetchall())
    assert 'ix_news_rank' in plan


def test_api_contract(article, monkeypatch):
    import main
    from fastapi.testclient import TestClient
    db.save_news_items([article])
    monkeypatch.setattr(main, '_schedule_story_buffer_prewarm', lambda *a: None)
    monkeypatch.setattr(main, '_schedule_general_ingest', lambda: False)
    client = TestClient(main.app)
    assert client.get('/health').json() == {'status': 'ok'}
    response = client.get('/news?page_size=100')
    assert response.status_code == 200
    assert response.headers['x-total-count'] == '1'
    assert 'rss_excerpt' not in response.json()['articles'][0]
    assert client.get('/news?page=2').json()['articles'] == []
    assert client.get('/news?q=absent').json()['articles'] == []


def test_summary_fallback_without_key(article):
    from services.summarize import summarize_title_with_source
    summary, source = summarize_title_with_source(article['title'], article['rss_excerpt'])
    assert summary and source != 'openai'


def test_video_survives_storage_and_daily_brief(article):
    from services.daily_brief import _build_daily_brief_payload_uncached
    video = 'https://www.youtube.com/watch?v=abcdefghijk'
    db.save_news_items([{**article, 'video_url': video}])
    assert db.get_articles_page(0, 1)[0]['video_url'] == video
    assert _build_daily_brief_payload_uncached()['stories'][0]['video_url'] == video


def test_similarity_fast_path_matches_exact():
    import random
    from difflib import SequenceMatcher
    from services.story_clustering import _ratio_at_least
    rng = random.Random(42)
    for _ in range(500):
        a = ''.join(rng.choices('abc def ghi', k=rng.randint(1,100)))
        b = ''.join(rng.choices('abc def ghi', k=rng.randint(1,100)))
        for threshold in [0.38, 0.65, 0.78, 0.92, 1.0]:
            assert _ratio_at_least(a,b,threshold) == (SequenceMatcher(None,a,b).ratio() >= threshold)


@pytest.mark.parametrize('status,expected', [('completed','A complete answer.'),('incomplete',''),('failed','')])
def test_openai_response_status(monkeypatch,status,expected):
    from services import summarize
    from types import SimpleNamespace
    monkeypatch.setenv('OPENAI_API_KEY','test-key-not-real')
    response=SimpleNamespace(ok=True,json=lambda:{'status':status,'output':[{'type':'message','content':[{'type':'output_text','text':'A complete answer.'}]}]})
    monkeypatch.setattr(summarize.requests,'post',lambda *a,**k:response)
    assert summarize._openai_summarize('A headline','A supplied excerpt') == expected


def test_rss_parse_and_html_cleaning(monkeypatch):
    from services import fetch_news
    from services.deterministic_summary import deterministic_summary_for_article
    monkeypatch.setattr(fetch_news.requests,'get',lambda *a,**k: (_ for _ in ()).throw(RuntimeError('No external calls in unit test')))
    rss=b'''<rss version="2.0"><channel><title>CBC</title><item><title>Ottawa opens new library</title><link>https://example.com/library</link><description>&lt;p&gt;Residents &amp;amp; visitors can visit the new library on Monday.&lt;/p&gt;</description><pubDate>Thu, 10 Sep 2026 12:00:00 GMT</pubDate><enclosure url="https://example.com/photo.jpg" type="image/jpeg"/></item></channel></rss>'''
    rows=fetch_news._parse_feed_response('CBC','https://example.com/rss',rss)
    assert len(rows)==1 and rows[0]['title']=='Ottawa opens new library'
    summary,_=deterministic_summary_for_article(rows[0]['title'],rows[0]['rss_excerpt'])
    assert '<p>' not in summary and '&amp;' not in summary


def test_rank_favors_recent_reporting():
    from datetime import datetime,timezone,timedelta
    from services.ranking import compute_rank_score
    now=datetime.now(timezone.utc)
    base={'title':'Canadian transit funding','source':'CBC','category':'Canada'}
    assert compute_rank_score({**base,'published':now.isoformat()}) > compute_rank_score({**base,'published':(now-timedelta(days=10)).isoformat()})


def test_populated_stale_feed_refreshes_without_losing_stories(article, monkeypatch):
    import main
    from fastapi.testclient import TestClient
    from datetime import datetime, timezone
    db.save_news_items([article])
    scheduled = []
    monkeypatch.setattr(main, '_last_ingest_completed_at', None)
    monkeypatch.setattr(main, '_schedule_general_ingest', lambda: scheduled.append(True))
    monkeypatch.setattr(main, '_schedule_story_buffer_prewarm', lambda *a: None)
    client = TestClient(main.app)
    response = client.get('/news')
    assert scheduled == [True]
    assert response.headers['x-refresh-pending'] == 'true'
    assert response.headers['cache-control'] == 'no-store'
    assert response.json()['articles'][0]['title'] == article['title']
    monkeypatch.setattr(main, '_last_ingest_completed_at', datetime.now(timezone.utc).isoformat())
    response = client.get('/news')
    assert response.headers['x-refresh-pending'] == 'false'
    assert len(scheduled) == 1


def test_failed_source_check_does_not_mark_feed_fresh(article, monkeypatch):
    import main
    db.save_news_items([article])
    monkeypatch.setattr(main, '_last_ingest_completed_at', None)
    monkeypatch.setattr(main, '_rerank_general_articles', lambda: {})
    monkeypatch.setattr(main, 'fetch_general_feeds_with_diagnostics', lambda: ([], {'feeds_fetched_ok': 0}))
    assert main._run_background_general_merge()['ok'] is False
    assert main._general_feed_is_stale()
    assert db.count_articles() == 1


def test_empty_local_fetch_preserves_existing_news(article, monkeypatch):
    import main
    db.save_local_news_items([article], 'Ottawa', 'Ontario')
    monkeypatch.setattr(main, 'fetch_local_feeds', lambda *a: [])
    with pytest.raises(RuntimeError):
        main._run_ingest_local('Ottawa', 'Ontario')
    assert db.count_local_articles('Ottawa', 'Ontario') == 1


def test_general_refresh_coalesces_requests(monkeypatch):
    import main
    from types import SimpleNamespace
    starts = []
    monkeypatch.setattr(main, '_general_ingest_scheduled', False)
    monkeypatch.setattr(main, '_general_last_attempt', float('-inf'))
    monkeypatch.setattr(main.threading, 'Thread', lambda **kw: SimpleNamespace(start=lambda: starts.append(kw)))
    assert main._schedule_general_ingest()
    assert not main._schedule_general_ingest()
    assert len(starts) == 1


def test_ingest_endpoint_requires_token(monkeypatch):
    import main
    from fastapi.testclient import TestClient
    ran = []
    monkeypatch.setattr(main, '_run_background_general_merge', lambda: ran.append(1) or {'ok': True})
    client = TestClient(main.app)
    monkeypatch.setattr(main, 'INGEST_TOKEN', '')
    assert client.post('/ingest/run', headers={'X-Ingest-Token': ''}).status_code == 404
    monkeypatch.setattr(main, 'INGEST_TOKEN', 'secret')
    assert client.post('/ingest/run').status_code == 404
    assert client.post('/ingest/run', headers={'X-Ingest-Token': 'wrong'}).status_code == 404
    assert client.post('/ingest/run', headers={'X-Ingest-Token': 'secret'}).status_code == 200
    assert ran == [1]


def test_refresh_param_no_longer_wipes_feed(article, monkeypatch):
    import main
    from fastapi.testclient import TestClient
    db.save_news_items([article])
    monkeypatch.setattr(main, '_schedule_story_buffer_prewarm', lambda *a: None)
    monkeypatch.setattr(main, '_schedule_general_ingest', lambda: False)
    assert TestClient(main.app).get('/news?refresh=true').status_code == 200
    assert db.count_articles() == 1


def test_unknown_city_falls_back_to_general(article, monkeypatch):
    import main
    from fastapi.testclient import TestClient
    db.save_news_items([article])
    local = []
    monkeypatch.setattr(main, '_schedule_local_ingest', lambda *a: local.append(a))
    monkeypatch.setattr(main, '_schedule_general_ingest', lambda: False)
    monkeypatch.setattr(main, '_schedule_story_buffer_prewarm', lambda *a: None)
    client = TestClient(main.app)
    r = client.get('/news?mode=local&city=Nowhereville&province=Ontario')
    assert r.json()['articles'][0]['title'] == article['title'] and 'local_coverage' not in r.json()
    assert local == []
    client.get('/news?mode=local&city=Ottawa&province=Ontario')
    assert local == [('Ottawa', 'Ontario')]


def test_prune_old_articles(article):
    from datetime import datetime, timedelta, timezone
    now = datetime.now(timezone.utc)
    db.save_news_items([
        {**article, 'link': 'https://example.com/old', 'last_updated_at': (now - timedelta(days=10)).isoformat()},
        {**article, 'title': 'New', 'link': 'https://example.com/new', 'last_updated_at': now.isoformat()},
    ])
    assert db.prune_old_articles(7) == 1
    assert db.get_articles_page(0, 5)[0]['title'] == 'New'


def test_init_db_never_drops_on_schema_mismatch(article, monkeypatch):
    db.save_news_items([article])
    monkeypatch.setattr(db, '_schema_ok', lambda engine: False)
    with pytest.raises(RuntimeError):
        db.init_db()
    assert db.count_articles() == 1


def test_google_news_publisher_is_source_and_dupes_cluster(monkeypatch):
    from services import fetch_news
    from services.story_clustering import cluster_articles
    monkeypatch.setattr(fetch_news.requests, 'get', lambda *a, **k: (_ for _ in ()).throw(RuntimeError('offline')))
    item = '''<item><title>Bank of Canada expected to pause in 2027 after back-to-back rate hikes - {pub}</title>
      <link>https://news.google.com/rss/articles/{n}</link><pubDate>Wed, 09 Dec 2026 20:05:34 GMT</pubDate>
      <description>&lt;a href="x"&gt;Bank of Canada expected to pause&lt;/a&gt; {pub}</description>
      <source url="https://example.com">{pub}</source></item>'''
    rss = ('<rss version="2.0"><channel><title>G</title>' + item.format(pub='Yahoo! Finance Canada', n=1)
           + item.format(pub='thecanadianpressnews.ca', n=2) + '</channel></rss>').encode()
    rows = fetch_news._parse_feed_response('Google News — Canada', 'https://news.google.com/rss', rss)
    assert [r['title'] for r in rows] == ['Bank of Canada expected to pause in 2027 after back-to-back rate hikes'] * 2
    assert [r['source'] for r in rows] == ['Yahoo! Finance Canada', 'thecanadianpressnews.ca']
    assert all(r['rss_excerpt'] == '' for r in rows)
    assert len(cluster_articles(rows)) == 1


def test_summary_that_repeats_title_is_dropped():
    from services.summarize import display_summary_for_response
    title = 'Bank of Canada raises key interest rate to 2.75%'
    assert display_summary_for_response(title=title, summary=title + ' CBC.', rss_excerpt=None, summary_status='ready')[0] == ''
    real = 'The central bank raised rates for a second straight meeting, citing inflation at 3.1 per cent.'
    assert display_summary_for_response(title=title, summary=real, rss_excerpt=None, summary_status='ready')[0] == real
