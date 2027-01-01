# GitHub Pages

[正式站](https://lizzardkevin.github.io/lizzardkevin-space/) 使用项目路径 `/lizzardkevin-space/`。[发布工作流](../.github/workflows/github-pages.yml) 在 main 更新时安装锁定依赖，检查源码、双语内容和分包，再发布 `apps/web/dist`。构建目录不进仓库。

在仓库根目录使用 Node 24、npm 11 运行 `npm ci`、`npm run verify:quick`、`npm run build:github-pages:chunks`。用 `npm run preview -- --base=/lizzardkevin-space/` 核对实际子路径下的两种入口和作品直链。STUDIO 的桌面入口只加载 `studio/desk.bin`，触屏入口只加载 `studio/touch.bin`。两份文件由同一份源模型生成。

发布构建会统计整个输出，包括按需播放的视频、试听和图片。超过 [GitHub Pages 的 1 GB 上限](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)时会在上传前停止。完整检出还会分别显示暂存版本的未压缩大小和当前提交可达历史的本地占用。浅检出只报告前者。源仓库的 1 GB 是建议值。远端压缩方式可能不同，删除当前版本的文件也不会移除历史版本。

发布时以公开分支为基础，只带入验收后的最终文件。整机源模型保留在仓库中。展墙图集和出版图版保留制作来源，网站只发送作品选片、实际展示的图集和放映素材。已打开的页面在更新后缺少分包时会核对新入口，只有入口变更才会重新打开原地址。
