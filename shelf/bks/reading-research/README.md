# Bks 阅读研究

访问 [Reading Research](https://162383.xyz/shelf/bks/reading-research/) 可在 Bks 导航内切换七个专题，每个专题有独立链接。本地预览请在 GitHub Pages 仓库根目录构建并启动服务，再打开 `http://127.0.0.1:8765/shelf/bks/reading-research/`。

```powershell
python -X utf8 tools/build_site.py
python -X utf8 -m http.server 8765 --bind 127.0.0.1 --directory _site
```

## 更新和复核

- `data/evidence.json` 保存调查、人物与出处。逐条核对年份、年龄、分母、单位及是否为独立对照。
- `data/legacy-model.csv` 保留交付材料的八个地区、四段年龄共 32 条参数。原始来源表移除一条私有链接后另存。
- `data/calibration-rules.json` 记录匹配 EPUB 阅读顺序的正文范围，`data/calibration.csv` 保存字数、词数、范围和文件 SHA-256。13 对资料中，12 对进入校准。四本本次新增的书依据文件截图登记，仍需实体 EPUB 才能计数。
- GitHub 与 Notion 按 `网站条目ID` 对齐。新书为 `bks-098` 至 `bks-101`。书架的完成标记保留状态信息，年度日志只统计显式日期。
- 日志 JSON 和 CSV 包含个人输入，用户可自行备份。数据与方法页也可导入及恢复研究 JSON。网页就地统计 EPUB，原 EPUB 和提取正文均保存在使用者设备。

```powershell
python -X utf8 shelf/bks/reading-research/tools/build_data.py
node --test shelf/bks/reading-research/tools/model.test.mjs
```

如有新版研究附件，用 `build_data.py --archive <ZIP>` 替换原情景输入。若有原 EPUB 和中文版本，在同一工作区用 `calibrate.py ../Translate --inspect` 查看各版 spine 后核对规则。最终以 `calibrate.py ../Translate` 重算，再运行 `build_data.py`。
