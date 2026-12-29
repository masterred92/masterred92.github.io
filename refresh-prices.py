"""Refresh planner market prices from Umbral Market.

Writes same-origin files under professions/prices/. These files support the
planner page; they are not a price feed or API.
"""
from pathlib import Path
import argparse, gzip, json, math, sys, time, urllib.error, urllib.request

UA = 'MasterRed profession planner (+https://masterred92.github.io/professions/)'
API = 'https://umbralmarket.com/api/forever/v1'
LIVE = 'https://masterred92.github.io/professions/prices'
MARKETS = (
    ('us-horde', 'US Horde', 'us', 'horde'),
    ('us-alliance', 'US Alliance', 'us', 'alliance'),
    ('eu-horde', 'EU Horde', 'eu', 'horde'),
    ('eu-alliance', 'EU Alliance', 'eu', 'alliance'),
)
MIN_PRICES = 450
MAX_AGE = 72 * 3600
MAX_COPPER = 999999999
MOVE_RATIO = 3
MOVE_NOISE = 20
MOVE_SHARE = 0.10
KEEP_SHARE = 0.90


def load_json(path):
    return json.loads(Path(path).read_text())


def dump_json(path, data):
    Path(path).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


def reagent_ids(materials):
    return [int(k) for k in materials]


def usable_price(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if not math.isfinite(value) or value <= 0:
        return None
    copper = int(round(value))
    if copper < 1:
        copper = 1
    if copper > MAX_COPPER:
        return None
    return copper


def read_previous(path):
    try:
        data = load_json(path)
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(data, dict) or not isinstance(data.get('prices'), dict):
        return None
    if not isinstance(data.get('observedAt'), (int, float)):
        return None
    return data


def fetch(url, timeout=60):
    req = urllib.request.Request(url, headers={
        'User-Agent': UA,
        'Accept': 'application/json',
        'Accept-Encoding': 'gzip',
    })
    delay = 2
    last = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read()
                if resp.headers.get('Content-Encoding') == 'gzip':
                    raw = gzip.decompress(raw)
                return json.loads(raw.decode())
        except urllib.error.HTTPError as err:
            last = err
            if err.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise
            wait = delay
            retry = err.headers.get('Retry-After') if err.headers else None
            if retry:
                try:
                    wait = max(wait, int(retry))
                except ValueError:
                    pass
            time.sleep(min(wait, 60))
            delay *= 2
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, gzip.BadGzipFile) as err:
            last = err
            if attempt == 3:
                raise
            time.sleep(delay)
            delay *= 2
    raise last


def restore_live(dest, live_base):
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    restored = []
    for key, *_ in MARKETS:
        local = dest / (key + '.json')
        current = read_previous(local)
        try:
            remote = fetch(live_base.rstrip('/') + '/' + key + '.json?restore=1', timeout=30)
        except Exception:
            continue
        if not isinstance(remote, dict) or not isinstance(remote.get('observedAt'), (int, float)):
            continue
        if current and remote['observedAt'] < current['observedAt']:
            continue
        dump_json(local, remote)
        restored.append(key)
    return restored


def normal_houses(houses, region):
    if houses.get('region') != region:
        raise ValueError(region + ' house list region mismatch')
    for group in houses.get('sets') or []:
        if group.get('ruleset') == 'normal' and not group.get('empty'):
            return group
    raise ValueError(region + ' Normal houses missing')


def extract_prices(payload, ids):
    fields = payload.get('fields')
    rows = payload.get('rows')
    if not isinstance(fields, list) or not isinstance(rows, list):
        raise ValueError('items payload missing fields or rows')
    try:
        i_id, i_bkey, i_sfx, i_minp = fields.index('id'), fields.index('bkey'), fields.index('sfx'), fields.index('minp')
    except ValueError as err:
        raise ValueError('items payload missing price columns') from err
    wanted = set(ids)
    prices = {}
    for row in rows:
        if not isinstance(row, list) or len(row) <= max(i_id, i_bkey, i_sfx, i_minp):
            continue
        if row[i_bkey] or row[i_sfx]:
            continue
        item_id = row[i_id]
        if item_id not in wanted:
            continue
        copper = usable_price(row[i_minp])
        if copper:
            prices[str(item_id)] = copper
    return prices


def moved(old, new):
    if abs(new - old) < MOVE_NOISE:
        return False
    return new >= old * MOVE_RATIO or new * MOVE_RATIO <= old


def validate(market, payload, group, prices, previous, now):
    key, label, region, faction = market
    if payload.get('region') != region or payload.get('faction') != faction:
        raise ValueError(label + ' source market mismatch')
    if payload.get('set') != group.get('set') or payload.get('house') != group['houses'][faction]:
        raise ValueError(label + ' auction house mismatch')
    observed = payload.get('ts')
    if not isinstance(observed, (int, float)):
        raise ValueError(label + ' missing observation time')
    observed = int(observed)
    if observed > now + 300:
        raise ValueError(label + ' observation time is in the future')
    if now - observed > MAX_AGE:
        raise ValueError(label + ' source data is older than 72 hours')
    count = len(prices)
    if count < MIN_PRICES:
        raise ValueError(label + ' has only %d usable prices' % count)
    compare = previous and now - int(previous['observedAt']) <= MAX_AGE
    if previous and observed < int(previous['observedAt']):
        raise ValueError(label + ' source data is older than the last good set')
    check = []
    if compare:
        prev_prices = {str(k): int(v) for k, v in previous['prices'].items() if usable_price(v)}
        if prev_prices and count < math.ceil(len(prev_prices) * KEEP_SHARE):
            raise ValueError(label + ' coverage fell below 90%% of the previous count')
        shared = [item for item in prices if item in prev_prices]
        flagged = [item for item in shared if moved(prev_prices[item], prices[item])]
        if shared and len(flagged) / len(shared) > MOVE_SHARE:
            raise ValueError(label + ' rejected: more than 10% of items moved 3x or more')
        check = sorted(flagged, key=int)
    return {
        'market': key,
        'label': label,
        'region': region,
        'faction': faction,
        'ruleset': 'normal',
        'house': payload['house'],
        'observedAt': observed,
        'count': count,
        'prices': dict(sorted(prices.items(), key=lambda kv: int(kv[0]))),
        'check': check,
        'source': 'Umbral Market',
        'home': 'https://umbralmarket.com/forever',
    }


def refresh_market(market, payload, group, ids, previous, now, dest):
    prices = extract_prices(payload, ids)
    data = validate(market, payload, group, prices, previous, now)
    dump_json(Path(dest) / (market[0] + '.json'), data)
    return data


def main(argv=None):
    parser = argparse.ArgumentParser(description='Refresh planner prices from Umbral Market')
    parser.add_argument('--materials', default='professions/materials.json')
    parser.add_argument('--out', default='professions/prices')
    parser.add_argument('--previous', default='professions/prices')
    parser.add_argument('--api', default=API)
    parser.add_argument('--restore-live', action='store_true')
    parser.add_argument('--live', default=LIVE)
    parser.add_argument('--now', type=int, default=0)
    args = parser.parse_args(argv)
    now = args.now or int(time.time())
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    if args.restore_live:
        restored = restore_live(out, args.live)
        print('restored', ','.join(restored) or 'none')
        return 0
    materials = load_json(args.materials)
    ids = reagent_ids(materials)
    houses = {}
    failed = []
    for region in ('us', 'eu'):
        try:
            houses[region] = normal_houses(fetch(args.api.rstrip('/') + '/houses?region=' + region), region)
            time.sleep(1)
        except Exception as err:
            houses[region] = err
    for market in MARKETS:
        key, label, region, faction = market
        previous = read_previous(Path(args.previous) / (key + '.json'))
        try:
            group = houses[region]
            if isinstance(group, Exception):
                raise group
            payload = fetch('%s/items?region=%s&set=%s&faction=%s' % (args.api.rstrip('/'), region, group['set'], faction))
            time.sleep(1)
            data = refresh_market(market, payload, group, ids, previous, now, out)
            print('%s %d prices observed %d' % (key, data['count'], data['observedAt']))
        except Exception as err:
            failed.append(key)
            print('%s failed: %s' % (key, err), file=sys.stderr)
            if previous and not (out / (key + '.json')).exists():
                dump_json(out / (key + '.json'), previous)
    missing = [key for key, *_ in MARKETS if not read_previous(out / (key + '.json'))]
    if missing:
        print('missing price files: ' + ', '.join(missing), file=sys.stderr)
        return 1
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
