"""Build Bks recommendations and the standalone Windows reading library."""

from argparse import ArgumentParser
from collections import Counter
from csv import DictReader, DictWriter
from datetime import date
from hashlib import sha256
import json
from pathlib import Path
import re
from shutil import copy2
from tempfile import NamedTemporaryFile
from time import sleep
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlsplit
from urllib.request import Request, urlopen


REPO = Path(__file__).resolve().parents[2]
BKS = REPO / 'shelf' / 'bks'
PUBLIC = BKS / 'recommendations'
LOCAL = REPO / 'Bks' / 'local-knowledge'
RAW = LOCAL / '02-导入与来源'
DEFAULT_PROFILES = ['elon-musk','warren-buffett','bill-gates','charlie-munger','patrick-collison',
                    'sam-altman','naval-ravikant','barack-obama','ray-dalio']
PERSON_ZH = {'Elon Musk':'马斯克 埃隆 伊隆','Warren Buffett':'巴菲特 沃伦','Bill Gates':'比尔 盖茨',
             'Charlie Munger':'查理 芒格','Patrick Collison':'帕特里克 科里森','Sam Altman':'山姆 萨姆 奥尔特曼',
             'Naval Ravikant':'纳瓦尔 拉维坎特','Barack Obama':'奥巴马 贝拉克','Ray Dalio':'瑞 达利欧',
             'Jeff Bezos':'杰夫 贝索斯','Steve Jobs':'史蒂夫 乔布斯','Mark Zuckerberg':'扎克伯格',
             'Stephen King':'斯蒂芬 金','Yuval Noah Harari':'尤瓦尔 赫拉利',
             'Charles Darwin':'达尔文 查尔斯 达尔文','Jensen Huang':'黄仁勋 黃仁勳'}
GOOD = 'https://www.goodbooks.io/people/elon-musk'
BKR = 'https://www.berkshirehathaway.com/letters/letters.html'
PINNED = 'https://github.com/eyalev/awesome-reading-lists/blob/46fca2f020a993b539789befb712168e4dd1eaa5/lists/warren_buffett.md'
READING_EVIDENCE = PUBLIC/'data/reading-evidence.csv'
RELATIONS = {
    'recommended':'本人推荐', 'read':'本人自述读过或评论', 'archive-read':'已读笔记索引',
    'planned':'计划阅读书目', 'mentioned':'本人提及或引用', 'series-praise':'作者作品整体评价',
    'reported':'他人记录', 'editor-list':'出版附录书目',
}


def json_read(path, default=None):
    return json.loads(path.read_text(encoding='utf-8-sig')) if path.exists() else default


def atomic(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, prefix=path.name+'.', suffix='.next',
                            delete=False, mode='w',encoding='utf8',newline='\n') as out:
        next_file = Path(out.name)
        out.write(value)
    try:
        next_file.replace(path)
    finally:
        next_file.unlink(missing_ok=True)


def dump(value, compact=False):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':') if compact else None,
                      indent=None if compact else 2) + '\n'


def normalized(text):
    return ''.join(c for c in unicodedata.normalize('NFKD', text).casefold() if c.isalnum())


def short_title(text):
    return re.split(r'[:：]| \(', text.strip(), maxsplit=1)[0]


def title_key(text):
    return normalized(re.sub(r'^(?:the|a|an)\s+', '', short_title(text), flags=re.I))


def url(value):
    if not isinstance(value, str) or len(value) > 1800 or '\\' in value or re.search(r'\s', value):
        return ''
    try:
        p = urlsplit(value)
        return value if p.scheme in {'http','https'} and p.hostname and not p.username else ''
    except ValueError:
        return ''


def isbn_ok(value):
    return bool(re.fullmatch(r'97[89]\d{10}',value)) and sum(int(n) * (1 if i % 2 == 0 else 3) for i,n in enumerate(value)) % 10 == 0


def author_key(name):
    first = re.split(r'\s*&\s*|\s+and\s+|;|；', name, maxsplit=1)[0].strip()
    first = re.split(r'[（(]',first,maxsplit=1)[0].strip()
    return normalized(first.split()[-1]) if first else ''


def checksum(path):
    return sha256(path.read_bytes()).hexdigest()


def csv_rows(path, delimiter=','):
    if path.exists():
        with path.open(encoding='utf-8-sig', newline='') as file:
            yield from DictReader(file, delimiter=delimiter)


def evidence(source, label, link, original='', note='', dated=''):
    return {'source':source,'label':label,'url':url(link),'original':url(original),'note':note,'date':dated}


def book(title, author, person, source, kind='book', profile=''):
    return {'titleEn':(title or '').strip(), 'titleZh':'', 'authorEn':(author or '').strip(), 'authorZh':'',
            'person':person.strip(), 'personZh':PERSON_ZH.get(person.strip(),''), 'kind':kind,
            'translation':'', 'editions':{}, 'profile':url(profile), 'evidence':[source]}


def edition(row, language, fix, lookup):
    original = row['isbn' + language.title()]
    rejection_url = url(fix.get(language+'RejectedUrl',''))
    if language in fix:
        isbn, source = fix[language]
        if not isbn_ok(isbn):
            raise ValueError('Incorrect curated ISBN: ' + isbn)
        return {'isbn':isbn,'status':'出处已核','url':url(source),'input':original,'inputUrl':rejection_url,
                'inputConflict':bool(fix.get(language+'Rejected')),
                'note':fix.get(language+'Rejected','') or fix.get(language+'Note','')}
    if not original:
        return {'isbn':'','status':'缺代表书号','url':'','input':'','note':''}
    if not isbn_ok(original):
        return {'isbn':'','status':'校验位未通过','url':'','input':original,'note':''}
    detail = lookup.get('ISBN:'+original,{})
    source = url(detail.get('url',''))
    actual = detail.get('title','')
    explicit = fix.get(language+'Rejected','')
    if explicit:
        return {'isbn':'','status':'书目冲突','url':'','input':original,'inputUrl':rejection_url or source,'note':explicit}
    expected = row['title' + language.title()]
    a,b = title_key(expected), title_key(actual)
    title_matches = bool(a and b and (a == b or (len(a) >= 10 and (a in b or b in a))))
    authors = [p.get('name','') for p in detail.get('authors',[]) if isinstance(p,dict)]
    owner = author_key(row['authorEn'])
    author_matches = bool(owner and any(owner == author_key(name) for name in authors))
    if title_matches and author_matches:
        state = '目录相符'
    elif language == 'en' and actual and not title_matches:
        state = '书目冲突'
    else:
        state = '目录待核'
    return {'isbn':original if state != '书目冲突' else '', 'status':state, 'url':source, 'input':original,
            'note':fix.get(language+'Note','') or (('目录题名：'+actual) if actual and state != '目录相符' else '')}


def key_for(item):
    result = title_key(item['titleEn'])
    aliases = {'chapterhouse':'chapterhousedune','stateoftheart':'stateofart',
               'capital':'daskapital','benjaminfranklinanamericanlife':'benjaminfranklin'}
    return (normalized(item['person']),aliases.get(result,result),author_key(item['authorEn']),item['kind'])


def join_record(items,row):
    if not row['titleEn'] or not row['person'] or not row['evidence'][0]['url']:
        return
    key = key_for(row)
    target = items.get(key)
    if target is None:
        row['id'] = row.get('id') or 'r-'+sha256('|'.join(key).encode()).hexdigest()[:16]
        items[key] = row
    else:
        for source in row['evidence']:
            if source not in target['evidence']:
                target['evidence'].append(source)


def mrb_rows(path, inventory):
    profile = json_read(path,{})
    person = profile.get('person',{}).get('name','')
    public = url(profile.get('url',''))
    books = profile.get('books',[])
    if not person or not public or not isinstance(books,list):
        raise ValueError('Unexpected API response in '+path.name)
    inventory.append({'name':person,'total':profile.get('booksCount',len(books)),
                      'captured':len(books),'series':len(profile.get('seriesRecommended',[])),'url':public})
    for item in books:
        origin = url(item.get('quoteSourceUrl',''))
        label = 'API 条目有出处' if origin else 'API 条目待补证'
        yield book(item.get('title',''),item.get('author') or '',person,evidence('mrb',label,public,origin),profile=public)
    for item in profile.get('seriesRecommended',[]):
        yield book(item.get('name',''),'',person,evidence('mrb','系列级线索',public,item.get('url',''),
                   '系列记录用来查阅读顺序；单卷归因需另核。'),kind='series',profile=public)


def add_reading_evidence(table, source_info):
    source_ids = {source['id'] for source in source_info}
    for line, row in enumerate(csv_rows(READING_EVIDENCE), 2):
        relation = row['relation']
        if (not all(row[key] for key in ('person','title','author','locator')) or
                row['source'] not in source_ids or relation not in RELATIONS or
                row['kind'] not in {'book','series'} or not url(row['url'])):
            raise ValueError(f'Invalid reading evidence on line {line}')
        source = evidence(row['source'],RELATIONS[relation],row['url'],note=row['note'],dated=row['date'])
        source.update(relation=relation,locator=row['locator'])
        if row['publication']:
            source['publication'] = row['publication']
        if row['listedAuthor'] and row['listedAuthor'] != row['author']:
            source['listedAuthor'] = row['listedAuthor']
        item = book(row['title'],row['author'],row['person'],source,kind=row['kind'])
        join_record(table,item)


def make_dataset():
    source_info = json_read(PUBLIC/'data/sources.json')
    raw_meta = [{'file':p.name,'sha256':checksum(p),'bytes':p.stat().st_size}
                for p in sorted(RAW.iterdir()) if p.is_file() and p.suffix in {'.csv','.json','.md','.LICENSE'}]
    fixes = json_read(PUBLIC/'data/review.json')
    library = json_read(RAW/'openlibrary-isbns.json',{})
    base_script = (BKS/'books.mjs').read_text(encoding='utf8')
    base = json.loads(re.search(r'const BASE\s*=\s*(\[[\s\S]*?\]);',base_script)[1])
    shelf = {(title_key(x['original']),author_key(x['author'])):x['id'] for x in base if x.get('original')}
    table, inventory, seed = {}, [], []
    for row in csv_rows(PUBLIC/'data/musk66.tsv','|'):
        fix = fixes.get(row['id'],{})
        item = book(row['titleEn'],fix.get('authorEn',row['authorEn']),'Elon Musk',
                    evidence('goodbooks','Good Books 书单线索',GOOD),profile=GOOD)
        item.update(id='musk-'+row['id'].zfill(2),seed=int(row['id']),titleZh=fix.get('titleZh',row['titleZh']),
                    authorZh=fix.get('authorZh',row['authorZh']),translation=fix.get('translation',row['translation']))
        if fix.get('aliases'):
            item['aliases']=fix['aliases']
        item['editions'] = {lang:edition(row,lang,fix,library) for lang in ('en','zh')}
        if 'evidence' in fix:
            label,link,note = fix['evidence']
            item['evidence'].insert(0,evidence('firsthand',label,link,note=note))
        seed.append(item)
        join_record(table,item)
    if len(seed) != 66 or len(table) != 66:
        raise ValueError('Expected 66 distinct supplied works.')
    seed_by_title = {title_key(x['titleEn']):x for x in seed}
    for path in sorted(RAW.glob('mrb-*.json')):
        for item in mrb_rows(path,inventory):
            original = seed_by_title.get(title_key(item['titleEn'])) if item['person']=='Elon Musk' and item['kind']=='book' else None
            if original and author_key(item['authorEn']) == author_key(original['authorEn']):
                original['evidence'].extend(s for s in item['evidence'] if s not in original['evidence'])
            else:
                join_record(table,item)
    for row in csv_rows(RAW/'shelf-evidence.csv'):
        source = evidence('shelf',row['evidence_label'],'https://www.shelfevidence.com/data/',row['source_url'],dated=row['source_date'])
        join_record(table,book(row['book'],row['author'],row['person'],source))
    for row in csv_rows(RAW/'from-the-greats.csv'):
        source = evidence('greats',row['strength'],row['person_url'] or 'https://www.fromthegreats.com/data',
                          row['source_url'],dated=row['source_date'])
        join_record(table,book(row['book_title'],row['book_author'],row['person_name'],source,profile=row['person_url']))
    archive = RAW/'warren_buffett.md'
    if archive.exists():
        pattern = r'^- \*\*(.+?)\*\* — ((?:[A-Z]\.\s+|[^.\n])+?)\.(?:\s|$)'
        for title, author in re.findall(pattern,archive.read_text(encoding='utf8'),re.M):
            source = evidence('github','GitHub 整理线索',PINNED,BKR,note='上游指向股东信总入口，实际逐本证据需定位。')
            join_record(table,book(title,author,'Warren Buffett',source))

    add_reading_evidence(table, source_info)
    records = list(table.values())
    for item in records:
        item['evidence'].sort(key=lambda source: not source.get('relation'))
        shelf_key = (title_key(item['titleEn']),author_key(item['authorEn']))
        if item['kind'] == 'book' and shelf_key in shelf:
            item['bks'] = shelf[shelf_key]
    counts = Counter(item['source'] for r in records for item in r['evidence'])
    return {'schema':1,'updated':date.today().isoformat(),'records':records,'sources':source_info,
            'profiles':inventory,'raw':raw_meta,'sourceCounts':dict(counts)}


def spreadsheet_safe(value):
    value = str(value or '')
    return "'" + value if value.startswith(('=','+','-','@','\t','\r')) else value


def export_csv(path, records, *, reading_evidence=True):
    with path.open('w',encoding='utf-8-sig',newline='') as file:
        edition_fields = {'':'isbn','Status':'status','Original':'input','Url':'url','OriginalUrl':'inputUrl','Note':'note'}
        keys = ['id','person','personZh','titleEn','titleZh','authorEn','authorZh','kind','translation']
        keys += ['isbn'+lang+suffix for lang in ('En','Zh') for suffix in edition_fields]
        keys += ['bks','sources','sourceUrls']
        if reading_evidence:
            keys += ['evidenceTypes','evidenceLocations']
        writer = DictWriter(file,fieldnames=keys)
        writer.writeheader()
        for r in records:
            data = {k:r.get(k,'') for k in keys}
            for lang in ('En','Zh'):
                version = r['editions'].get(lang.lower(),{})
                for suffix, field in edition_fields.items():
                    data['isbn'+lang+suffix] = version.get(field,'')
            data['sources'] = ' | '.join(dict.fromkeys(s['source'] for s in r['evidence']))
            data['sourceUrls'] = ' | '.join(dict.fromkeys(u for e in r['evidence'] for u in (e['url'],e['original']) if u))
            if reading_evidence:
                data['evidenceTypes'] = ' | '.join(dict.fromkeys(e['label'] for e in r['evidence'] if e.get('relation')))
                data['evidenceLocations'] = ' | '.join(dict.fromkeys(e['locator'] for e in r['evidence'] if e.get('locator')))
            writer.writerow({k:spreadsheet_safe(v) for k,v in data.items()})


def local_files(data):
    library = LOCAL/'01-书目数据'
    notes = LOCAL/'03-个人笔记'
    library.mkdir(parents=True,exist_ok=True)
    notes.mkdir(parents=True,exist_ok=True)
    (LOCAL/'04-本地电子书').mkdir(exist_ok=True)
    settings=LOCAL/'profiles.json'
    if not settings.exists():
        atomic(settings,dump(DEFAULT_PROFILES))
    for filename in ('Refresh-Recommendations.cmd','Add-Person.cmd'):
        template = Path(__file__).with_name(filename)
        target = LOCAL/filename
        if not target.exists() or target.read_bytes()!=template.read_bytes():
            copy2(template,target)
    copy2(Path(__file__).with_name('README.local.md'),LOCAL/'README.md')
    atomic(library/'catalog.json',dump(data,True))
    export_csv(library/'recommendations.csv',data['records'])
    copy2(PUBLIC/'data/musk66.tsv',library/'musk66-input.tsv')
    copy2(PUBLIC/'data/review.json',library/'musk66-review.json')
    if READING_EVIDENCE.exists():
        copy2(READING_EVIDENCE,library/READING_EVIDENCE.name)
    rows = [r for r in data['records'] if r.get('seed')]
    export_csv(library/'musk66-reviewed.csv',rows,reading_evidence=False)
    index = ['# 马斯克相关书单 / 66 条', '', '从书目进入笔记模板。来源和 ISBN 状态可在离线检索页面展开。','']
    for r in rows:
        name = r['id']+'.md'
        index.append(f"- [{r['titleZh']} · {r['titleEn']}](../03-个人笔记/{name})")
        path = notes/name
        if not path.exists():
            links = '\n'.join(f"- [{s['label']}]({s['original'] or s['url']})" for s in r['evidence'])
            atomic(path,f"# {r['titleZh']}\n\n{r['titleEn']} · {r['authorZh']}\n\n{links}\n\n## 阅读笔记\n\n")
    atomic(library/'Elon-Musk.md','\n'.join(index)+'\n')
    html = (PUBLIC/'index.html').read_text(encoding='utf8')
    css = '\n'.join(part.read_text(encoding='utf8') for part in (BKS/'ui/theme.css',PUBLIC/'catalog.css'))
    html = re.sub(r'<link rel="stylesheet"[^>]*>', '', html)
    html = re.sub(r'<script [^>]*src="[^"]+"[^>]*></script>', '', html)
    embedded = dump(data,True).replace('<','\\u003c')
    theme = (BKS/'ui/theme.js').read_text(encoding='utf8')
    catalog = (PUBLIC/'catalog.mjs').read_text(encoding='utf8').replace('export async function init', 'async function init', 1)
    scripts = f'<script>{theme}</script><script>{catalog}\ndocument.addEventListener("DOMContentLoaded", () => init(document, new URL(location.href)));</script>'
    html = html.replace('</head>','<style>'+css+'</style><script>window.BKS_RECOMMENDATIONS='+embedded+';window.BKS_OFFLINE=true;</script>'+scripts+'</head>')
    html = html.replace('href="../reading-research/"','href="https://162383.xyz/shelf/bks/reading-research/"').replace('href="../"','href="https://162383.xyz/shelf/bks/"')
    html = html.replace('href="./sources/"','href="./README.md"').replace('href="./data/musk66-reviewed.csv"','href="./01-书目数据/musk66-reviewed.csv"')
    html = html.replace('href="./data/reading-evidence.csv"','href="./01-书目数据/reading-evidence.csv"')
    html = html.replace('href="./" aria-current="page"','href="./Open-Reading-Library.html" aria-current="page"')
    atomic(LOCAL/'Open-Reading-Library.html',html)


def refresh(requested=None):
    path = LOCAL/'profiles.json'
    if not path.exists():
        atomic(path,dump(DEFAULT_PROFILES))
    slugs = json_read(path)
    if not isinstance(slugs,list) or not 0 < len(slugs) <= 30 or not all(isinstance(s,str) and re.fullmatch(r'[a-z0-9-]{2,70}',s) for s in slugs):
        raise ValueError('profiles.json 必须是 1–30 个小写人物 slug 的数组。')
    slugs = [requested] if requested else slugs
    updated = []
    for slug in dict.fromkeys(slugs):
        address = f'https://mostrecommendedbooks.com/api/v1/people/{quote(slug)}?limit=100'
        request = Request(address, headers={'User-Agent':'BksReadingLibrary/1.0','Accept':'application/json'})
        target = RAW/f'mrb-{slug}.json'
        try:
            for attempt in range(2):
                try:
                    with urlopen(request,timeout=15) as reply:
                        if urlsplit(reply.geturl()).hostname != 'mostrecommendedbooks.com':
                            raise ValueError('Unexpected API redirect')
                        body = reply.read(4*1024*1024+1)
                    break
                except HTTPError as err:
                    retry = (err.headers.get('Retry-After') or '').strip()
                    if err.code != 429 or attempt or not retry.isdigit() or int(retry)>120:
                        raise
                    sleep(max(1,int(retry)))
            if len(body)>4*1024*1024:
                raise ValueError('API response too large')
            data=json.loads(body)
            if not isinstance(data.get('books'),list) or not data.get('person',{}).get('name') or not url(data.get('url','')):
                raise ValueError('Invalid official API response')
            atomic(target,dump(data))
            updated.append(slug)
            print(f"{slug}: {len(data['books'])}/{data.get('booksCount','?')} books",flush=True)
        except (ValueError,URLError,TimeoutError) as error:
            print(f'{slug}: {error}. Existing snapshot retained.',flush=True)
            if getattr(error,'code',None) in {403,429}:
                break
        sleep(1.15)
    return updated


def add_person():
    raw = input('MRB person-page URL or English name: ').strip()
    if raw.lower().startswith(('http:','https:')):
        parts = urlsplit(raw)
        if parts.netloc not in {'mostrecommendedbooks.com','www.mostrecommendedbooks.com'}:
            raise ValueError('请粘贴 Most Recommended Books 的人物页。')
        match = re.fullmatch(r'/people/([a-z0-9-]+?)(?:-recommended-books)?/?',parts.path)
        if not match:
            raise ValueError('人物页路径无效。')
        slug = match[1]
    else:
        slug = re.sub(r'[^a-z0-9]+','-',raw.casefold()).strip('-')
    if not re.fullmatch(r'[a-z0-9-]{2,70}',slug):
        raise ValueError('请输入人物的英文名。')
    if not refresh(slug):
        raise SystemExit('API 未能确认该人物，旧数据保留。')
    profiles = LOCAL/'profiles.json'
    names = json_read(profiles, DEFAULT_PROFILES)
    if slug not in names:
        atomic(profiles,dump([*names,slug]))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--refresh',action='store_true')
    parser.add_argument('--add-person',action='store_true')
    parser.add_argument('--publish-files',action='store_true')
    args = parser.parse_args()
    RAW.mkdir(parents=True,exist_ok=True)
    if args.refresh:
        if not refresh():
            raise SystemExit('本次没有更新任何人物，现有本地文件保留。')
    if args.add_person:
        add_person()
    if not (RAW/'shelf-evidence.csv').exists() and not args.publish_files and (PUBLIC/'data/catalog.json').exists():
        data = json_read(PUBLIC/'data/catalog.json')
        if args.refresh or args.add_person:
            refreshed={}
            inventory=[]
            for path in sorted(RAW.glob('mrb-*.json')):
                for row in mrb_rows(path,inventory):
                    join_record(refreshed,row)
            people={entry['name'] for entry in inventory}
            items={}
            for row in data['records']:
                if row['person'] in people:
                    row['evidence']=[source for source in row['evidence'] if source['source']!='mrb']
                if row['evidence']:
                    items[key_for(row)]=row
            for row in refreshed.values():
                join_record(items,row)
            data['profiles']=[entry for entry in data['profiles'] if entry['name'] not in people]+inventory
            data['records']=list(items.values())
            data['updated']=date.today().isoformat()
    else:
        data = make_dataset()
    local_files(data)
    musk=[r for r in data['records'] if r.get('seed')]
    if args.publish_files:
        atomic(PUBLIC/'data/catalog.json',dump(data,True))
        export_csv(PUBLIC/'data/musk66-reviewed.csv',musk,reading_evidence=False)
    print(f"{len(data['records'])} person/work records, {len(musk)} supplied books, {len(data['profiles'])} API profiles.")
    print(LOCAL/'Open-Reading-Library.html')


if __name__ == '__main__':
    main()
