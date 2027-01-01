# LizzardKevin SPACE

在仓库根目录运行 `npm ci` 和 `npm run dev:local`。桌面端可以进入 SPACE 或 STUDIO，手机端进入 STUDIO。旧链接通过 [路由映射](../../docs/platform-routing.md) 定位到同一展厅内的内容。

[整机模型](studio/models/SPACE-B.glb) 保留完整网格、材质和装配层级。[studioModel.mjs](studioModel.mjs) 在构建时分别生成桌面和手机用的机箱，手机只下载较小的一份。完整源模型不会复制到网站。手柄、相机、两把贝斯、手记本和树的几何由 [studio](studio) 下对应模块建立。

网站只使用项目配乐和场景音效。作品照片、展厅模型和拟音按各自的入口加载。执行 `npm run verify:quick` 与 `npm run build:github-pages:chunks` 验证。
