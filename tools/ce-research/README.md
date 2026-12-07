# 化学工程、技术与文明研究知识库

站点入口为 `/life/shelf/bks/research/`。详情链接可直接使用稳定编号，例如 `#P01`。资源、阅读路线和主题图谱在栏目内切换。浏览器按实体 ID 或 `路线 ID:步骤` 保存个人阅读状态，专题阅读状态与个人藏书使用独立的存储键。

## 数据

`catalog.json` 保存种子数据及导入记录。种子数据由 `CE_Research_Library_2026-12-06_v1.0.zip` 的十张规范 JSON 表导入。两份原始书库 JSON 仅提取稳定 ID 供本地验证，原始表和 CSV 仍在输入包。`schema/` 保存输入包的对应 schema。原包的汇总和 SHA-256 随种子数据记录。

构建检查类型、稳定 ID、主类、DOI、BO 双向关系、时间线、图谱端点和阅读路线，再为专题生成浏览器数据。现有个人藏书以 `books.mjs` 的 `BASE` 为准。研究书目有原编号或匹配线索时，页面展示关联证据。`R081` 是原扩展书库快照里的编号，当前个人藏书没有这个 ID。期刊链接、DOI、ISBN 与书架匹配都须按各条目的核验说明使用。

## 增量导入

输入为含同名 JSON 表的目录、带 `data/` 的目录或 ZIP。只需提供有变化的表，每条记录使用完整字段。日期和来源会随变更记录。原种子预置的编号保持原值，新实体使用各自编号系列的下一个空闲编号。

```powershell
python -X utf8 tools/ce_research.py path/to/batch
python -X utf8 tools/ce_research.py path/to/batch --source '来源或批次名' --date 2026-12-07 --apply
python -X utf8 tools/build_site.py
```

- 同编号且字段相同的记录会跳过，重复运行的结果一致。相同编号有字段变化时，可用 `--revise P01` 授权经过核对的修订。路线步骤使用 `--revise L03:1`。
- 新 BO 记录若属于已有推荐书目，同批提供该书目完整记录及更新后的 `occurrence_ids`，并授权该书目的修订。
- 相同规范化 DOI、重复关系和悬空引用会阻止整批写入。ISBN 或题名与作者的跨编号候选进入人工审核。确认是独立作品或版本后，使用 `--keep-distinct B102` 记录保留决定。
- 任何匹配都保留研究编号。书架匹配展示提示和入口，研究数据导入只写专题目录。已存在的本地阅读进度按编号保留。

## 校验

```powershell
python -X utf8 tools/ce_research.py
python -X utf8 tools/ce-research/test_import.py
node --test tools/ce-research/model.test.mjs shelf/bks/reading-research/tools/model.test.mjs
python -X utf8 tools/build_site.py
```

本地预览可使用 `python -m http.server 8126 --bind 127.0.0.1 --directory _site`，然后打开 [研究知识库](http://127.0.0.1:8126/life/shelf/bks/research/)。
