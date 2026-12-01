"""Count visible spine text in explicitly paired, locally owned EPUB editions."""

import argparse
import csv
import hashlib
import json
import re
from html.entities import html5
from pathlib import Path
from posixpath import dirname, join, normpath
from statistics import median, quantiles
from urllib.parse import unquote, urlsplit
from zipfile import BadZipFile, ZipFile
from xml.etree import ElementTree as ET


PAIRS = [
    ('bks-034', '老友、爱人和大麻烦', 'Friends, Lovers*', 'source/original/*.epub', 'output/*全书*中文*.epub'),
    ('bks-066', '华尔街的恶魔天才', 'Dark Genius*', '*.epub', '全书简体中文EPUB/*.epub'),
    ('bks-065', '第一大亨', 'The First Tycoon*', '*.epub', '合订本/*.epub'),
    ('bks-070', '查尔斯·达尔文传（第二卷）', 'Charles Darwin - The Power*', 'source/original.epub', 'output/*全书合并*.epub'),
    ('bks-076', '查尔斯·达尔文传（第一卷）', 'Charles Darwin - Voyaging*', 'source/original.epub', 'output/*全书*.epub'),
    ('bks-077', '亨利八世：国王与宫廷', 'Henry VIII*', 'source/original/*.epub', 'merge/final_2026-11-08/output/*.epub'),
    ('bks-072', '空气的炼金术', 'The Alchemy of Air', 'source/original.epub', 'output/*全书*.epub'),
    ('bks-071', '炼金术时代', 'The Age of Alchemy*', 'source/original.epub', 'output/*全书*.epub'),
    ('bks-093', '法拉第、麦克斯韦与电磁场', 'Faraday, Maxwell*', '*.epub', 'merge/output/*全书*.epub'),
    ('bks-094', '苯胺紫', 'Mauve*', '*.epub', 'merge/output/*全书*.epub'),
    ('bks-095', '死于理性：拉瓦锡与法国大革命', 'Lavoisier*', '*.epub', 'output/*简体中文*.epub'),
    ('bks-096', '供应链战争', 'Material World*', 'Material World*.epub', 'output/*简体中文*.epub'),
    ('bks-092', '科学简史', 'The scientists*', '*.epub', 'output/*阅读版*.epub'),
    ('bks-082', '罗莎琳德·富兰克林', 'Rosalind Franklin*', '*.epub', 'merge/output/*全书*.epub'),
    ('bks-040', '十亿美元分子', 'The Billion Dollar Molecule', '*.epub', 'merge/output/*全书*.epub'),
    ('bks-009', '沃尔特·迪士尼传', 'Walt Disney', 'source_package/original/*.epub', 'merge/output/*全书*中文译本*.epub'),
    ('bks-038', '美国法律史', 'A History of American Law*', 'source/original/*.epub', 'merge/output/*全书*.epub'),
]

HAN = re.compile(r'[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\U00020000-\U000323af]')
WORD = re.compile(r"[A-Za-z]+(?:[’'-][A-Za-z]+)*")
EXCLUDED = {'script', 'style', 'nav', 'head', 'svg', 'math', 'rt', 'rp', 'noscript'}


def read_xml(archive, name):
    raw = archive.read(name)
    try:
        return ET.fromstring(raw)
    except ET.ParseError:
        def named_entity(match):
            key = match[1].decode('ascii') + ';'
            return html5[key].encode('utf-8') if key in html5 and key not in {'amp;', 'gt;', 'lt;', 'apos;', 'quot;'} else match[0]
        return ET.fromstring(re.sub(rb'&([a-zA-Z][a-zA-Z0-9]+);', named_entity, raw))


def local_name(node):
    return node.tag.split('}')[-1].lower() if isinstance(node.tag, str) else ''


def one(base, pattern):
    choices = sorted(base.glob(pattern))
    if len(choices) != 1:
        raise ValueError(f'{base.name}/{pattern} matched {len(choices)} files')
    return choices[0]


def normalized_text(node):
    if not local_name(node) or local_name(node) in EXCLUDED or 'hidden' in node.attrib or node.get('aria-hidden') == 'true':
        return ''
    text = [node.text or '']
    for child in node:
        text.extend([normalized_text(child), child.tail or ''])
    return ' ' + ''.join(text) + ' ' if local_name(node) in {'p','section','article','div','br','li','td','h1','h2','h3','h4','blockquote'} else ''.join(text)


def epub(path):
    with ZipFile(path) as archive:
        container = read_xml(archive, 'META-INF/container.xml')
        package_path = container.find('.//{*}rootfile').get('full-path')
        package = read_xml(archive, package_path)
        manifest = {e.get('id'): e for e in package.find('{*}manifest')}
        items = []
        visited = set()
        for entry in package.findall('{*}spine/{*}itemref'):
            info = manifest[entry.get('idref')]
            if entry.get('linear') == 'no' or 'nav' in info.get('properties', '').split() or info.get('media-type') not in {'application/xhtml+xml', 'text/html'}:
                continue
            name = normpath(join(dirname(package_path), unquote(urlsplit(info.get('href')).path)))
            if name in visited:
                continue
            visited.add(name)
            xml = read_xml(archive, name)
            body = xml.find('.//{*}body')
            if body is None:
                continue
            headings = [e for e in body.iter() if local_name(e) in {'h1', 'h2', 'h3'}]
            heading = ' '.join(' '.join(e.itertext()).strip() for e in headings[:2])
            text = normalized_text(body)
            items.append((name, ' '.join(heading.split())[:75], len(HAN.findall(text)), len(WORD.findall(text))))
        return items


def distribution(values):
    q1, _, q3 = quantiles(values, n=4, method='inclusive')
    return {'min': min(values), 'p25': q1, 'median': median(values), 'p75': q3, 'max': max(values)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('library', type=Path)
    parser.add_argument('--inspect', action='store_true')
    args = parser.parse_args()
    root = Path(__file__).resolve().parent.parent
    rules_path = root / 'data' / 'calibration-rules.json'
    rules = json.loads(rules_path.read_text(encoding='utf-8')) if rules_path.exists() else {}
    out = []
    for book_id, title, directory, en_pattern, zh_pattern in PAIRS:
        try:
            project = one(args.library, directory)
            paths = [one(project, p) for p in (en_pattern, zh_pattern)]
            spines = [epub(p) for p in paths]
        except (ValueError, BadZipFile, ET.ParseError, KeyError) as error:
            if book_id in rules:
                raise
            if args.inspect:
                print(book_id, 'SKIP', type(error).__name__, error)
            continue
        if args.inspect:
            for language, spine in zip(('en','zh'), spines):
                print(book_id, title, language, ' | '.join(f'{i+1}:{Path(n).name}:{h}:{z}/{e}' for i,(n,h,z,e) in enumerate(spine)))
        if book_id not in rules:
            continue
        rule = rules[book_id]
        if any(len(s) != n for s,n in zip(spines,rule['spineLengths'])):
            raise ValueError(f'{book_id} spine has changed. Recheck chapter ranges before recalibrating.')
        selected = [[s[i-1] for first,last in rule[lang] for i in range(first,last+1)] for lang,s in zip(('en','zh'),spines)]
        words = sum(r[3] for r in selected[0])
        han = sum(r[2] for r in selected[1])
        out.append({'id':book_id,'title':title,'zhChars':han,'enWords':words,'ratio':round(han/words,4),
                    'scope':rule['scope'],'basis':rule['basis'],'files':list(map(len,selected)),
                    'sha256':[hashlib.sha256(p.read_bytes()).hexdigest() for p in paths], 'useForRatio':rule.get('useForRatio',True)})
    if args.inspect:
        return
    eligible = [r for r in out if r['useForRatio']]
    summary = {'measurement':'中英 EPUB 配对正文；按作品等权', 'n':len(eligible),
               'zh':distribution([r['zhChars'] for r in eligible]), 'en':distribution([r['enWords'] for r in eligible]),
               'ratio':distribution([r['ratio'] for r in eligible])}
    summary['standardZh'] = round(summary['zh']['median']/10000)*10000
    summary['conversionRatio'] = round(summary['ratio']['median'],2)
    summary['standardEn'] = round(summary['standardZh']/summary['conversionRatio']/1000)*1000
    (root/'data'/'calibration.json').write_text(json.dumps({'summary':summary,'samples':out},ensure_ascii=False,indent=2)+'\n', encoding='utf-8')
    with (root/'data'/'calibration.csv').open('w',encoding='utf-8-sig',newline='') as file:
        fields = ['id','title','zhChars','enWords','ratio','scope','basis','files','sha256','useForRatio']
        writer = csv.DictWriter(file, fields)
        writer.writeheader()
        writer.writerows(out)
    print(json.dumps(summary,ensure_ascii=False))


if __name__ == '__main__':
    main()
