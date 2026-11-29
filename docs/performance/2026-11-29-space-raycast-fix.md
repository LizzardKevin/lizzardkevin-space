# SPACE 射线性能修复与复检

日期：2026-11-29（Asia/Shanghai）。对照版本为 `719f5b69773882d21e56daf113b49267d947f726`，修复位于独立 worktree 的修复分支中。目标是在用户截图附近的展厅机位，保持视觉质量并使平均帧率超过 30 FPS；这不是全站或所有设备的性能保证。

## 原因与修复

先前生产构建的同机位 A/B/A 探针显示，六个透明、未激活的施工提示仍每帧分别递归求交整个场景，是主要 CPU 热点；关闭该检测后 FPS 约从 16 提高到 104，恢复检测后回到约 16。计时插桩约 52 ms/帧，插桩会扰动帧率，不能把这当作 GPU 耗时。随后展品交互递归求交约 6–7 ms/帧；静止命中缓存实验只用于定位，并未作为修复采用。详细原始诊断位于本报告末尾的证据目录 `report.md`。

本次做了两项修改：

1. 施工提示仅在激活及淡出期间启用遮挡求交。CSS 260 ms 淡出、文字、DOM、无障碍属性与画面未改变；再保留 50 ms 绘制余量，避免淡出最后一帧透墙。距离回到范围内会立即恢复检测。
2. 对符合静态条件的展品网格建立共享的间接 BVH，加速精确三角面求交；只取需要的最近命中，不缓存上一帧命中。保留原始顶点与索引顺序，不更改全局 Three 原型；动态、变形、实例化、多材质、分组、自定义求交及变更后的几何体回退原生求交，卸载时恢复各网格原有方法。碰撞墙和投影目标继续参加原有的遮挡判定。

这两项均不改变模型、材质、默认画质、分辨率、渲染管线或公开部署。HUD 的 FPS 是帧间隔的平滑值；30 是自适应分辨率目标，非主动限帧器。

## 结果

Windows 11、Ryzen 9 9950X3D、NVIDIA GeForce RTX 4080、驱动 32.0.16.1088，Chrome 158.0.8127.88 无头模式，独立 profile，硬件 GPU compositing/WebGPU enabled，显示器 239 Hz。主画布实际取得 WebGPU context，adapter 返回 `nvidia` / `lovelace`，未提供精确设备名；显卡名称来自系统及 Chrome GL 适配器，不能当成 WebGPU adapter 的设备字符串。

正式构建采用 `/lizzardkevin-space/` base，Full 默认画质、motion blur 默认关闭、DPR 1。目标机位 x=-21.06，y≈22.89，z=-10.54，yaw=-144.15°、pitch=-27.27°，准星命中 Lunar Station；静止场景有原本的轻微 idle camera drift。每个条件为同一浏览器进程内连续三段各 8 秒，FPS = 1000 / 平均 `requestAnimationFrame` 间隔；非 GPU 时间。主画布 drawing buffer 与下表 CSS viewport 相同，小地图另为 470×470。目标 30 FPS 对应平均间隔 33.3 ms。

| Full / WebGPU | 原版 FPS 范围 | 修复 FPS 范围 | 原版 p50 / p95 / p99 (ms) | 修复 p50 / p95 / p99 (ms) |
| --- | ---: | ---: | --- | --- |
| 截图尺寸 2560×1271 | 21.22–21.59 | 239.09–239.46 | 45.9 / 50.0–50.1 / 50.1–54.2 | 4.2 / 4.3 / 4.3 |
| 2560×1440（QHD） | 21.54–21.66 | 238.96–239.71 | 45.8–45.9 / 50.0 / 50.1–54.2 | 4.2 / 4.3 / 4.3 |
| 1920×1080 | 21.22–21.64 | 238.71–239.46 | 45.8–45.9 / 50.0–50.1 / 50.2–54.2 | 4.2 / 4.3 / 4.3 |

修复版上述九段共 72 秒，没有观察到大于 33 ms 的 rAF 间隔或 JavaScript long task；原版目标尺寸三段共 512 个间隔超过 33 ms，记录到 4 个 long task。基准每段帧数、逐帧数组和各段 long task 数均在 `matrix-*/matrix.json`。高帧率接近本机刷新调度上限，并不承诺其他设备能达到该数值；rAF 也不能区分 GPU 完成时间。

分阶段、同目标机位的无修改资源采样：原版 21.02–21.24 FPS；只修施工提示后 130.24–132.23 FPS；再启用 BVH 后 238.83–239.59 FPS。三个阶段各三段 8 秒，原始文件分别为 `fix-baseline-three-20261129/`、`fix-step1-three-20261129/`、`fix-step2-three-20261129/` 中的 `production-clean-baseline.json`。

额外使用应用已有的 Simplified 模式确认主画布为 WebGL2 / ANGLE D3D11，三个分辨率的原版范围为 20.99–21.91 FPS，修复版为 239.83–239.96 FPS，p95 均约 4.3 ms。此模式的画质与 Full 不同，小地图仍是单独的 WebGPU context；这些数据只证明已有回退路径可运行，默认设置仍为 Full。

在施工挡板附近沿实际地面移动的修复版 3 秒样本约 238 FPS，p95 4.3 ms；该动态路线不作为与不同路线的原版严格等价对照。首次进入耗时仅各采一次（Full 原版 6490 ms、修复版 5665 ms），不足以断定启动速度变化。

## 视觉与交互

- 固定相同机位、分辨率、画质并启用减少动态效果后，Lunar Station 截图中 y=120–1149 的整行场景区域逐像素一致；全图平均绝对差 0.0176/255，差异集中在 HUD。施工挡板机位的整张截图逐像素一致。常规动态效果下也比较过截图，但 idle 动画会产生小的时间差；这些静态比较不能覆盖每一帧动画或全部机位。
- 实际场景中，靠近挡板时提示出现；用临时诊断遮挡物遮住时隐藏，移开后恢复；离开时 opacity 从 1 经中间值下降到 0，重新靠近后恢复。0.5 秒统计中修复版附近约 122 次遮挡检测、远离淡出结束后为 0；原版分别为 402、420 次。组件测试另验证淡出全程仍保留遮挡、3 米边界、快速往返及多个提示。
- 对四个实际注册展品 GLB 和合成几何体，比较原生与加速求交的目标、距离、交点、面编号及 UV；覆盖变换、正反面、近远裁剪、错过目标、不可见碰撞墙、转向、清理和不支持类型回退。真实浏览器中三次从 SPACE 进入 Lunar Station、等待粒子就绪、返回 SPACE，目标和指针锁均恢复。
- 投影仪机位在原版与修复版分别验证了提示以及 E 下一张、Q 返回上一张；投影片随机内容无需相同。
- 三次往返后，强制 GC 的浏览器计数仍增长：原版与修复版第一次返回后节点分别均为 421、第二次 608、第三次 795；事件监听器分别均为 1161、1256、1351。清理测试脚本显式句柄后仍存在，原因未确认；对照没有显示本次引入额外增长。此计数不是 GPU/VRAM 或泄漏证明，值得后续单独排查。

## 成本和限制

一次插桩冷启动中建立了 8 个 BVH，累计约 48.9 ms，最长单次 16.7 ms；这是单机单次主线程计时，并非完整启动开销分布。`SpaceHost` 构建产物相对原版增加 43,129 原始字节、约 13,874 gzip 字节；不是整个站点的下载增量，也不等同内存或显存。保留的 BVH 按共享 geometry 弱引用缓存，实际 GPU/VRAM 占用本次未测。

本次只针对截图附近及相关交互复检，没有覆盖所有设备、展厅机位、全部作品详情或长期内存行为。真实用户设备可能受 GPU、浏览器、刷新率、散热和其他任务影响；建议用目标设备在相同 Full 画质和窗口尺寸复测平均 FPS、p95 及操作体验。

## 项目检查与复现

`npm run verify:quick` 通过，含 TypeScript、单元、路由、契约、运行时边界与发布门禁。lint 有原有的 `GalleryRenderPipeline.tsx:194` 缺少 `bloomEnabled` 依赖警告，0 错误。`npm run build:github-pages:chunks` 与 `git diff --check` 通过。用户原有 127.0.0.1:5197 服务在复检后仍由原 PID 16352 监听。

证据目录：`D:/99_Codex/home/worktrees/64e5/perf-evidence-719f5b6/`。其中 `matrix-reference-webgpu/`、`matrix-candidate-webgpu/`、`matrix-reference-webgl2/`、`matrix-candidate-webgl2/` 保存采样、截图、backend、浏览器和每帧数组；`visual-*` 保存固定动态设置截图；`blocker-*-occlusion/`、`projector-*`、`interaction-*-clean/` 保存实际交互及往返数据；`projector-build-inspect/inspect.json` 保存 BVH 构建计时；两个 `.log` 保存检查输出。

复现时从基准源码与修复源码分别执行 `npm run build -w apps/web -- --base=/lizzardkevin-space/`，分别以 5293、5291 端口执行 `npm run preview -w apps/web -- --host 127.0.0.1 --port <port> --strictPort --base=/lizzardkevin-space/`。在证据目录准备 Playwright Core 1.65.1 后，依次运行 `node matrix.cjs reference 5293 full <output-dir>` 和 `node matrix.cjs candidate 5291 full <output-dir>`；将 `full` 改为 `simplified` 可测已有 WebGL2 模式。`visual-reduced-motion.cjs`、`visual-blocker-reduced.cjs` 接受同样的参数；`blocker-occlusion-qa.cjs`、`projector-interaction.cjs`、`interaction-clean-handles.cjs` 接受 label、port、output-dir。浏览器应串行运行以免互相争用 GPU。部分诊断脚本临时改写隔离浏览器收到的 bundle 以计数或获取场景，不改磁盘源码，匹配失败应停止并重新核对；矩阵 FPS 使用正常生产资源。
