import json, re, html, sys
d = json.load(open('raw.json'))
BAD = re.compile(r"\b(fuck|shit|shiet|bitch|dick|cock|cum|pussy|ass(hole)?|nigg|niger|fag|gay|retard|stupid|idiot|suck|trash|garb|kms|kys|kil+1?\s*my\s*self|kill myself|weep|chopped|nazi|deez|bawls|mybak|mydik|lester|beaner|whore|slut|rape|sex|porn|\*{3,})", re.I)
PROMO = re.compile(r"(https?://(?![\w.-]*mes\.fm)|www\.|\.(com|gd|tn)\b|recovery|hacker|calculato r|cgpa|whatsapp|telegram|crypto|subscribe|my channel|youtube daily revenue)", re.I)
STARS = re.compile(r"\*{2,}|F\*\*")
NAMEBAD = re.compile(r"\bnig|gay|ligma|mama|poo|sus|6969|dat d|my \*|joe |ballz|caca|bich|idiot", re.I)
JUNK = re.compile(r"die in a fire|69%|\b420\b|loan|account opening|my channel|check (it )?out|subscribers|tiktok|follow me|rocket league|musty|gamer|nugget|bru bru|pricing test|be right back|ligma|updawg|fictional disease|cringe|🍆|misinformation|dumb|cooked|lmao|lmfao|wth|fml|ffs|\bf college|\btf\b|kill me|pray for me|i hope you|deadass|frfr|lock in|gang gang|type shi|comments helk|what is this\?|idutaa|bouta|is he real|og musty|friend request|cant be|ME TOO|its too low|didn't even last|slay|cue brag|insecure|lfg|is it goo|how\?\?|fat\b|swag|f8kc|\basf\b|is\.gd", re.I)
NONLATIN = re.compile(r"[؀-ۿऀ-ॿ぀-ヿ一-鿿]")
def text(c):
    t = html.unescape(re.sub(r'<br\s*/?>', '\n', c['commentHTML'], flags=re.I))
    t = re.sub(r'<[^>]+>', '', t)
    return re.sub(r'[ \t]+', ' ', t).strip()
pages = {}
stats = {'kept': 0, 'dropped': 0}
dropped = []
for key, v in d.items():
    cs = v['comments']
    keep = {}; seen = set()
    for c in cs.values():
        t = text(c); name = c.get('commenterName') or ''
        admin = bool(c.get('isByAdmin')) or name.strip().lower() in ('mes','matheasysolutions','matheasysoluti')
        words = len(re.findall(r"[A-Za-z]{2,}", t))
        why = None
        if c.get('isSpam'): why = 'spam'
        elif not t: why = 'empty'
        elif not admin and PROMO.search(t): why = 'link/promo'
        elif BAD.search(t) or BAD.search(name) or STARS.search(t) or NAMEBAD.search(name) or JUNK.search(t) or '@' in name: why = 'rude'
        elif NONLATIN.search(t + name): why = 'foreign spam'
        elif not admin and words < 4 and '?' not in t: why = 'too short'
        if why: dropped.append((why, name, t[:80])); continue
        sig=(name,t)
        if sig in seen: dropped.append(('duplicate',name,t[:80])); continue
        seen.add(sig); keep[c['_id']] = c
    # drop replies whose parent is gone (repeat until stable)
    ch = True
    while ch:
        ch = False
        for i, c in list(keep.items()):
            p = c.get('parentId')
            if p and p not in keep:
                dropped.append(('orphan reply', c['commenterName'], text(c)[:80])); del keep[i]; ch = True
    if keep:
        pages[key] = [{'id': c['_id'], 'p': c.get('parentId') or None, 'n': (c.get('commenterName') or 'Someone').strip()[:40],
                       'd': c['date'][:10], 't': text(c), 'a': 1 if (c.get('isByAdmin') or (c.get('commenterName') or '').strip().lower() in ('mes','matheasysolutions')) else 0, 'v': c.get('votes') or 0}
                      for c in sorted(keep.values(), key=lambda c: c['date'])]
n = sum(len(x) for x in pages.values())
print('kept', n, 'pages', len(pages), 'dropped', len(dropped), file=sys.stderr)
import collections; print(collections.Counter(w for w,_,_ in dropped), file=sys.stderr)
json.dump(pages, open('clean.json', 'w'), ensure_ascii=False, indent=0)
open('dropped.txt','w').write('\n'.join('%s | %s | %s' % x for x in dropped))
