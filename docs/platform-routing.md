# SPACE 与 STUDIO

桌面首页提供两个入口，手机直接进入 STUDIO。两端根据同一组作品编号和双语内容定位。

| 地址 | 进入位置 |
| --- | --- |
| `/` | 桌面门厅或手机 STUDIO |
| `/#studio` | STUDIO 机箱 |
| `/works/` | 桌面作品目录或手机作品抽屉 |
| `/works/:exhibitId` | 当前作品的机箱投影 |
| `/profile/` | 小树的个人简介 |
| `/devstories/` | 手记本的开发日志 |

[桌面路由](../apps/web/src/desktop/desktopRoute.ts)和[手机路由](../apps/web/src/mobile/mobileRouteView.ts)共同使用[旧作品地址映射](../apps/web/src/app/previousWorks.ts)。静态发布保留链接预览与刷新入口，内容由 STUDIO 展示。
