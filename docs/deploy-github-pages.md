# GitHub Pages

[正式站](https://lizzardkevin.github.io/lizzardkevin-space/) 使用项目路径 `/lizzardkevin-space/`。[发布工作流](../.github/workflows/github-pages.yml) 在 main 更新时安装锁定依赖，检查源码、双语内容和分包，再发布 `apps/web/dist`。构建目录不进仓库。

在仓库根目录使用 Node 24、npm 11 运行 `npm ci`、`npm run verify:quick`、`npm run build:github-pages:chunks`。用 `npm run preview -- --base=/lizzardkevin-space/` 核对实际子路径下的两种入口和作品直链。STUDIO 的桌面和触屏入口各自使用隔离画面，共用 `studio/desk.bin`。
