#!/usr/bin/env python3
"""Build mes.fm/market-cap/data/race.json: approximate year-end market values for the "race over time" animation of MES Market Cap.

Every value is an ESTIMATE and the page says so. How each one is worked out:
  * Companies (US SEC filers only): year-end closing price from Yahoo's chart (split-adjusted) x the diluted weighted-average share
    count from the company's own 10-K (SEC XBRL "companyfacts", us-gaap:WeightedAverageNumberOfDilutedSharesOutstanding, fallbacks
    below), with the share count moved onto the same split basis as the price. A fiscal year ending in, say, September is used for
    that calendar year. Companies that do not file US GAAP numbers with the SEC (Saudi Aramco, TSMC, Samsung, Tencent ...) are not in
    this source; Saudi Aramco is added from its listing (Dec 2019 on) x its share count.
  * Bitcoin: year-end price x the supply the block schedule gives at that date (no lost coins removed).
  * Ether: year-end price x the supply in ETH_SUPPLY (rounded public figures, an estimate).
  * Gold and silver: year-end futures price x an estimate of all the metal ever mined (see METALS); very rough for silver.

Network: data.sec.gov (keyless, a polite user agent, ~10 requests a second at most) and Yahoo's chart endpoint (unofficial).
Dry run by default (prints the top 10 of each year); --apply writes the file. Cache: ~/.cache/mes-market-cap (--fresh ignores it).
"""
import json, os, sys, time, urllib.request, datetime

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "mes.fm", "market-cap", "data", "race.json")
CACHE = os.path.expanduser("~/.cache/mes-market-cap")
UA_SEC = "Mozilla/5.0 (mes.fm market-cap research)"
UA_Y = "mes.fm-mcap/1.0 (+https://mes.fm/market-cap)"
Y0, Y1 = 2010, datetime.date.today().year

# ticker (Yahoo), SEC CIK, short name, sector
COMPANIES = [
    ("AAPL", 320193, "Apple", "Tech"), ("MSFT", 789019, "Microsoft", "Tech"), ("GOOGL", 1652044, "Alphabet (Google)", "Tech"),
    ("AMZN", 1018724, "Amazon", "Tech"), ("NVDA", 1045810, "Nvidia", "Chips"), ("META", 1326801, "Meta (Facebook)", "Tech"),
    ("TSLA", 1318605, "Tesla", "Cars"), ("BRK-A", 1067983, "Berkshire Hathaway", "Finance"), ("XOM", 34088, "ExxonMobil", "Energy"),
    ("GE", 40545, "General Electric", "Industry"), ("WMT", 104169, "Walmart", "Retail"), ("JNJ", 200406, "Johnson & Johnson", "Health"),
    ("PG", 80424, "Procter & Gamble", "Consumer"), ("JPM", 19617, "JPMorgan Chase", "Finance"), ("CSCO", 858877, "Cisco", "Tech"),
    ("INTC", 50863, "Intel", "Chips"), ("IBM", 51143, "IBM", "Tech"), ("PFE", 78003, "Pfizer", "Health"), ("CVX", 93410, "Chevron", "Energy"),
    ("V", 1403161, "Visa", "Finance"), ("AVGO", 1730168, "Broadcom", "Chips"), ("LLY", 59478, "Eli Lilly", "Health"),
    ("ORCL", 1341439, "Oracle", "Tech"), ("KO", 21344, "Coca-Cola", "Consumer"), ("C", 831001, "Citigroup", "Finance"),
    ("T", 732717, "AT&T", "Telecom"), ("BAC", 70858, "Bank of America", "Finance"), ("HD", 354950, "Home Depot", "Retail"),
    ("MA", 1141391, "Mastercard", "Finance"), ("UNH", 731766, "UnitedHealth", "Health"), ("NFLX", 1065280, "Netflix", "Tech"),
    ("MRK", 310158, "Merck", "Health"), ("PEP", 77476, "PepsiCo", "Consumer"), ("WFC", 72971, "Wells Fargo", "Finance"),
    ("VZ", 732712, "Verizon", "Telecom"), ("MO", 764180, "Altria", "Consumer"), ("COST", 909832, "Costco", "Retail"),
    ("ABBV", 1551152, "AbbVie", "Health"), ("QCOM", 804328, "Qualcomm", "Chips"), ("AMD", 2488, "AMD", "Chips"),
    ("PLTR", 1321655, "Palantir", "Tech"), ("MU", 723125, "Micron", "Chips"), ("DIS", 1744489, "Disney", "Media"),
    ("CMCSA", 1166691, "Comcast", "Media"), ("HPQ", 47217, "HP", "Tech"),
]
SHARE_TAGS = ["WeightedAverageNumberOfDilutedSharesOutstanding", "WeightedAverageNumberOfShareOutstandingBasicAndDiluted",
              "WeightedAverageNumberOfSharesOutstandingBasic"]
# Saudi Aramco: listed Dec 2019; 200 bn shares, two 1-for-10 bonus issues (2022, 2023) -> 242 bn. Yahoo's close is adjusted for both,
# so today's count x the adjusted close gives the value at each date. Price in SAR, pegged at 3.75 per US dollar.
ARAMCO = ("2222.SR", 242e9, 3.75)
# Ether supply at year end (rounded public figures, millions of ETH)
ETH_SUPPLY = {2015: 72.5, 2016: 85.3, 2017: 96.7, 2018: 104.1, 2019: 109.0, 2020: 113.9, 2021: 118.9, 2022: 120.5,
              2023: 120.2, 2024: 120.5, 2025: 120.7, 2026: 120.8}
# Gold: World Gold Council puts all gold ever mined at about 216,265 t at the end of 2024; earlier / later years move by about one year
# of mine supply (~3,000-3,600 t). Silver: estimates of the silver still above ground vary a lot (~1.6 to 1.8 million t); we use
# 1.75 million t today and step back ~25,000 t a year. Both are labelled rough estimates on the page.
OZ_PER_T = 32150.7466
METALS = {"gold": ("GC=F", 216265, 2024, 3300), "silver": ("SI=F", 1750000, 2025, 25000)}


def fetch(url, ua, name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if "--fresh" not in sys.argv and os.path.exists(path) and time.time() - os.path.getmtime(path) < 7 * 86400:
        return json.load(open(path))
    req = urllib.request.Request(url, headers={"User-Agent": ua, "Accept": "application/json"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=30) as r:
                data = json.load(r)
            json.dump(data, open(path, "w"))
            time.sleep(0.15)
            return data
        except Exception as e:
            if attempt == 2:
                print("  fail", name, e)
                return None
            time.sleep(1.5)


def year_end_closes(sym):
    """{year: (split-adjusted close of the last month, splits)} from Yahoo's monthly chart."""
    j = fetch("https://query1.finance.yahoo.com/v8/finance/chart/%s?range=max&interval=1mo&events=split" % urllib.request.quote(sym), UA_Y, "y_" + sym + ".json")
    try:
        r = j["chart"]["result"][0]
    except Exception:
        return {}, []
    ts, cl = r.get("timestamp") or [], r["indicators"]["quote"][0].get("close") or []
    out = {}
    for t, c in zip(ts, cl):
        if c is None:
            continue
        y = datetime.datetime.fromtimestamp(t, datetime.timezone.utc).year
        out[y] = c   # later months overwrite -> last month of the year
    splits = [(v["date"], v["numerator"] / v["denominator"]) for v in ((r.get("events") or {}).get("splits") or {}).values()]
    return out, splits


def split_factor(splits, filed):
    """Splits after the filing date are not in the reported share count yet (companies restate counts for splits made before they file)."""
    t = datetime.datetime.strptime(filed, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc).timestamp()
    f = 1.0
    for d, k in splits:
        if d > t:
            f *= k
    return f


def _annual(units, unit):
    """{year of period end: (value, filed)} from 10-K facts covering about a year; the LATEST filing wins (it carries restatements)."""
    out = {}
    for f in (units.get(unit) or []):
        if not f.get("start") or not f.get("end") or not str(f.get("form", "")).startswith("10-K") or f.get("val") in (None, 0):
            continue
        days = (datetime.date.fromisoformat(f["end"]) - datetime.date.fromisoformat(f["start"])).days
        if not 350 <= days <= 380:
            continue
        y = int(f["end"][:4])
        if y not in out or f.get("filed", "") > out[y][1]:
            out[y] = (f["val"], f.get("filed") or f["end"])
    return out


def annual_shares(cik):
    """{calendar year of period end: (shares, filed date)}: 10-K diluted weighted-average shares, else net income / diluted EPS."""
    j = fetch("https://data.sec.gov/api/xbrl/companyfacts/CIK%010d.json" % cik, UA_SEC, "sec_%d.json" % cik)
    if not j:
        return {}
    g = j.get("facts", {}).get("us-gaap", {})
    out = {}
    for tag in SHARE_TAGS:
        for y, v in _annual(g.get(tag, {}).get("units", {}), "shares").items():
            out.setdefault(y, v)
    ni = _annual(g.get("NetIncomeLoss", {}).get("units", {}), "USD")
    eps = _annual(g.get("EarningsPerShareDiluted", {}).get("units", {}), "USD/shares")
    for y in ni:
        if y not in out and y in eps and ni[y][0] > 0 and eps[y][0] > 0.05:
            out[y] = (ni[y][0] / eps[y][0], eps[y][1])
    return out


def btc_supply(year_end):
    """Bitcoin supply at a date from the block schedule (about 52,560 blocks a year; reward halves every 210,000 blocks)."""
    genesis = datetime.date(2009, 1, 3)
    blocks = max(0, (year_end - genesis).days * 144)
    s, reward, b = 0.0, 50.0, blocks
    while b > 0 and reward > 1e-8:
        n = min(b, 210000)
        s += n * reward
        b -= n
        reward /= 2
    return s


def main():
    years = list(range(Y0, Y1 + 1))
    frames = {y: [] for y in years}
    items = {}
    for sym, cik, name, sector in COMPANIES:
        closes, splits = year_end_closes(sym)
        shares = annual_shares(cik)
        if not closes or not shares:
            print("skip (no data):", sym, len(closes), len(shares))
            continue
        items[sym] = {"n": name, "c": "company", "s": sector}
        last_sh = None
        for y in years:
            sh = shares.get(y) or shares.get(y - 1)
            if sh:
                last_sh = sh
            elif y >= max(shares) and last_sh:
                sh = last_sh   # newest year: the latest annual count until the next 10-K
            if not sh or y not in closes:
                continue
            v = closes[y] * sh[0] * split_factor(splits, sh[1])
            if not 1e9 <= v <= 2e13:
                continue   # a share count in the wrong units or class: leave that year out rather than show nonsense
            frames[y].append([sym, round(v / 1e9, 2)])
    # Saudi Aramco
    closes, _ = year_end_closes(ARAMCO[0])
    if closes:
        items["ARAMCO"] = {"n": "Saudi Aramco", "c": "company", "s": "Energy"}
        for y in years:
            if y >= 2019 and y in closes:
                frames[y].append(["ARAMCO", round(closes[y] * ARAMCO[1] / ARAMCO[2] / 1e9, 2)])
    # crypto
    closes, _ = year_end_closes("BTC-USD")
    items["BTC"] = {"n": "Bitcoin", "c": "crypto", "s": "Crypto"}
    for y in years:
        if y in closes:
            frames[y].append(["BTC", round(closes[y] * btc_supply(datetime.date(y, 12, 31)) / 1e9, 2)])
    closes, _ = year_end_closes("ETH-USD")
    items["ETH"] = {"n": "Ether (Ethereum)", "c": "crypto", "s": "Crypto"}
    for y in years:
        if y in closes and y in ETH_SUPPLY:
            frames[y].append(["ETH", round(closes[y] * ETH_SUPPLY[y] * 1e6 / 1e9, 2)])
    # metals
    for key, (sym, tonnes, base_y, per_y) in METALS.items():
        closes, _ = year_end_closes(sym)
        items[key.upper()] = {"n": key.capitalize(), "c": "metal", "s": "Metal"}
        for y in years:
            if y in closes:
                t = tonnes + (y - base_y) * per_y
                frames[y].append([key.upper(), round(closes[y] * t * OZ_PER_T / 1e9, 2)])
    for y in years:
        frames[y].sort(key=lambda r: -r[1])
    out = {"v": 1, "built": datetime.date.today().isoformat(), "unit": "billion USD", "partial": Y1,
           "items": items, "years": [{"y": y, "d": frames[y]} for y in years if frames[y]]}
    for f in out["years"]:
        print(f["y"], ", ".join("%s %.0f" % (s, v) for s, v in f["d"][:8]))
    if "--apply" in sys.argv:
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        json.dump(out, open(OUT, "w"), separators=(",", ":"))
        print("wrote", OUT, os.path.getsize(OUT), "bytes")
    else:
        print("(dry run: --apply writes", OUT + ")")


if __name__ == "__main__":
    main()
