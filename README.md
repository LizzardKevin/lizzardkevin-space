# LizzardKevin Space

王天奕的个人展厅。桌面端从入口长廊开始，手机端通过黑白点云和文字目录浏览同一组作品。可直接打开 [作品目录](apps/web/src/pages/works/WorksIndex.tsx) 对应的 `/works/`、个人档案 `/profile/` 和开发日志 `/devstories/`。

## 开发

```bash
npm install
npm run dev          # http://127.0.0.1:5173
npm run verify:quick # lint + TypeScript + unit/contract tests
npm run build        # 产物 apps/web/dist
npm run package:test # 本地试玩 zip → release/
```

推荐使用开启硬件加速的 Chrome 或 Edge。桌面支持 WebGPU 和简化的 WebGL 2 渲染。点击进入展厅后，用 W、A、S、D 行走，用鼠标或方向键转向。对准模型或画框后，单击或按回车打开作品。按 Esc 可使用顶部导航，点击展厅继续行走。看向转台、摄影书或投影时，用 Q、E 切换。

## 部署

1. [GitHub 首次推送](docs/github-first-push.md) — `gh auth login` 后执行 `npm run github:push`
2. [Cloudflare Pages 部署指引](docs/deploy-cloudflare-pages.md) — 免费静态托管，`*.pages.dev` 分享给测试者
3. [GitHub Pages / github.io 准备](docs/deploy-github-pages.md) — Project Pages 子路径构建、Actions 草案与资产体积检查

## 仓库结构

| 路径 | 说明 |
|------|------|
| `apps/web/` | Vite 前端 |
| `apps/web/public/models/` | 主场景、中庭模型和静态光照 |
| `apps/web/public/exhibits/` | 作品清单、模型、双语图注、照片和原声片段 |
| `docs/` | 命名规范、部署、DevLog（[`docs/devlog/`](docs/devlog/)） |

## 内容维护（本地）

双语内容和图注沿用 [作品工作簿](docs/assets/space-exhibit-index.xlsx)。修改后运行 `npm run content:generate` 和 `npm run content:check`。开发日志的图片与文字见 [内容入口](docs/devstories.md)。

模型和光照已随源码提供，浏览网站或构建时无需安装三维软件。调整展墙、灯具或展柜时，可用 Python 3.12、Node 24 和 [离线制作依赖](scripts/requirements-gallery.txt) 从仓库根目录重新生成资源。

- [主厅模型](scripts/prepare-archive-models.py) 从原作目录 `SPACE exhibits` 中读取水上中心，用 `--sky` 指定作品集原档 `porfolio sky village.3dm`。Sky Village 按原图层和构件简化。水上中心点云写入模型目录同级的 `particles`。Storyline Studio 以剖面和照片展出。
- [展厅采光](scripts/bake-gallery-daylight.py) 读取源场景、模型、画框、顶灯和扶手，计算环境遮蔽、直射光与两次漫反射，输出光照图、顶点对应表和主厅、档案馆的画框贴图。两个脚本都可用 `--output` 指定独立输出目录。

修改后运行 `npm run verify:quick`。静态资源变化后先用 `npm run asset:audit` 更新资产清单，交付前运行 `npm run verify:release`。

## 按需视觉效果

[Canvas UI 接入指南](docs/design/canvas-ui-integration.md)记录了 ASCII、模型粒子和滚动效果的
选型、命令、浏览器降级及许可证边界。Registry 已配置，效果按需安装，尚未挂载到页面。
可直接向 agent 提出“用 Canvas UI 的某个效果改这个区域”；先用
`npm run canvasui:search -- --query particle` 搜索，再用 `canvasui:preview` 检查变更。
