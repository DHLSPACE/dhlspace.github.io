"""Build FL's compact public data from pinned repository files and reviewed pages."""

from argparse import ArgumentParser
from collections import defaultdict
from csv import DictReader, DictWriter
from datetime import date
from hashlib import sha256
from html import unescape
import json
from pathlib import Path
import re
import unicodedata
from urllib.parse import urljoin


ROOT = Path(__file__).resolve().parent.parent
FL = ROOT / "shelf" / "fl"
OUT = FL / "lists" / "data"
BFI = "https://www.bfi.org.uk"
CRITICS = BFI + "/sight-and-sound/greatest-films-all-time"
DIRECTORS = BFI + "/sight-and-sound/directors-100-greatest-films-all-time"
AFI = "https://www.afi.com/afis-100-years-100-movies-10th-anniversary-edition/"
AFI_WIKI = "https://en.wikipedia.org/wiki/AFI%27s_100_Years...100_Movies_(10th_Anniversary_Edition)"
BBC_FILM = "https://www.bbc.com/culture/article/20160819-the-21st-centurys-100-greatest-films"
BBC_TV = "https://www.bbc.com/culture/article/20211015-the-100-greatest-tv-series-of-the-21st-century"
AWARDS = "https://awardsdatabase.oscars.org/"
PEOPLE = {
    "martin-scorsese": "马丁·斯科塞斯",
    "guillermo-del-toro": "吉尔莫·德尔·托罗",
    "bong-joon-ho": "奉俊昊",
    "edgar-wright": "埃德加·赖特",
    "wes-anderson": "韦斯·安德森",
    "wim-wenders": "维姆·文德斯",
    "barry-jenkins": "巴里·詹金斯",
    "martin-mcdonagh": "马丁·麦克唐纳",
    "robert-eggers": "罗伯特·艾格斯",
    "mike-leigh": "迈克·李",
}
METRICS = {
    "rt": {"label": "烂番茄影评人", "max": 100, "column": "RottenTomatoes"},
    "rtUser": {"label": "烂番茄观众", "max": 100, "column": "RottenTomatoes_User"},
    "mc": {"label": "Metacritic 影评人", "max": 100, "column": "Metacritic"},
    "mcUser": {"label": "Metacritic 用户", "max": 10, "column": "Metacritic_User"},
    "fd": {"label": "Fandango 显示星级", "max": 5, "column": "Fandango_Stars"},
    "fdRaw": {"label": "Fandango 原评分", "max": 5, "column": "Fandango_Ratingvalue"},
}


def plain(markup):
    return " ".join(unescape(re.sub(r"<[^>]*>", "", markup)).split())


def title_key(value):
    text = unicodedata.normalize("NFKD", value.casefold())
    return "".join(char for char in text if char.isalnum())


def read(path):
    return path.read_text(encoding="utf-8-sig")


def csv_data(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        yield from DictReader(file)


def first_year(value):
    match = re.search(r"\b(18\d\d|19\d\d|20\d\d)\b", value)
    return int(match[1]) if match else None


def cards(markup):
    sections = re.findall(r'<article[^>]+PreviewCard__Article[^>]*>(.*?)</article>', markup, re.S)
    for card in sections:
        link = re.search(r'<a href="(/film/[^"]+)"', card)
        title = re.search(r'<h1[^>]*>(.*?)</h1>', card, re.S)
        rank = re.search(r'<p[^>]*ResultsPage__Rank[^>]*>(.*?)</p>', card, re.S)
        byline = re.findall(r'<p[^>]*ResultsPage__P-[^>]*>(.*?)</p>', card, re.S)
        if title and rank:
            yield (int(plain(rank[1]).strip("= ")), plain(title[1]),
                   first_year(plain(byline[0])) if byline else None,
                   plain(byline[1]).removeprefix("Directed by ") if len(byline) > 1 else "",
                   urljoin(BFI, link[1]) if link else "")


def ballot(markup):
    table = re.search(r'<h2>Voted for</h2>.*?<tbody>(.*?)</tbody>', markup, re.S)
    for row in re.findall(r'<tr[^>]*>(.*?)</tr>', table[1], re.S):
        title, year, director = re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)
        link = re.search(r'href="(/film/[^"]+)"', title)
        yield plain(title), first_year(plain(year)), plain(director), urljoin(BFI, link[1]) if link else ""


def afilist(markup):
    table = next(part for part in re.findall(r'<table\b.*?</table>', markup, re.S) if "10th anniversary list (2007)" in part)
    for row in re.findall(r'<tr\b[^>]*>(.*?)</tr>', table, re.S)[1:]:
        rank, title, director, year, *_ = re.findall(r'<t[dh]\b[^>]*>(.*?)</t[dh]>', row, re.S)
        yield int(plain(rank).rstrip(".")), plain(title), first_year(plain(year)), plain(director)


def bbclist(markup, television=False):
    paragraphs = re.findall(r'<p\b[^>]*Paragraph-styles__ParagraphStyled[^>]*>(.*?)</p>', markup, re.S)
    pattern = (r'^(\d{1,3})\.?=?\s+(.+?)\s+\((\d{4})(?:[\s–—-].*)?\)$' if television else
               r'^(\d{1,3})\.\s+(.+?)\s+\((.+),\s*(\d{4})\)$')
    for paragraph in paragraphs:
        if match := re.fullmatch(pattern, plain(paragraph)):
            if television:
                rank, title, year = match.groups()
                yield int(rank), title, int(year), ""
            else:
                rank, title, director, year = match.groups()
                yield int(rank), title, int(year), director


def winner(markup):
    category = re.search(r'>Best Picture</div>.*?field--name-field-honoree-type winner">Winner</div>'
                         r'.*?field--name-field-award-film[^>]+>(.*?)</div>', markup, re.S)
    return plain(category[1])


class Collection:
    def __init__(self, local_catalog):
        self.films = {}
        self.aliases = defaultdict(set)
        self.local_catalog = {film["id"]: film for film in local_catalog}
        self.local_names = defaultdict(set)
        for film in local_catalog:
            for alias in {film["title"], film["original"], *film["aliases"]}:
                if alias:
                    self.local_names[title_key(alias)].add(film["id"])

    def films_in(self, title, year, media, near):
        key = title_key(title)
        matches = set()
        for film_id in self.aliases[media, key]:
            film_year = self.films[film_id].get("year")
            if film_year == year or (not year and near and film_year and 0 <= near - film_year <= 2):
                matches.add(film_id)
        for film_id in self.local_names[key]:
            film = self.local_catalog[film_id]
            film_year = film.get("year")
            is_series = any(kind in film["format"] for kind in ("剧集", "综艺", "电视"))
            if (media == "剧集") != is_series or not film_year:
                continue
            if film_year == year or (not year and near and 0 <= near - film_year <= 2):
                matches.add(film_id)
        return matches

    def add(self, title, year=None, director="", media="电影", near=None):
        if not title.strip():
            raise ValueError("Missing film title")
        key = title_key(title)
        matches = self.films_in(title, year, media, near)
        if len(matches) == 1:
            film_id = matches.pop()
        else:
            identity = f"{media}|{key}|{year or near or ''}"
            film_id = "list-" + sha256(identity.encode()).hexdigest()[:16]
        item = self.films.get(film_id)
        local = self.local_catalog.get(film_id)
        if item is None:
            film_title = local["title"] if local else title
            alternatives = [name for name in dict.fromkeys([title, *(local["aliases"] if local else [])]) if name != film_title]
            item = {"id": film_id, "title": film_title, "year": local["year"] if local else year, "media": media}
            if alternatives:
                item["aliases"] = alternatives
            self.films[film_id] = item
        elif title != item["title"] and title not in item.get("aliases", []):
            item.setdefault("aliases", []).append(title)
        if director and "director" not in item:
            item["director"] = director
        for alias in [title, item["title"], *item.get("aliases", [])]:
            self.aliases[media, title_key(alias)].add(film_id)
        return film_id


def build(inputs):
    personal = json.loads(read(FL / "catalog.json"))["works"]
    collection = Collection(personal)
    lists = []
    def add_list(id_, title, category, period, url, description, entries):
        if not entries or len({e["work"] for e in entries}) != len(entries):
            raise ValueError(f"Empty or duplicate entries in {id_}")
        lists.append(dict(id=id_, title=title, category=category, period=period, url=url, description=description, entries=entries))

    def html(name):
        return read(inputs / (name + ".html"))

    # Preserve official tied ranks; the GitHub table uses a different rank convention.
    votes = {(title_key(r["title "]), first_year(r["year"])): int(r["critic_votes"])
             for r in csv_data(inputs / "ss-dataset.csv") if r["critic_votes"].isdigit()}
    for id_, name, page, count in [
        ("bfi-critics", "BFI 影评人百年电影榜", CRITICS, 264),
        ("bfi-directors", "BFI 导演百年电影榜", DIRECTORS, 104),
    ]:
        entries = []
        for rank, title, year, director, link in sorted(cards(html(id_)), key=lambda row: row[0]):
            media = "剧集" if title_key(title) == "twinpeaksthereturn" else "电影"
            row = dict(work=collection.add(title, year, director, media), rank=rank)
            if link:
                row["link"] = link
            vote = votes.get((title_key(title), year)) if id_ == "bfi-critics" else None
            if vote is not None:
                row["votes"] = vote
            entries.append(row)
        assert len(entries) == count, (id_, len(entries))
        add_list(id_, name, "poll", "2022", page, "原榜单保留并列。"
                 + ("票数由 GitHub 数据按片名及年份补入。" if id_ == "bfi-critics" else ""), entries)

    for id_, name, period, page, items in [
        ("afi", "AFI 百年百片 · 十周年版", "2007", AFI, list(afilist(html("afi-wiki")))),
        ("bbc", "BBC 21 世纪百佳电影", "2016", BBC_FILM, sorted(bbclist(html("bbc")), key=lambda row: row[0])),
        ("bbc-tv", "BBC 21 世纪百佳剧集", "2021", BBC_TV, list(bbclist(html("bbc-tv"), television=True))),
    ]:
        assert len(items) == (102 if id_ == "bbc" else 100), (id_, len(items))
        add_list(id_, name, "poll", period, page, "按当年榜单名次展示，保留并列。",
                 [dict(work=collection.add(title, year, director, "剧集" if id_ == "bbc-tv" else "电影"), rank=rank)
                  for rank, title, year, director in items])

    for slug, name in PEOPLE.items():
        entries = [dict(work=collection.add(title, year, director), **({"link": link} if link else {}))
                   for title, year, director, link in ballot(html(slug))]
        assert len(entries) == 10, (slug, len(entries))
        add_list(slug, name, "people", "2022 BFI 导演票选", CRITICS + "/all-voters/" + slug,
                 "导演提交的个人选票，列表无个人排名。", entries)

    ratings = []
    for row in csv_data(inputs / "538-fandango-fandango_score_comparison.csv"):
        parsed = re.fullmatch(r"(.+) \((\d{4})\)", row["FILM"])
        title, year = parsed.groups()
        ratings.append(dict(work=collection.add(title, int(year)), votes=int(row["Fandango_votes"]),
                            scores={id_: float(row[field["column"]]) for id_, field in METRICS.items()}))
    assert len(ratings) == 146
    add_list("fandango-2015", "FiveThirtyEight 多平台评分样本", "score", "2015-08-24",
             "https://github.com/fivethirtyeight/data/tree/master/fandango",
             "146 部影片的历史样本。票数是 Fandango 投票量，各个平台沿用各自分制。", ratings)

    nominations = json.loads(read(inputs / "oscar-oscar-nominations.json"))
    awards = [(row["year"], row["movies"][0]["title"], "")
              for row in nominations if row["category"] == "Best Picture" and row["won"]]
    for ceremony, title in [(2025, "Anora"), (2026, winner(html("oscar-2026")))]:
        awards.append((str(ceremony - 1), title, f"https://www.oscars.org/oscars/ceremonies/{ceremony}"))
    assert len(awards) == 98
    entries = [dict(work=collection.add(title, near=first_year(season)), awardYear=season, **({"link": link} if link else {}))
               for season, title, link in reversed(awards)]
    add_list("oscars-best-picture", "奥斯卡最佳影片", "award", "1927/28–2025 颁奖季", AWARDS,
             "左侧为奖项资料的参评年度，最近两届附奥斯卡官方页面。", entries)

    for row in json.loads(read(inputs / "obama.json")):
        year, media = row["year"], row["media"]
        add_list("obama-" + str(year) + ("-tv" if media == "剧集" else ""), f"奥巴马 {year} 年度{media}",
                 "people", str(year), row["url"], "本人年度选择，原文未给名次。",
                 [dict(work=collection.add(title, media=media, near=year)) for title in row["titles"]])
    # A poll is a useful entry point while each category remains one click away.
    lists.sort(key=lambda value: value["category"] != "poll")
    return {"schema": 1, "updated": date.today().isoformat(), "films": collection.films, "lists": lists,
            "metrics": {k: {field: m[field] for field in ("label", "max")} for k, m in METRICS.items()}}


def save(inputs, data):
    OUT.mkdir(parents=True, exist_ok=True)
    OUT.joinpath("lists.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n",
                                         encoding="utf-8", newline="\n")
    columns = ["listId", "list", "category", "period", "workId", "title", "year", "media", "director",
               "rank", "votes", "awardYear", *METRICS, "listSource", "entrySource"]
    with OUT.joinpath("lists.csv").open("w", encoding="utf-8-sig", newline="") as file:
        writer = DictWriter(file, fieldnames=columns)
        writer.writeheader()
        for listing in data["lists"]:
            for entry in listing["entries"]:
                film = data["films"][entry["work"]]
                writer.writerow(dict(listId=listing["id"], list=listing["title"], category=listing["category"],
                                     period=listing["period"], workId=film["id"], title=film["title"], year=film["year"],
                                     media=film["media"], director=film.get("director"), rank=entry.get("rank"),
                                     votes=entry.get("votes"), awardYear=entry.get("awardYear"), listSource=listing["url"],
                                     entrySource=entry.get("link", ""), **entry.get("scores", {})))
    upstream_paths = {
        "ss": ("dataset.csv", "ss-dataset.csv", "MIT"),
        "oscar": ("oscar-nominations.json", "oscar-oscar-nominations.json", "MIT"),
        "538": ("fandango/fandango_score_comparison.csv", "538-fandango-fandango_score_comparison.csv", "CC-BY-4.0"),
    }
    provenance = []
    for name, (upstream, snapshot, license_) in upstream_paths.items():
        meta = json.loads(read(inputs / (name + "-meta.json")))
        provenance.append(dict(repository=meta["repo"], commit=meta["commit"], path=upstream, license=license_,
                               sha256=sha256(inputs.joinpath(snapshot).read_bytes()).hexdigest()))
        OUT.joinpath(f"license-{name}.txt").write_text(read(inputs / f"{name}-LICENSE"), encoding="utf-8", newline="\n")
    OUT.joinpath("provenance.json").write_text(json.dumps(provenance, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("inputs", type=Path)
    args = parser.parse_args()
    dataset = build(args.inputs)
    save(args.inputs, dataset)
    print(f'{len(dataset["lists"])} lists, {sum(len(x["entries"]) for x in dataset["lists"])} list entries, {len(dataset["films"])} works.')
