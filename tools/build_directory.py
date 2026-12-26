"""Build one public folder tree for the home and project indexes."""
from html import escape, unescape
from pathlib import PurePosixPath
import re

# Only canonical navigation roots. Never walk the source checkout, aliases or archives.
ROOTS = ('business', 'cii', 'life', 'projects', 'sc', 'sch-doc', 'si')
FILES = ('sch-doc/help.html', 'sch-doc/snapshot-guide.html',
         'si/research/chapters.html', 'sc/lab/bimetallic/guide.html')
TITLES = {
    'business':'商业与化工研究', 'cps':'化工过程安全知识库 CPS', 'cedc':'化工设计竞赛', 'business/cedc/2027/team':'苯胺设计图册与队名统计', '2027':'苯胺的清洁生产',
    'references':'文献与书目', 'awards':'历届获奖', 'anthropic':'Anthropic 财报研究',
    'us-stocks':'美股与资金线路', 'wise-ifast':'Wise 与 iFAST',
    'cii':'化工企业研究 · CEB', 'life':'学习与个人藏架', 'school':'学习资料',
    'semester':'课程与教材', 'shelf':'个人藏架', 'bks':'个人藏书', 'fl':'影视库',
    'knowledge':'知识与研究', 'reading-research':'阅读研究', 'recommendations':'名人书单',
    'sources':'资料来源', 'business-reading':'商业参考书单','Energy':'能源与技术史',
    'life/shelf/bks/research':'化工、技术与文明', 'benchmarks':'各地调查',
    'people':'名人阅读', 'conversion':'字数换算', 'planner':'年龄模拟',
    'life/shelf/bks/reading-research/shelf':'书架与记录', 'data-center':'数据与方法',
    'projects':'项目目录','study-tools':'开源学习工具', 'sc':'学术人物研究',
    'network':'学术关系网络', 'lab':'实验学习', 'bimetallic':'双金属催化实验',
    'guide.html':'实验指南', 'sch-doc':'化工研途', 'help.html':'使用帮助',
    'snapshot-guide.html':'快照指南', 'si':'竞业限制与 AI 人才流动',
    'si/research':'专题研究','chapters.html':'专题章节',
}

def render_directory(out):
    tree, pages = {}, {}
    for root in ROOTS:
        for page in sorted((out / root).rglob('index.html')):
            key = page.parent.relative_to(out).as_posix()
            if 'archive' in page.relative_to(out).parts:
                continue
            pages[key] = page
    for name in FILES:
        pages[name] = out / name
    for key in pages:
        branch = tree
        for part in PurePosixPath(key).parts:
            branch = branch.setdefault(part, {})

    def render(nodes, parent=''):
        items = []
        for name, children in sorted(nodes.items()):
            key = parent + name
            title = TITLES.get(key, TITLES.get(name))
            if not title:
                doc = pages[key].read_text(encoding='utf8') if key in pages else ''
                match = re.search(r'<title>([^<]+)</title>', doc, re.I)
                title = re.split(r'[·｜|]', unescape(match[1]))[0].strip() if match else name
            suffix = '' if key in FILES else '/'
            caption = f'<span>{escape(name + suffix)}</span><small>{escape(title)}</small>'
            href = '/' + escape(key + suffix, quote=True)
            if children:
                jump = f'<a href="{href}" aria-label="打开{escape(title)}">打开 ↗</a>' if key in pages else ''
                row = f'<details><summary>{caption}</summary>{render(children, key + "/")}</details>{jump}'
            else:
                row = f'<a href="{href}">{caption}<i aria-hidden="true">↗</i></a>'
            items.append(f'<li>{row}</li>')
        return '<ul>' + '\n'.join(items) + '</ul>'

    folders = render(tree)
    for path, title in [('index.html','站点目录'),('projects/index.html','项目目录')]:
        page = out / path
        source = page.read_text(encoding='utf8')
        marker = '<!-- station-directory -->'
        if source.count(marker) != 1:
            raise ValueError(f'Expected one directory marker in {path}')
        html = f"""<div class="folder-index">
  <div class="folder-tools">
    <h1>{title}</h1>
    <button type="button" hidden>全部展开</button>
    <input type="search" aria-label="搜索目录" placeholder="名称或路径" hidden>
  </div>
  <nav aria-label="{title}">{folders}</nav>
  <p hidden role="status">没有匹配的目录。<button type="button">清空搜索</button></p>
</div>"""
        page.write_text(source.replace(marker, html), encoding='utf8', newline='\n')
