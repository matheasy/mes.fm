import json, sys, time, urllib.parse, urllib.request
urls = open(sys.argv[1]).read().split()
seen = {}
out = {}
for u in urls:
    full = 'https://' + u
    allc = []
    for page in range(0, 40):
        q = 'https://fastcomments.com/comments/1RGmGBEjdU/?urlId=' + urllib.parse.quote(full, safe='') + '&page=%d' % page
        d = json.load(urllib.request.urlopen(urllib.request.Request(q, headers={'User-Agent': 'mes.fm-archive/1.0'}), timeout=20))
        cs = d.get('comments', [])
        allc += cs
        if not d.get('hasMore') or not cs: break
        time.sleep(0.3)
    key = d.get('urlIdClean') or full
    out.setdefault(key, {'url': full, 'comments': {}})
    for c in allc:
        out[key]['comments'][c['_id']] = c
    print(len(allc), key, d.get('commentCount'), file=sys.stderr)
json.dump(out, open('raw.json', 'w'))
