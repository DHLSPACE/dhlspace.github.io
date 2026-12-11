# CII v0.3 验证与交付验收报告

版本：2026-12-11。该报告验证程序结构及发行数据，不代表对全部历史事实、法律权属和文献全文的审计。

## 已执行的检查

| 项目 | 结果 |
|---|---|
| v0.2 原始 ZIP CRC、SHA-256 与旧 ID 检查 | PASS；所有旧表记录 ID 保留 |
| canonical JSON 全库唯一主键 | PASS；1796 个记录 ID |
| 外键、来源、专利/项目/交易/身份、字段证据一致性 | PASS；0 错误、0 警告（程序规则范围内） |
| 日期精度、区间次序、容量与金额单位 | PASS；未对不确定日期补精度 |
| 生成 CSV、核心图谱、扩展图谱、记录索引、统计及 Markdown 索引 | PASS；31 个生成文件 |
| 只读 `build.py --check` 与生成结果比对 | PASS；0 不一致 |
| preview JS 语法（node --check） | PASS |
| localhost HTTP 预览 HTML、JS、3 个 JSON 文件 | PASS，均 HTTP 200 |
| 浏览器视觉、完整交互和生产网站 | 未做 GUI/真实仓库测试；不是最终 UI |
| 外部事实与全文 | 部分历史锚点/元数据核阅；长尾与原书全文待核 |

## 记录变化

| 表 | v0.2 | v0.3 | 增量 |
|---|---:|---:|---:|
| organizations | 294 | 366 | +72 |
| people | 143 | 162 | +19 |
| technologies | 61 | 78 | +17 |
| information_products | 2 | 2 | +0 |
| roles | 18 | 18 | +0 |
| sources | 95 | 137 | +42 |
| relations | 151 | 212 | +61 |
| timeline | 142 | 163 | +21 |
| claims | 164 | 318 | +154 |
| patents | 9 | 10 | +1 |
| bibliography | 40 | 51 | +11 |
| research_topics | 3 | 3 | +0 |
| plants | 12 | 24 | +12 |
| product_routes | 10 | 18 | +8 |
| case_studies | 8 | 19 | +11 |
| historical_metrics | 8 | 14 | +6 |
| transactions | 6 | 12 | +6 |
| research_queue | 12 | 24 | +12 |
| revision_log | 9 | 141 | +132 |
| entity_aliases | 1 | 1 | +0 |
| identity_periods | 0 | 18 | +18 |
| technology_families | 0 | 5 | +5 |

## 证据覆盖范围（非完整核验率）

| 类型 | v0.3 有锚点 | 总数 | 占比 |
|---|---:|---:|---:|
| organizations | 129 | 366 | 35.2% |
| people | 84 | 162 | 51.9% |
| technologies | 43 | 78 | 55.1% |

来源记录 137（包括章节定位和待查）；本轮核对选定段落/目录 68 条，其中新增 42 条。核心图 608 节点/210 有锚点关系，候选边 2 不在默认图；扩展图 903 节点/457 边（含导航和分类）。

v0.2 原 ZIP SHA-256：`001b0fd68fe08ffa0e29df2bb96748147a5a704d3b1e61d212185d2c4c6757e8`。

## 可重现验收

- `python build.py --check`：只读结构及派生文件验证。
- `python tools/verify_release.py`：核对全部发行文件的 SHA-256、图谱端点与证据引用。
- `python tools/verify_release.py --zip <完整ZIP路径>`：CRC、路径安全、唯一条目、临时解压、校验哈希，并从原 v0.2 档案复建初始 v0.3，核对派生数据。
- 发行包附 `checksums.sha256`，不对自身做递归哈希；日后维护版本须重新生成 manifest 和哈希，不误用本版固定快照哈希。

## 仍未解决

原书 PDF 缺失，未重新校勘前版页码；未逐条确认全部公司当前法定所有权、译本、专利权属、装置当前运行状态。SD 1958 许可地域、1982–2003 产权链、裕龙逐套开车信息、原始交易合同待查。所有不确定项进入研究队列或冲突状态；历史锚点不等于全部字段证实。共享链接非本轮取证来源。无现有站点源码，因此未做其 UI 兼容检查、未部署 GitHub。
