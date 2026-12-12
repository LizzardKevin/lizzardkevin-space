# DevStories（开发日志）内容入口

`/devstories/` 收录中英文开发日志。首页可以拖动分隔线对照同一机位的素模与展厅实景。每篇手记的图片在 `apps/web/public/journal/devlog-NN.webp`，章节链接使用 `#devlog-NN`。

## 当前内容来源

- 网页端内容源：[`docs/assets/space-exhibit-index.xlsx`](assets/space-exhibit-index.xlsx) 的 `explore` sheet（`entry_kind=dev_story`）
- 网页端生成数据：[`apps/web/src/generated/devStories.generated.ts`](../apps/web/src/generated/devStories.generated.ts)
- 完整开发日志：[`docs/devlog/DevLog_*.md`](devlog/)
- 摘要版本：[`docs/devlog/DevLogSum_*.md`](devlog/)

网页端不会在构建时自动读取 Markdown；新增日志时需要同时新增 Markdown，并在工作簿中追加对应的 `dev_story` 行。生成文件不手改，由内容脚本从工作簿统一生成。

## 更新流程

1. 在 `docs/devlog/` 新增完整版 `DevLog_N.md` 和摘要版 `DevLogSum_N.md`。
2. 在 `docs/assets/space-exhibit-index.xlsx` 的 `explore` sheet 追加对应 `devlog-NN` 数据。
3. 运行 `npm run content:generate`，再运行 `npm run content:check` 和 `npm run verify:quick`。
4. 如果改到路由、构建入口或资源路径，再运行 `npm run build:chunks`。

本地构建只生成静态站文件。`dist/`、`release/` 和 `work/` 是本地产物，排除在版本管理之外。
