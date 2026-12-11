# 公司企业研究（化工）

项目简称 **CEB**（Chemistry Engineering Business）。研究专题 **CII**（Chemical Industrial Intelligence）使用站内路径 `/cii/`，也可从 Projects 的 Business 子项目进入。

## 内容与维护

| 路径 | 内容 |
| --- | --- |
| [cii/data/](cii/data/) | v0.3 的 22 张规范 JSON 表、CSV 和派生数据 |
| [cii/data/manifest.json](cii/data/manifest.json) | 数据日期 `2026-12-11`、记录与证据计数 |
| [cii/build.py](cii/build.py) | 数据结构检查，生成 CSV、图谱、索引和版本清单 |
| [cii/docs/](cii/docs/) | 总研究报告、数据字典、案例和重点实体档案 |
| [cii/reports/](cii/reports/) | 前版修订记录与发行包验证 |
| [web/](web/) | 专题外壳、检索、筛选、证据详情、图谱和时间线 |
| [../../tools/build_cii_site.py](../../tools/build_cii_site.py) | 公开资产清单和静态专题构建 |
| [model.test.mjs](model.test.mjs) / [browser-smoke.mjs](browser-smoke.mjs) | 数据与浏览器冒烟测试 |

导入包 SHA-256 为 `9e49588ca9b9ae31b436d8c2f4cf71c835bb6c6d6f39ac09d4d9f98721215e76`。旧 ZIP、迁移脚本和原包预览保存在站点仓库外的本地 `archives/CEB/CII-v0.3`。编辑规范 JSON 后运行 `python -X utf8 Business/CEB/cii/build.py --report` 重建派生文件，再运行只读检查。已维护的数据禁止用旧迁移脚本覆盖。

历史锚点、编辑分析、候选、冲突和旧断言使用各自的证据标记。原版承接的书页定位、SD 1958 年许可地域、1982–2003 年产权链、裕龙实际开车、译本及现时权属均保留原资料限制。交易时间线和关系表按交易号计组，各来源叙述可打开阅读。

## 本地运行

从 Bks-site 根目录运行下列命令。在浏览器打开 [本地 CII](http://127.0.0.1:8873/cii/)。

```powershell
python -X utf8 Business/CEB/cii/build.py --check
node --test Business/CEB/model.test.mjs
python -X utf8 tools/build_site.py
python -X utf8 -m http.server 8873 --bind 127.0.0.1 --directory _site
```

专题沿用站点字体、导航、间距、主题变量和主题偏好，使用 Python 静态构建和浏览器 ES Modules。图谱由浏览器原生 SVG 绘制，按需加载并分批显示。浏览器测试可连接本机 Chrome 的隔离调试会话。以下命令假设已在本机打开调试端口 `8894`，且当前目录存在 `_site`。

```powershell
node Business/CEB/browser-smoke.mjs 8894 http://127.0.0.1:8873 ../archives/CEB/acceptance
```

## GitHub Pages

现有 `.github/workflows/jekyll-gh-pages.yml` 从 `main` 构建 `_site`。功能分支为 `feature/cii-v03`。获得该专题的发布授权后，从功能分支推送并开 PR；合并后核对该 SHA 对应的现有 Pages 工作流和实际网页。筛选与记录使用查询参数，`/cii/index.html` 即可直接处理刷新和项目子路径，无需额外 404 路由。

```powershell
git push -u origin feature/cii-v03
gh pr create --base main --head feature/cii-v03 --title "Add CII chemical industry knowledge base"
```

合并后若需回滚，用 `git revert` 反做引入 CII 的提交并走既有 Pages 工作流。本地可直接切回 `main` 后重新构建。
