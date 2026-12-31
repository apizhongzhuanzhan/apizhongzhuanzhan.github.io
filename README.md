# API 中转站评测与推荐

在线同步前，在仓库 Settings → Secrets and variables → Actions 添加 `EXPORT_DATA_API_KEY`（只填密钥，不含 `Bearer ` 前缀）。本地同步使用同名环境变量。只有同步步骤接收密钥；缺少密钥或下载失败即停止，离线构建不需要密钥。

面向 GitHub Pages 的原生静态 HTML 中转站指南。首页直接展示前 20 家候选、第三方聚合榜单、上游类型、费用与充值、选站与避坑、模型用途及 FAQ。内容构建时写入 HTML，无需等待客户端加载数据。

- 首页 `/`：按 `data.json` 的 `sourceRank` 取前 20 家，不打乱顺序；主要内容与 FAQ 直接展开。
- 完整目录 `/directory/`：第 1–50 名，后续分页沿用 `/page/2/` 等路径，保留最多 400 家。
- 模型专题：GPT、Claude、Codex、Gemini、GLM、Qwen、Kimi 的候选与选择要点。
- 首页文案、关键词与 FAQ：`scripts/homepage.mjs`；数据处理与页面生成：`scripts/build.mjs`。

## 本地命令

```bash
npm run sync   # 拉取站点数据，最多保留 400 条，并生成页面
npm run build  # 使用本地 data.json 重新生成页面
npm test       # 验证前 20 名、关键词正文、完整目录分页、SEO、结构化数据、更新时间和本地链接
```

本地已有数据快照时，也可用 `DATA_SOURCE_PATH=/绝对路径/data.json npm run sync` 验证构建；此模式只导入本地目录，沿用现有报价文件，不联网。

## 数据与排名

- 线上同步从禾维 AI 鉴权接口读取同批次站点目录、模型榜单和渠道明细，校验后再写入三份快照。
- 最多展示 400 条；按来源原始排名排序和截取，首页、完整目录和模型专题保持一致。
- 页面显示的更新时间始终为构建时的北京时间，不使用 `data.json` 自带日期。
- 排名和公开资料只用于初筛，不构成安全、稳定性或商业背书。

## GitHub Pages

首次构建先设置 `EXPORT_DATA_API_KEY` 并运行 `npm run sync`。`npm run build` 和 `npm test` 需要已有本地快照。原始数据仅在本地或临时 runner 中使用，不提交。工作流每次从接口构建，校验后由 `python3 -I scripts/package-pages.py` 将 sitemap 对应页面、`/directory/` 导航中的后续分页及指定资源打包到空的 `dist/`，不回写仓库。只预览或发布 `dist/`，不要把仓库根目录作为公开站点。

Pages 的 Source 选择 **GitHub Actions**。`.github/workflows/update-site.yml` 每天北京时间 09:33、13:33、17:33、21:33 同步并部署。
