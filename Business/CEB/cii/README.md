# Chemical Industrial Intelligence (CII) v0.3

**全球化工产业史、产业组织与工业技术知识库 | 2026-12-11**

以 Peter H. Spitz 的 Scientific Design 公司史为入口，连接人物、技术、企业、装置、专利、交易、时间线及文献。此版本是供长期研究和 Codex 开发的源数据发行版，不是已经部署的生产网站。

## 快速入口

| 文件 | 用途 |
|---|---|
| [第三版总研究报告](docs/MASTER_RESEARCH_REPORT.md) | 中文主文档；产业地图、历史主线、案例、阅读路线与修订 |
| [Spitz 研究基础](docs/spitz_research_extension.md) | 继承 v0.2 的章节页码及摘要；须与第三版修订合读 |
| [数据字典](docs/schema.md) | 表关系、粒度、字段、证据与时间规则 |
| [企业索引](docs/organizations_index.md) / [人物索引](docs/people_index.md) | 全量可查阅 Markdown |
| [技术索引](docs/technologies_index.md) / [装置索引](docs/plants_index.md) / [文献索引](docs/bibliography_index.md) | 全量索引 |
| [专题档案](docs/profiles/INDEX.md) | 重点实体的历史、关系、证据、相关装置与研究方向 |
| [案例档案](docs/CASE_STUDIES.md) | 19 个结构化研究案例 |
| [Codex 完整 prompt](docs/codex/CODEX_PROMPT.md) | 复制至 Codex，在已有仓库中实施 |
| [UI 规范](docs/codex/UI_SPEC.md) / [部署与验收](docs/codex/DEPLOYMENT.md) | 视觉、信息架构、交互、GitHub 和本地工作流 |
| [AGENTS.md](AGENTS.md) | 供 Codex 持续遵守的仓库规则 |
| [修订报告](reports/CHANGELOG.md) / [验证报告](reports/VALIDATION.md) | 变化与检查结果 |

## 数据与构建

所有 `data/<table>.json` 是唯一权威数据。`data/<table>.csv`（UTF-8 BOM）、`graph.json`、`graph_extended.json`、`records_index.json`、`manifest.json` 和五个 Markdown 索引由 `build.py` 确定性生成，不应分别手工编辑。每条记录的 `id` 是稳定键；分号分隔的引用字段是 ID 集合。没有数据不等于零或未发生。

```bash
python build.py --check
python build.py --report
python build.py --check
```

Python 3.9+，标准库，无 pip 依赖。第一条只读验证；第二条重建派生数据并保存检查报告。`tools/upgrade_v02.py --write` 是一次性历史迁移，可从 `archive/baseline_v0.2.zip` 恢复 v0.3 初始 canonical JSON，**不要对日后编辑过的知识库运行**。`tools/verify_release.py` 验证当前发行包的哈希与解压复建。

## 本地轻量预览

在发行包根目录运行：

```bash
python -m http.server 8000 --bind 127.0.0.1
```

浏览 `http://127.0.0.1:8000/preview/`。这是无依赖数据浏览器，用来检查实体、源 ID 和搜索，不是最终交互式网站。最终 UI 由 Codex 在现有网站设计系统中完成。勿将本地服务暴露到互联网。

## 证据使用说明

- `sourced_anchor`：某项历史锚点有来源，不代表该实体全部属性验证。`bibliographic_anchor` / `metadata_anchor`：目录或专利元数据；非全文研究。
- `lead_only`：未验证研究线索，默认不参与事实关系图、禁止显示为已验证；`conflicting_source`：冲突未解决；`superseded`：历史旧断言，仅供追溯。
- `claims` 有逐项字段及复合锚点。复合锚点只支持来源定位的部分。原 v0.2 中的本地原书页码继承，并未在本轮重新读取书 PDF。公共来源也只核对选定段落或元数据。
- `org_ids` / `candidate_org_ids` 是候选关联；不可自动转换为正式任职、发明、供应、产权关系。`graph_extended` 的 `record_navigation` 是导航边，不等同因果事实。
- 所有历史金额按原文单位、日期和口径。任何产能、设计能力、累计授权数不得当作产量或现今份额。

## 发行和发布边界

`archive/` 保存原 v0.2 ZIP 和旧脚本/文档，只用于本地复现，不进入公开网站构建产物。书籍只收录元数据、摘要和合法链接，未附原书 PDF。第三版未提交任何 GitHub 仓库、未实际部署，也未检查你现有仓库源代码或设计样式。所有将来的变更请依 `AGENTS.md`、Codex prompt 与用户授权执行。
