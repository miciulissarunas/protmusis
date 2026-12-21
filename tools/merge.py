"""Sujungia questions.json su tools/new_*.txt.
Formatas: lygis|kategorija|klausimas|teisingas|klaidingas|klaidingas[|media]
media: wiki:<Vikipedijos failas> | flag:<šalies kodas> | map:<platuma>,<ilguma>
Eilutės, prasidedančios #, praleidžiamos."""
import json, glob, re, sys, urllib.parse
base = json.load(open('questions.json'))
def key(q): return re.sub(r'[^\wąčęėįšųūž]+', ' ', q['question'].lower()).strip() + '|' + json.dumps(q.get('image') or q.get('map'))
seen = {key(q) for q in base}
added = 0
for f in sorted(glob.glob('tools/new_*.txt')):
    for line in open(f, encoding='utf-8'):
        line = line.strip()
        if not line or line.startswith('#'): continue
        parts = [x.strip() for x in line.split('|')]
        lv, cat, q, ok, w1, w2 = parts[:6]
        item = {'level': int(lv), 'category': cat, 'question': q, 'options': [ok, w1, w2], 'answer': 0}
        if len(parts) > 6:
            kind, val = parts[6].split(':', 1)
            if kind == 'wiki': item['image'] = 'https://en.wikipedia.org/wiki/Special:FilePath/' + urllib.parse.quote(val) + '?width=900'
            elif kind == 'flag': item['image'] = '/img/flags/' + val + '.svg'; item['imageType'] = 'flag'
            elif kind == 'map': lat, lng = map(float, val.split(',')); item['map'] = {'lat': lat, 'lng': lng}
            else: sys.exit('nežinoma media: ' + line)
        if len({ok, w1, w2}) < 3: sys.exit('VIENODI VARIANTAI: ' + q)
        k = key(item)
        if k in seen: print('DUBLIS (praleista):', q, parts[6:] ); continue
        seen.add(k); base.append(item); added += 1
base.sort(key=lambda q: (q['level'], q['category']))
with open('questions.json', 'w', encoding='utf-8') as fh:
    fh.write('[\n' + ',\n'.join('  ' + json.dumps(q, ensure_ascii=False) for q in base) + '\n]\n')
from collections import Counter
print('pridėta', added, 'viso', len(base), dict(sorted(Counter(q['level'] for q in base).items())))
