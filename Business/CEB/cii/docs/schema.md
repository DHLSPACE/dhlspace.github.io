# CII v0.3 数据字典与证据协议

## 总体约定

22 张 canonical JSON 表均为数组，行粒度由下表定义；每个 `id` 在全库唯一，跨表稳定且不可重新编号。空字符串表示未知/不适用/待查（结合字段与备注），不表示 0 或否定。多 ID 字段以半角 `;` 分隔；显示名中的分号并非外键。数值原始口径为字符串，先判断单位与语境再转换。保存中文 UTF-8，CSV 使用 UTF-8 BOM；JSON 优先。`record_origin` 说明基线或新增，不是来源；`last_editorial_review` 非全行重新核验。`source_ids` 引用来源清单，`claims.source_id` 引用单一证据。所有状态可过滤，不应把候选推成事实。

| 表 | 一行的粒度 | 核心字段/关联 |
|---|---|---|
| organizations | 一条组织/集团/业务/历史实体或研究标签 | name_en/zh、entity_type、country_or_origin、role_ids→roles、founding_year、historical_anchor、technology_focus、identity_scope、current_status_as_of、current_status_source_ids、current_status_note |
| people | 一位人物的研究条目 | type、org_ids→organizations（候选）、research_anchor、verification |
| technologies | 一项技术家族或具体路线 | sector、historical_time_note、candidate_org_ids、research_anchor |
| information_products | 一项知识产品 | CEH/PEP 等，不当成企业 |
| roles | 一种产业职能 | name、business_model、moat、deliverable |
| sources | 一条来源定位 | publisher、title、url、publication_date、type、status、review_origin、v03_checked_on、v03_review_scope、access_note |
| relations | 一条有方向、限定时间的关系/断言 | subject_id、relation_type、object_id、event_date_or_period、date_precision、valid_from/to、event_semantics、date_basis、transaction_id、note |
| timeline | 一条历史事件记录 | date_or_period、date_precision、title、detail、entity_ids |
| claims | 一条字段或复合证据锚点 | entity_id、field、value、source_id、source_locator、quote_or_paraphrase、event_date、assertion_scope、verification、evidence_origin、review_note |
| patents | 一份公开专利文献 | publication_number、filing_date、publication_date、priority_date、inventor_ids、original_assignee_ids、technology_id、legal_status、url；不是同一专利族/当前法律权属 |
| bibliography | 一条书/论文/报告/史料目录 | title、author、year、isbn_or_identifier、source_ids、edition_note、metadata_review、reading_status、chinese_translation |
| research_topics | 一条未确认书名或研究方向 | 不进入已出版书目计数 |
| plants | 一个历史装置/项目/示范线记录 | owner_id、process_id、licensor_id、co_licensor_ids、process_designer_id、epc_id、site、start_up_date、license_award_date、announcement_date、stage、capacity、capacity_unit、capacity_basis、status_scope |
| product_routes | 一条定性化工产品路径 | technology_id、feedstocks、intermediates、products、catalyst_family、downstream、notes；不提供操作规程或完整 PFD |
| case_studies | 一个研究案例 | title、entity_ids、source_summary、analytical_lesson、source_locator |
| historical_metrics | 一个带口径的历史指标 | entity_id、period、metric、value、unit、basis、source_locator |
| transactions | 一次已报道或冲突的交易事件 | buyer_ids、seller_ids、target_ids（可为技术）、event_type、announced_date、closed_date、stake_percent、price_amount、currency、price_basis、deal_status |
| research_queue | 一个待研究任务 | priority、target_ids、research_query、acceptance_evidence |
| revision_log | 一项字段修订 | entity_id、field、old_value、new_value、reason、source_ids |
| entity_aliases | 一个别名/旧拼写 | entity_id、alias、alias_type；不将错误拼写作为正名 |
| identity_periods | 一段有范围的身份记录 | entity_id、valid_from/to、label、identity_scope、interval_semantics；非连续法定控股证明 |
| technology_families | 一项技术家族/相关路线关系 | parent_technology_id、child_technology_id、relationship；related_route 不等于子步骤 |

## 证据状态

| 值 | 用法 |
|---|---|
| sourced_anchor | 有来源支持部分历史锚点；不能推论全部字段 |
| bibliographic_anchor | 出版目录或学术元数据支持；不能宣称读过全文 |
| metadata_anchor | 专利文献等元数据支持；法律权属另核 |
| lead_only | 待查、研究线索；不可进入默认历史事实图 |
| conflicting_source | 证据相互矛盾或无法定论；保留各说法 |
| superseded | 旧断言已修订；保留审计历史，不作当前值 |

`claims.assertion_scope=field_anchor` 表示指定字段的证据锚点，若当前字段值变更需更新或标为 superseded；`composite_anchor` 只支持定位的一部分，不等于其中所有事实逐一核验。`source.review_origin=inherited_v0.2` 与 `v0.3_external` 区分证据来源；`v03_checked_on` 非空仅说明本轮查看选定段落/元数据。v0.2 的 `local_full_text_available` 是继承状态，原 PDF 不在发行包、本轮未重新阅读全文。publication_date 与历史事件日期不混用，未知为空。无 URL 的本地章节定位不可伪造超链接。

## 时间与数量

原始时间精度（day / month / year / period_or_unknown 等）必须保留。只有明确日期才能按该粒度比较，不对年或月份补日。有效期为空意味着未知，闭区间/半开区间遵循记录说明。交易公告日、完成日、专利申请/授权日、工厂启动/生产日不互代。产能单位须说明是 feed/product、设计/运行；历史金额须注明币种、权益比例、价格基础与名义年份，不能直接排名。

## 派生文件

`graph.json`: core nodes（组织/人物/技术/信息产品），sourced edges 默认显示；候选边 `candidate_edges` 单独。每条边保留 valid_from/to、date_precision、date_basis、event_semantics、transaction_id、claim_ids 和 evidence 数组。`graph_extended.json`: 增加项目、专利、文献、来源、案例、交易、路线、研究任务；`edge_kind=record_navigation` 是从记录外键生成的导航边；taxonomy 分类边与历史断言不同。`records_index.json`: ID → table / record / claim_ids，便于详情页查询。`manifest.json`: 可重算记录数量及来源锚点数。CSV 和五个 Markdown 索引均自动生成。

## 编辑工作流

1. 检索 primary/secondary 来源，先登记 source，限定检索范围；对书目核对版本和出版者，专利核对文献号和申请/公告日期。
2. 编辑对应 canonical JSON，给新实体新稳定 ID。把证据、冲突、修订记录分开。
3. `python build.py --report`，然后 `python build.py --check`。程序检查结构，史料准确性需要人工审核。后续变更不能覆盖历史 v0.2 ZIP。
