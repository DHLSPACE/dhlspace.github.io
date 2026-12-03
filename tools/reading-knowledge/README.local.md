# Bks 本地阅读知识库

1. 双击 **Open-Reading-Library.html**。浏览器直接打开本机快照，整套搜索、筛选和导出离线运行。
2. 想更新 Most Recommended Books 时，双击 **Refresh-Recommendations.cmd**。它读取官方人物 API，保留来源链接，完成后打开新的本地快照。
3. 想新增人物，双击 **Add-Person.cmd**，粘贴 Most Recommended Books 的人物页或输入英文名。之后常规更新会包含这位人物。
4. 在 **01-书目数据/Elon-Musk.md** 可打开按书生成的笔记；也可以直接用记事本、VS Code 或 Markdown 阅读器打开。使用 Obsidian 时，把整个 \`local-knowledge\` 文件夹选为库即可。

## 文件夹

- **01-书目数据**：全库 JSON／CSV、核验后 66 条、七位人物的补录原表 `reading-evidence.csv`，以及马斯克笔记入口。补录原表包含出处链接与文档定位，可按人物或阅读关系筛选。
- **02-导入与来源**：原始开放 CSV、Most Recommended Books 人物响应、Open Library 目录查核、GitHub 固定版本 Markdown 与许可证。公开版本仅派生书目和出处。
- **03-个人笔记**：可以直接编辑的 Markdown。更新书单时已有笔记保留。
- **04-本地电子书**：可自行放入有合法来源的 EPUB／PDF，按作者或主题建目录。
- **profiles.json**：要更新的人物名单，有兴趣的人可用按钮添加。

整个文件夹是一个可备份的普通目录。浏览器收藏保存在当前浏览器的配置中，可用书单上的「收藏备份」导出 JSON，在另一浏览器或离线页面导入。Markdown 笔记和数据文件独立保存在磁盘上。

## 联网更新

Windows 更新按钮使用 Python 3 的标准库和 [Most Recommended Books 官方 API](https://mostrecommendedbooks.com/developers)。接口对每位人物最多返回 100 条单书，系列另列。通过浏览器查看其链接，可以看到当前完整展示页。更新失败时保留已有本地快照；返回 429 时等待官方的 Retry-After，返回 403 时停止本轮。

该下载流程使用一个普通网络连接。确认能打开开发者页面，校园代理请按校方提供的系统配置使用。上游临时限流时可间隔后再点更新。本站程序保存书目元数据与来源，不包含电子书正文下载。

网站的 66 条书目源自用户提供的 Good Books 对照表，目录显示了引文来源类型与实际版本核验状态。其他来源的许可见 [线上来源页](https://162383.xyz/shelf/bks/recommendations/sources/)。
