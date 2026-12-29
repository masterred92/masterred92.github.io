#!/usr/bin/env python3
"""Check price refresh validation and failure handling."""
from pathlib import Path
import json, os, shutil, tempfile, threading, time, unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import importlib.util

ROOT = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('refresh_prices', ROOT / 'refresh-prices.py')
refresh = importlib.util.module_from_spec(spec)
spec.loader.exec_module(refresh)

NOW = 1_800_000_000
FIELDS = ['id', 'bkey', 'sfx', 'name', 'q', 'icon', 'cls', 'sub', 'ilvl', 'req', 'minp', 'mkt', 'med', 'qty', 'n']


def materials(n=500):
    return {str(i): ['Item %d' % i, 10 if i % 17 == 0 else None] for i in range(1, n + 1)}


def houses(region, ts=NOW - 3600):
    return {
        'region': region,
        'sets': [{
            'set': 'B', 'ruleset': 'normal', 'label': 'PvE', 'empty': False,
            'houses': {'alliance': 111, 'horde': 114, 'neutral': 117},
            'updated': ts,
        }],
        'updated': ts,
    }


def items(region, faction, prices, ts=NOW - 3600, house=None, set_key='B'):
    house = house or (114 if faction == 'horde' else 111)
    rows = []
    for item_id, price in prices.items():
        rows.append([int(item_id), '', '', 'Item', 1, 'inv', 1, 1, 1, 0, price, price, price, 10, 2])
        rows.append([int(item_id), '1', 'of the Bear', 'Item', 1, 'inv', 1, 1, 1, 0, 1, 1, 1, 1, 1])
    return {
        'region': region, 'set': set_key, 'faction': faction, 'house': house,
        'ts': ts, 'fields': FIELDS, 'rows': rows,
    }


def price_map(n=480, value=100):
    return {str(i): value for i in range(1, n + 1)}


class Handler(BaseHTTPRequestHandler):
    routes = {}
    hits = []

    def log_message(self, *_args):
        return

    def do_GET(self):
        self.hits.append((self.path, self.headers.get('User-Agent')))
        route = self.routes.get(self.path.split('?')[0])
        if route is None:
            self.send_error(404)
            return
        status, body, headers = route if isinstance(route, tuple) else (200, route, {})
        if status == 429:
            self.send_response(429)
            self.send_header('Retry-After', headers.get('Retry-After', '1'))
            self.end_headers()
            return
        payload = body if isinstance(body, (bytes, bytearray)) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.end_headers()
        self.wfile.write(payload)


class RefreshTests(unittest.TestCase):
    def setUp(self):
        self.sleep = time.sleep
        time.sleep = lambda *_args, **_kwargs: None
        self.tmp = Path(tempfile.mkdtemp())
        self.materials = self.tmp / 'materials.json'
        self.materials.write_text(json.dumps(materials()))
        self.out = self.tmp / 'prices'
        self.out.mkdir()
        Handler.routes = {}
        Handler.hits = []
        self.server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.api = 'http://127.0.0.1:%d' % self.server.server_address[1]

    def tearDown(self):
        self.server.shutdown()
        time.sleep = self.sleep
        shutil.rmtree(self.tmp)

    def seed_ok(self, ts=NOW - 3600, n=480, value=100):
        Handler.routes['/houses'] = None
        Handler.routes['/houses'] = houses('us', ts)
        # path includes query; handler strips query. Need region-specific routes.
        Handler.routes = {
            '/houses': None,
        }
        self.region_payloads = {
            'us': houses('us', ts),
            'eu': houses('eu', ts),
        }
        self.item_payloads = {}
        for region in ('us', 'eu'):
            for faction in ('horde', 'alliance'):
                self.item_payloads[(region, faction)] = items(region, faction, price_map(n, value), ts)

        original = Handler.do_GET

        def do_GET(handler):
            path = handler.path.split('?')[0]
            query = handler.path.split('?', 1)[1] if '?' in handler.path else ''
            handler.hits.append((handler.path, handler.headers.get('User-Agent')))
            if path == '/houses':
                region = 'eu' if 'region=eu' in query else 'us'
                body = self.region_payloads[region]
            elif path == '/items':
                region = 'eu' if 'region=eu' in query else 'us'
                faction = 'alliance' if 'faction=alliance' in query else 'horde'
                body = self.item_payloads[(region, faction)]
            else:
                handler.send_error(404)
                return
            if isinstance(body, Exception):
                raise body
            if body == 'DOWN':
                handler.send_error(503)
                return
            if body == 'BAD':
                handler.send_response(200)
                handler.end_headers()
                handler.wfile.write(b'{not json')
                return
            payload = json.dumps(body).encode()
            handler.send_response(200)
            handler.send_header('Content-Type', 'application/json')
            handler.end_headers()
            handler.wfile.write(payload)

        Handler.do_GET = do_GET
        self._original_get = original

    def run_refresh(self):
        return refresh.main([
            '--materials', str(self.materials),
            '--out', str(self.out),
            '--previous', str(self.out),
            '--api', self.api,
            '--now', str(NOW),
        ])

    def write_previous(self, key, n=480, value=100, observed=NOW - 7200):
        data = {
            'market': key, 'label': key, 'region': key[:2], 'faction': key.split('-')[1],
            'ruleset': 'normal', 'house': 114, 'observedAt': observed, 'count': n,
            'prices': price_map(n, value), 'check': [], 'source': 'Umbral Market',
            'home': 'https://umbralmarket.com/forever',
        }
        (self.out / (key + '.json')).write_text(json.dumps(data))
        return data

    def test_success_all_markets(self):
        self.seed_ok()
        self.assertEqual(self.run_refresh(), 0)
        for key, *_ in refresh.MARKETS:
            data = json.loads((self.out / (key + '.json')).read_text())
            self.assertEqual(data['count'], 480)
            self.assertEqual(data['observedAt'], NOW - 3600)
            self.assertEqual(data['ruleset'], 'normal')
        agents = {hit[1] for hit in Handler.hits}
        self.assertTrue(any(a and 'MasterRed profession planner' in a for a in agents))
        self.assertEqual(len(Handler.hits), 6)

    def test_source_down_keeps_previous(self):
        self.seed_ok()
        previous = {key: self.write_previous(key, observed=NOW - 4000) for key, *_ in refresh.MARKETS}
        self.region_payloads['us'] = 'DOWN'
        self.region_payloads['eu'] = 'DOWN'
        self.assertEqual(self.run_refresh(), 1)
        for key, data in previous.items():
            kept = json.loads((self.out / (key + '.json')).read_text())
            self.assertEqual(kept['observedAt'], data['observedAt'])
            self.assertEqual(kept['count'], data['count'])

    def test_malformed_data_keeps_previous(self):
        self.seed_ok()
        previous = self.write_previous('us-horde', observed=NOW - 4000)
        self.item_payloads[('us', 'horde')] = 'BAD'
        self.assertEqual(self.run_refresh(), 1)
        kept = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(kept['observedAt'], previous['observedAt'])
        self.assertTrue((self.out / 'eu-alliance.json').exists())

    def test_stale_and_future_rejected(self):
        self.seed_ok(ts=NOW - 80 * 3600)
        previous = self.write_previous('us-horde', observed=NOW - 4000)
        self.assertEqual(self.run_refresh(), 1)
        kept = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(kept['observedAt'], previous['observedAt'])
        self.seed_ok(ts=NOW + 3600)
        self.assertEqual(self.run_refresh(), 1)
        kept = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(kept['observedAt'], previous['observedAt'])

    def test_too_few_prices_rejected(self):
        self.seed_ok(n=449)
        previous = self.write_previous('eu-horde', observed=NOW - 4000)
        self.assertEqual(self.run_refresh(), 1)
        kept = json.loads((self.out / 'eu-horde.json').read_text())
        self.assertEqual(kept['count'], previous['count'])

    def test_one_market_fails_independently(self):
        self.seed_ok()
        previous = self.write_previous('us-alliance', observed=NOW - 4000)
        self.item_payloads[('us', 'alliance')] = items('us', 'alliance', price_map(480), ts=NOW - 90 * 3600)
        self.assertEqual(self.run_refresh(), 1)
        kept = json.loads((self.out / 'us-alliance.json').read_text())
        self.assertEqual(kept['observedAt'], previous['observedAt'])
        fresh = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(fresh['observedAt'], NOW - 3600)
        self.assertEqual(fresh['count'], 480)

    def test_mass_moves_rejected_then_recover_after_outage(self):
        self.seed_ok(value=100)
        self.assertEqual(self.run_refresh(), 0)
        self.seed_ok(value=400)
        self.assertEqual(self.run_refresh(), 1)
        kept = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(kept['prices']['1'], 100)
        # After the last good set is older than 72 hours, a genuine shift is accepted.
        kept['observedAt'] = NOW - 80 * 3600
        (self.out / 'us-horde.json').write_text(json.dumps(kept))
        for key, *_ in refresh.MARKETS:
            if key == 'us-horde':
                continue
            data = json.loads((self.out / (key + '.json')).read_text())
            data['observedAt'] = NOW - 80 * 3600
            (self.out / (key + '.json')).write_text(json.dumps(data))
        self.seed_ok(value=400)
        self.assertEqual(self.run_refresh(), 0)
        recovered = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(recovered['prices']['1'], 400)

    def test_small_moves_are_labelled(self):
        self.seed_ok(value=100)
        self.assertEqual(self.run_refresh(), 0)
        prices = price_map(480, 100)
        prices['1'] = 400
        self.seed_ok(value=100)
        self.item_payloads[('us', 'horde')] = items('us', 'horde', prices)
        self.assertEqual(self.run_refresh(), 0)
        data = json.loads((self.out / 'us-horde.json').read_text())
        self.assertEqual(data['prices']['1'], 400)
        self.assertIn('1', data['check'])

    def test_retry_after_is_honoured(self):
        self.seed_ok()
        calls = {'n': 0}
        original = Handler.do_GET

        def do_GET(handler):
            if handler.path.startswith('/houses?region=us') and calls['n'] == 0:
                calls['n'] += 1
                handler.send_response(429)
                handler.send_header('Retry-After', '1')
                handler.end_headers()
                return
            return original(handler)

        Handler.do_GET = do_GET
        time.sleep = self.sleep
        started = time.time()
        self.assertEqual(self.run_refresh(), 0)
        self.assertGreaterEqual(time.time() - started, 1)


if __name__ == '__main__':
    unittest.main()
