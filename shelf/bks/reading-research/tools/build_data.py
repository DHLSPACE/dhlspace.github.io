"""Generate public reading data from the curated evidence, Bks and the supplied archive."""

import argparse
import csv
import io
import json
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'data'
HEADERS = ['code', 'region', 'year', 'age', 'metric', 'value', 'unit', 'denominator', 'scope', 'source', 'crosscheck']
PEOPLE_KEYS = ['name', 'en', 'field', 'kind', 'quantity', 'annual', 'year', 'detail', 'bks', 'links']


def write_json(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def write_csv(path, fields, rows):
    with path.open('w', encoding='utf-8-sig', newline='') as file:
        writer = csv.writer(file)
        writer.writerow(fields)
        writer.writerows(rows)


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--archive', type=Path)
args = parser.parse_args()
evidence = json.loads((DATA / 'evidence.json').read_text(encoding='utf-8'))
calibration = json.loads((DATA / 'calibration.json').read_text(encoding='utf-8'))
shelf_script = (ROOT.parent / 'books.mjs').read_text(encoding='utf-8')
base = json.loads(re.search(r'const BASE\s*=\s*(\[[\s\S]*?\]);', shelf_script)[1])
assert len({row['id'] for row in base}) == len(base), 'Duplicate Bks ID'
n = Counter(row['status'] for row in base)
shelf = {
    'total': len(base),
    'statuses': dict(n),
    'formats': dict(Counter(fmt for row in base for fmt in row['format'])),
    'categories': dict(Counter(row['category'] for row in base)),
    'verification': dict(Counter(row['verify'] for row in base)),
    'works': [{k: b.get(k, '') for k in ('id','title','original','category','genre','status')} for b in base],
}

if args.archive:
    with ZipFile(args.archive) as saved:
        model = saved.read('model_inputs.csv').decode('utf-8-sig')
        (DATA / 'legacy-model.csv').write_text(model, encoding='utf-8-sig', newline='')
        sources = list(csv.DictReader(io.StringIO(saved.read('sources.csv').decode('utf-8-sig'))))
        # The original includes a private workspace URL in row 26.
        sources = [row for row in sources if row['tier'] != '个人']
        write_csv(DATA / 'legacy-sources.csv', list(sources[0]), [r.values() for r in sources])

model_rows = list(csv.DictReader(io.StringIO((DATA / 'legacy-model.csv').read_text(encoding='utf-8-sig'))))
assert len(model_rows) == 32 and len({(r['code'],r['age_group']) for r in model_rows}) == 32
model = []
for row in model_rows:
    v = dict(row)
    v['years_to_20'] = int(v['years_to_20'])
    for key in ('low', 'central', 'high'):
        v[key + '_books_per_year'] = float(v[key + '_books_per_year'])
        v[key + '_length_factor'] = float(v[key + '_length_factor'])
    model.append(v)

sources = [{'id': a, 'title': b, 'url': c, 'type': d, 'notes': e} for a,b,c,d,e in evidence['sources']]
source_ids = {src['id'] for src in sources}
assert len(source_ids) == len(sources)
observations = [dict(zip(HEADERS,r,strict=True)) for r in evidence['observations']]
assert len({tuple(r) for r in evidence['observations']}) == len(observations)
assert all(r['source'] in source_ids and (not r['crosscheck'] or r['crosscheck'] in source_ids) for r in observations)
assert all(r['id'] in {b['id'] for b in base} for r in calibration['samples'])

write_json(DATA / 'research.json', {'schema': 1, 'updated':evidence['updated'], 'observations':observations,
           'sources':sources, 'people':evidence['people'], 'calibration':calibration, 'legacyModel':model, 'shelf':shelf})
write_csv(DATA / 'observations.csv', HEADERS, evidence['observations'])
write_csv(DATA / 'sources.csv', list(sources[0]), [r.values() for r in sources])
write_csv(DATA / 'people.csv', PEOPLE_KEYS,
          [[json.dumps(v,ensure_ascii=False) if isinstance(v,list) else v for v in (r.get(k, '') for k in PEOPLE_KEYS)] for r in evidence['people']])
write_csv(DATA / 'shelf.csv', list(shelf['works'][0]), [b.values() for b in shelf['works']])
print(f'{len(observations)} observations, {len(sources)} sources, {len(model)} model rows, {len(base)} shelf entries')
