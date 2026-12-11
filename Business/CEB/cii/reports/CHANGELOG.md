# CII v0.2 → v0.3 修订及审计报告

## 主要新增与纠错

| 问题 | 修订 | 依据/记录 |
|---|---|---|
| 书名与版本混淆 | *Primed for Success* 完整标题、Springer ISBN/DOI；*Scale and Scope* 正确书名；Spitz 2003 书名按目录 Millenium 拼写，版次分别标注 | B01/B02/B06；S01/S43/S128 |
| Saffer 名字 | 保留旧 slug `alfred-salter`，正名 Alfred Saffer；旧拼写作 alias | AL001、PAT01/PAT06 |
| 早期 PTA | 对二异丙苯历史专利与 PX 氧化、Amoco 纯化分开；Allan Hay 为竞争专利 | PAT01/PAT04/PAT06、T12/T65、TX01 |
| 许可日/开车日 | E110/E111 不再把开车年作为许可或设计合同签订年；PL12 2022-04-08 是公告发布时间，实际签约日未知，设计容量≠实际产量 | S75/S76/S95 |
| SD 产权链 | 1982 NAE 支持；1987 等中间变动保留冲突。1958 权利地域未解决，TX01 分组 | S96、S82、TX01/TX03/TX04 |
| SD 估值 | 2.60 亿美元整体估值、50%权益对应公告值、Clariant 净现金流入（含利润分成）分列 | S119、TX06、M08/M09 |
| 工艺身份 | Nylon 6/66、DMTO 家族与 MTO、HPPO 特定许可路线分开；原始专利不代表法律现权属 | technology_families、patents |
| 并购事件 | 2020 Lummus、2023 Solvay/Syensqo、2025 Qnity、AspenTech、2026 Johnson Matthey CT 业务交易单列，未宣称整个旧集团被收购 | TX07–TX12、S111/S120/S121/S14/S24/S30/S31 |
| 市场信息服务 | CMA Base Chemicals 2022 交易与 PEP/CEH 区分，避免整个 IHS 化工产品归为单一新业主 | TX09、S123/S124、CS16 |
| 图谱证据 | 多条定位数组保留；有效期、日期精度、交易 ID、事件语义完整输出；候选、导航与历史事实边分离 | build.py、graph*.json |
| 数据维护 | 旧 ZIP 不变，所有基线 ID 保留；新增历史身份及技术家族两表 | archive、identity_periods、technology_families |

详细字段级修订全部列在 `../data/revision_log.csv`。141 条为本版累计修订日志数（包括 v0.2 的 9 条），不是 141 个经独立核实的事实错误。新增的日期口径与标签变更亦计入。

## 事实研究边界

- 原 v0.2 原书 PDF 不在本轮 ZIP，原书页码和摘要未重新阅读全文。保留 v0.2 的原始 ZIP 供追溯。共享对话 URL 未作为本轮资料源。
- 来源记录不等于 137 篇独立文章。部分为同一书不同章节、同一交易不同公告，部分仅研究线索。68 条来源本轮查看选定段落或目录，其中 42 条新增；未核每一份全文。237 项机构、78 位人物、35 项技术为待核研究线索；即使有锚点也不代表全部字段正确。
- 仍需核 Mid-Century 地域授权条款、1982–2003 SD 股权、裕龙逐套开车、部分专利法律状态、长尾企业现时归属和中译本。用 research_queue 逐步完成；不强行填写缺失字段。
- 现有网站/仓库源码未提供。Codex prompt 明确以实际 UI/架构为准，当前未修改本地用户项目或 GitHub，也未发布生产站点。
