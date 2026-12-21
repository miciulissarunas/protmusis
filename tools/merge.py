"""Sujungia questions.json su tools/new_*.txt (formatas: lygis|kategorija|klausimas|teisingas|klaidingas|klaidingas)."""
import json, glob, re, difflib, sys
base = json.load(open('questions.json'))
def norm(t): return re.sub(r'[^\wąčęėįšųūž]+', ' ', t.lower()).strip()
seen = {norm(q['question']): q for q in base}
added = 0
for f in sorted(glob.glob('tools/new_*.txt')):
    for line in open(f, encoding='utf-8'):
        line = line.strip()
        if not line: continue
        lv, cat, q, ok, w1, w2 = [x.strip() for x in line.split('|')]
        n = norm(q)
        if n in seen: print('DUBLIS (praleista):', q); continue
        if len({ok, w1, w2}) < 3: print('VIENODI VARIANTAI:', q); sys.exit(1)
        seen[n] = {'level': int(lv), 'category': cat, 'question': q, 'options': [ok, w1, w2], 'answer': 0}
        base.append(seen[n]); added += 1
# panašūs klausimai
qs = [norm(q['question']) for q in base]
for i in range(len(qs)):
    for j in range(i+1, len(qs)):
        if difflib.SequenceMatcher(None, qs[i], qs[j]).ratio() > 0.86:
            print('PANAŠŪS:', base[i]['question'], '||', base[j]['question'])
base.sort(key=lambda q: (q['level'], q['category']))
with open('questions.json', 'w', encoding='utf-8') as fh:
    fh.write('[\n' + ',\n'.join('  ' + json.dumps(q, ensure_ascii=False) for q in base) + '\n]\n')
from collections import Counter
print('pridėta', added, 'viso', len(base), dict(sorted(Counter(q['level'] for q in base).items())))
