# 本地、GitHub 与发布验收

本包本身没有假设任何特定现有仓库，未提交或部署。下列是执行顺序与条件命令，实际依项目配置调整。

## 1. 本地数据检查（不依赖 Node）

```bash
cd chemical_industry_intelligence_v0.3
python build.py --check
python tools/verify_release.py
python -m http.server 8000 --bind 127.0.0.1
```

打开 `http://127.0.0.1:8000/preview/`。如果 Windows 使用 `py -3`，替换 `python`。停止服务器用 Ctrl+C。此预览浏览器只检查数据与基础检索，不是最终图谱网站。

## 2. Codex 本地开发

在实际站点仓库工作区中打开 Codex，附上解压目录和 `CODEX_PROMPT.md`。先运行 `git status --short`、`git remote -v`，检查已有路由和部署配置。以隔离分支或 worktree 完成 CII，保留未提交工作。数据目录只复制白名单；不要把 `archive/`、旧脚本、书 PDF 等放在 public。若框架现有 package manager 为 npm，通常是 `npm ci`（存在 package-lock 时）/ `npm run dev` / `npm run build`；pnpm/yarn 使用原项目对应脚本。具体命令从 `package.json` 读取，不凭空添加。生成的产物应可预览并包含数据。

## 3. 发布选择（按真实配置）

- 已有 GitHub + Vercel / 其他 host：保持原 pipeline，只提交独立功能分支及 PR；既有 preview 部署先验证，再按授权合并。不要额外创建 GitHub Pages。
- GitHub Pages project site：若仓库名称为 REPO，静态根路径通常 `/REPO/`；CII 子路由在其下。若自定义域名或 user site 则路径可能不同。依据实际 router/base 配置，实现相对资源路径、静态导出或 hash/已有 fallback，不依赖服务端 rewrite。先 `build` 后 `preview`，模拟对应 base，测试刷新和资源。GitHub Pages workflow 仅在需要时新增并保留现有 workflows，使用最小 permissions（contents: read, pages: write, id-token: write）和官方 Pages artifacts/deploy 机制。
- 没有远程或权限：保留本地代码/补丁，汇报真实 git 状态；不得猜测 URL 或伪造部署成功。

不使用 `git push --force`。只有用户明确授权目标及发布时才执行 `git push -u origin <feature-branch>`、创建 PR 或合并。回滚采用 `git revert` 对应提交或既有部署回滚机制，不破坏用户历史。

## 4. 可执行验收清单

| 测试 | 通过标准 |
|---|---|
| 数据完整性 | `build.py --check` 无错误，所有旧 ID 保留，生成结果一致 |
| UI 兼容 | 现有首页/导航/书库未受破坏，CII 页面复用主题样式 |
| 搜索 | Scientific Design、阿尔弗雷德/Saffer（别名保留）、US2833816A 可找到对应记录 |
| 证据 | 进入源 S95、显示裕龙公告设计能力与非开车，多个 locator 不被覆盖 |
| 时间 | 1958 年显示年份，不伪造日期；历史股权有起止/未知提示 |
| 关系 | 关闭候选和导航时仅历史关系；TX01、TX06 多记录不重复当多次交易 |
| 技术 | PTA 氧化与纯化、EO 与 EG、HPPO/PO 联产、DMTO 进料与产品分别展示 |
| 性能 | 大列表分页/虚拟化，图谱聚焦，切换无阻塞，错误可恢复 |
| 可访问性 | 1440/768/390 px，键盘/焦点/标签、色彩非唯一状态载体 |
| 构建 | 实际 lint/typecheck/test/build 结果记录；未配置脚本不得声称通过 |
| 发布 | 实际部署 URL、CI 成功、真实响应、刷新深链接和数据加载检查；未部署明确记录 |
| 隐私 | 公共产物不含 archive、PDF、凭据、私有路径、用户私人资料 |

## 5. 版本维护

为每次更新记录日期、来源核阅范围、修改的 ID、修订理由及数据校验。保持 source ID/record ID 不变；不要重新编号。下一版新增 canonical JSON 后重新 build，更新文档与 manifest。若发布失败先保留本地验证成果，报告错误和回滚步骤。
