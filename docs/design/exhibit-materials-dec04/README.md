# SPACE 展品材质实测 · 2026-12-04

基准为 `codex/the-home-alive-integration` 的 `8061b8209bcfa2df823bbe0b821fa0adae99409c`。下表从 [manifest](../../../apps/web/public/exhibits/manifest.json) 的七条记录出发，核对六个真实场景 GLB 和一块注册为展品的摄影书屏幕。展厅投影仪是独立装置；转台 C、D 在这个基准没有注册作品。

## B 位校准

The Home Alive 的 [居住单元](../../../apps/web/public/exhibits/arch_the_home_alive/img/04-inhabited-unit.webp) 和 [房间组合图](../../../apps/web/public/exhibits/arch_the_home_alive/img/06-room-compositions.webp) 将围护、运动构件和室内物件画成不同颜色。场景 GLB 有 22 个网格、11 个材质槽、4 张穿孔纹理。粉色楼板交代房间范围，深浅绿区分导轨、框架与可透视的屏风，蓝紫家具体量留在后面。对其他作品，先辨认贯穿结构、表皮和小连接件，再按各自的作者资料决定色相、明度和透度。

## 逐件决策与同机位证据

每个作品名链接到四格实拍。左列为基准，右列为候选。上排为 WebGPU，下排为 WebGL2。机位使用 Three.js 世界坐标（米），垂直视场角 70°。

| 作品 ID 与对照 | 基准材质及作者依据 | 干预或保留理由 | 机位 → 注视点 |
| --- | --- | --- | --- |
| [arch_treehabitat](arch_treehabitat.webp) | 浅色实体与磨砂玻璃两槽。[FL-17 剖透图](../../../apps/web/public/exhibits/arch_treehabitat/img/FL-17.webp) 用深灰绿画竖向结构，浅色楼层和透明围护分开。 | 将源模型的六根外围长构件 `MODEL_WHITE_007…012` 留在独立槽，压深到灰绿；楼板保留浅色，玻璃透出层间。原节点高约 6.48–8.33 米，选择不依赖运行时高度阈值。 | (−17.38, 27.75, −11.05) → (−12.59, 26.34, −5.63) |
| [arch_uabb_exhibit](arch_uabb_exhibit.webp) | 原两槽把金属并入白模。[展陈照片](../../../apps/web/public/exhibits/arch_uabb_exhibit/img/uabb-board-11-page-011.webp) 中浅暖展板与细暗边框相邻，[图录](../../../apps/web/public/exhibits/arch_uabb_exhibit/img/uabb-board-01-grid.webp) 使用较冷的灰绿。 | 暖纸板色承载实体，以 916 个源 `MODEL_METAL_*` 节点还原哑光深暖金属槽，少量原玻璃用低饱和灰绿。深色地面附近的细线在远景仍较弱，近景可辨。 | (−20.65, 26.35, −6.80) → (−19.76, 22.95, −1.91) |
| [arch_3d_printing_architecture](arch_3d_printing_architecture.webp) | 水泥壳、工具和嵌入件曾共用白模实体。[过程影片](../../../apps/web/public/exhibits/arch_3d_printing_architecture/video/final-clip-without-bgm.mp4) 从浅色基台堆叠到灰蓝构件，后段另用明亮色标记施工进程。 | 暖灰高粗糙度水泥为主，208 个源金属节点用蓝灰表达装备与连接件，已有玻璃槽用更透明的冷蓝。过程色仅在影片里承担时间标记。 | (−13.07, 30.67, −14.86) → (−12.555, 30.17, −15.53) |
| [arch_lunar_station · A](arch_lunar_station.webp) | 原有一个白壳槽和一个玻璃槽，四个命名舱区共用白壳。[全景](../../../apps/web/public/exhibits/arch_lunar_station/img/01-overview.webp) 保留浅色外壳，两张接口图展示 [绿色与蓝色](../../../apps/web/public/exhibits/arch_lunar_station/img/04-residence-ecology-link.webp)、[陶红与黄色](../../../apps/web/public/exhibits/arch_lunar_station/img/05-manufacture-science-link.webp) 导视。 | 给生态、居住、制造、科研四个既有节点分别配草绿、灰蓝、陶红、沙黄；共享中庭压低明度，环带玻璃略冷。俯视以象牙白屋面为主，内舱色主要从侧面开口读到。 | (−24.72, 24.63, −4.26) → (−26.99, 22.61, −5.74) |
| [arch_mongolia_new_city](arch_mongolia_new_city.webp) | 壳体、玻璃、场地和暗部已有四槽，但原场地与建筑同为浅灰绿。[鸟瞰](../../../apps/web/public/exhibits/arch_mongolia_new_city/img/02.webp) 和 [街道](../../../apps/web/public/exhibits/arch_mongolia_new_city/img/04.webp) 显示白塔、土色道路及低饱和景观。 | 保留原四槽及双塔亮度，以土褐场地和橄榄灰细部衬托塔群。玻璃偏冷；沿用 GLB 中的 0.08 高亮强度。 | (−19.08, 24.65, −6.40) → (−19.76, 22.82, −9.20) |
| [arch_the_home_alive · B](arch_the_home_alive.webp) | 粉色围护、绿色可动件、蓝紫家具和带 alpha 的穿孔屏已有完整分工。 | 沿用原颜色、四张 sRGB 纹理、透明度和 0.08 高亮，作为材质校准件。 | (−25.50, 23.82, −4.47) → (−26.97, 22.89, −5.66) |
| [photo_nyc_storybook · Memory Capsule](photo_nyc_storybook.webp) | [作者黑白跨页](../../../apps/web/public/exhibits/photo_nyc_storybook/page-03.webp) 显示在独立的 sRGB 屏幕上。manifest 类型为 image，墙上的框与屏由 WallStorybook 构建。 | 保留照片、书页黑位与文字。准星只提亮外框，E/Q 翻页保持原样。对照取同一序言跨页。 | (−17.98, 30.90, −14.16) → (−17.98, 30.90, −15.96) |

## 材质归属与开销

配色只在 [展品挂载](../../../apps/web/src/scenes/exhibits/SceneExhibitPlacement.tsx) 时执行。[覆盖层](../../../apps/web/src/scenes/exhibits/exhibitMaterialOverrides.ts) 按源材质与目标外观缓存克隆。具有底色纹理、顶点色或颜色属性的网格保留作者底色。材质数组保持顺序与组绑定；法线、贴图及其色彩空间、单双面、flatShading 和几何由原对象提供。现有透明网格使用原透明队列，玻璃测试深度、关闭深度写入，并排除于静态投影。卸载先还原材质引用，再释放本次挂载的克隆，可在 StrictMode 和距离卸载后重建。

只在三份 SPACE 展示 GLB 的合并前保留了一个额外实体槽，实际配色仍由运行时决定。对应的公开源 GLB、Focus 文件与粒子缓存均沿用基准。三个资产各保留一个 glTF mesh，primitive 从 2 个增至 3 个，仍使用索引几何和现有 BVH。对每件实物的三个 primitive 各发一条射线，共九条：加速与原生射线命中相同对象，距离差小于 0.00001 米。Tree Habitat、UABB、3D Printing 分别有 2、2、3 个 primitive 达到加速条件。未引入纹理或逐帧材质更新。

| SPACE GLB | 三角面（前 → 后） | 文件字节（前 → 后） |
| --- | ---: | ---: |
| Tree Habitat | 48,248 → 48,248 | 2,717,672 → 2,441,592 |
| UABB | 48,249 → 48,250 | 3,087,924 → 2,804,108 |
| 3D Printing Architecture | 48,246 → 48,245 | 2,957,156 → 2,693,052 |

合计 144,743 个三角面，下载量减少 824,000 字节。按同机位实测的 draw calls、透明材质状态与高亮见 [浏览器记录](capture.json)。

## 验证与整合边界

- Windows Chrome 158，隔离 Playwright 浏览器，开发端口 53746，截图 1160 × 740。由 Enter 进入项目实际场景，使用固定相机位置与注视点拍摄，每对截图采用相同的光照、后处理和渲染档位。仅在图像对照时隐藏 HUD。此工作树的 C/D 路径别名会让 Vite 开发模式误读大厅标题字体，开发取证将该请求交给当前安装的同一份 Three 字体。生产冒烟直接从构建产物读取字体。
- 两个后端均逐件瞄准，检查真实射线触发的 emissive、透过玻璃可见的内层和另一侧视角。六个模型的透明部件均不写深度；摄影书沿用独立屏幕材质。B 位穿孔纹理与书页的中心区域（280 × 160 像素）在两后端的前后 PNG 中逐像素相同。[WebGPU 近景](hover-full.webp) · [WebGL2 近景](hover-simplified.webp)
- 开发实测 WebGPU 的静态主光阴影为 4096 × 4096。WebGL2 使用项目原有简化档。两者均保留 pointer lock；摄影书从序言翻到下一跨页，再返回。开发取证无框架遮罩、页面错误或控制台告警。
- 生产构建做根路径演示时使用 `npm run build -w apps/web -- --base=/`。Chrome 从 Enter 进入后默认使用 WebGPU。在独立上下文中模拟浏览器不提供 WebGPU，SPACE 自动选择 WebGL2 并加载全部六个模型。两个生产上下文均实际按 E 从 A 位月面站转到 B 位可变住宅，再按 Q 回到 A，返回后指针仍锁定。默认相对 base 的构建通过分包契约，在根路径直接预览会触发基准已有的 Router basename `/.` 问题。
- `npm run verify:quick` 和 `npm run build:chunks` 均在该工作树物理路径通过。新增覆盖检查共享材质、同材质不同节点、数组槽、贴图与顶点色、重复挂载和 dispose；真实资产断言检查三个 SPACE 额外槽和原 Focus 结构。
- **可接收进整合分支。** 针对现有共用清单的只读检查返回差异。总审需在所有路线合并后运行 `npm run asset:audit`、审阅清单并运行 `npm run asset:check`。本路线没有更新共用清单或放宽 gate。覆盖范围为本机 Chrome，长期 GPU 内存、跨厂商驱动及移动浏览器未实测。
