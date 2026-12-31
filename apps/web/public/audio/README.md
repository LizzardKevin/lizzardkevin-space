# SPACE 展厅音频

## 主展厅《玻璃在水下 B》

主展厅使用 `space-gallery.mp3`。入口先响起两侧的短句，进入展厅 10 秒后，配乐用 4 秒淡入。查看个人档案、开发日志和作品时，配乐降至展厅音量的 36%，展厅内的空间声暂停。作品页视频出声时配乐静音，静音播放视频或暂停视频后配乐恢复。隐藏网页会暂停配乐，返回时从原处续播。

原曲由大树指定使用 Suno 生成，曲目编号 `5479a7f1-d531-4775-bea6-4ec790229795`。原始文件 `SPACE - 玻璃在水下 B.wav` 为 48 kHz 双声道，时长 184.8 秒，SHA-256 为 `0c4d6c320186009261270853a63b26ea5e5c9b6c3e9999b4c4adaee4d0f46f13`。网站仅收录剪辑后的 MP3。

### 剪辑与复现

循环保留 160 拍。收束的加速段与开头第一个鼓点交叠 40 毫秒，文件边界移到原曲约 4.814 秒的轻声处。低频和 250 Hz 附近略做衰减，给脚步和展品机关留出空间。入口、展台贝斯和展品回应的音高以 F 为基准。`galleryScore.ts` 按解码长度和实际播放位置对齐下一个拍点。

使用 FFmpeg 8.1.2 在仓库根目录执行以下命令，替换原件路径即可。

```sh
ffmpeg -i "SPACE - 玻璃在水下 B.wav" -filter_complex_script scripts/audio/space-gallery.ffgraph -map "[gallery]" -map_metadata -1 -metadata title="玻璃在水下 B" -metadata artist="LizzardKevin SPACE" -metadata comment="SPACE gallery / Suno 5479a7f1-d531-4775-bea6-4ec790229795" -c:a libmp3lame -ar 44100 -b:a 128k apps/web/public/audio/space-gallery.mp3
```

解码后每声道 5,963,378 个采样，时长 135.224 秒。成品大小 2,164,790 字节，整体响度 −25.6 LUFS，真峰值 −10.6 dBTP。文件首尾各 20 毫秒的均方根电平差在左右声道分别为 0.94 和 0.69 dB。网页实际重新起播的间隔还受浏览器影响。

## STUDIO 唱片与悬停试听

播放器按 `studio/records.json` 对应的原曲库随机播放，每首取连续一分钟，保留原来的逐曲音量。蓝色徽章对应《Athena, The Tireless One》，立牌对应《Ad astra》。这两段与播放器曲库分开，移开时淡出，再次悬停从上次位置继续。切换曲目和悬停时按需读取试听文件。

## 早期配乐《高窗漫步》 / Clerestory Walk

以下来源、旧版试听和浏览器记录均针对 `clerestory-walk.mp3`。

### 来源与使用范围

2026-12-04 在项目作者的 Suno Pro 有效期内，以原创提示和空白歌词生成两首完整的 v6-mini 器乐。两首均通过作品菜单的 **Download → MP3 → Unlock & Download** 取得，下载弹窗显示 Plan Pro。本次仅提交较长一版的网页循环。生成、选曲与剪辑由 Codex 为 LizzardKevin SPACE 完成。建议署名「Clerestory Walk · LizzardKevin SPACE，使用 Suno 生成」。

| 候选 | 原始时长 | 官方下载件 SHA-256 |
| --- | --- | --- |
| [第一版](https://suno.com/song/0f030fc7-11d9-4390-8de2-83439ae3478c) | 2:52.65 | `88c4094c1062c0a1d8993800cabdb57f6f6f0a0eb9f0c50b79ea43395432a217` |
| [第二版 · 入选](https://suno.com/song/62deb14b-fb1c-4dfe-932d-a8ec2225d178) | 2:59.97 | `346311c6c58ca2ddfea2b71434288e1557dcff0a07825ef1f2d51fa644d94f72` |

**本项目的授权依据。** 2026-09-03 生效的 Suno 条款将其在 Pro 订阅者自行提交并生成的输出上拥有的权利转让给订阅者。商用以通过官方渠道取得许可下载为条件，条款允许附带的编辑、处理和转码。Suno 的帮助页列举在游戏中使用、分发及独立销售。基于这些条款与本项目作者的授权，本仓库可携带该循环文件，以便克隆、构建和托管 SPACE，包括 GitHub Pages 的网页播放。此音频按上述项目用途提供，不在此授予 CC0 或其他用途的开放素材许可。Suno 不保证输出在各法域均产生著作权。[服务条款](https://suno.com/terms) · [付费订阅的使用权](https://help.suno.com/en/articles/9601665-what-rights-do-i-have-with-a-paid-subscription)

**生成提示**（歌词栏留空，未使用参考音频、声音模型或 Remix）

> Instrumental architectural chamber electronica, 82 BPM, 4/4, for a quiet gallery walk. A short felt-piano question answered from across the room by muted vibraphone; change the last note on each return. Warm pizzicato bass, occasional soft brushed pulse, wide early reflections and a dry center. Leave whole beats empty for footsteps and a projector switch. A middle passage inverts the motif; settle back onto the opening harmony, steady pulse and room tone at both ends for a loop. Intimate, curious, lightly syncopated. Instruments only throughout. No voice, humming, breath samples, chant, choir, lyrics, spoken word, risers or big drums.

### 剪辑与复现

第二版原曲响度范围为 5.1 LU，第一版为 8.5 LU。选取第二版内部两段和声、节拍及响度接近的位置，保留 89.248 秒。在落点前交叉混合 160 毫秒的头尾，用两个窄频段给投影换片的 215 Hz 与 290 Hz 提示音留空间。只引用正式下载件的音频流，沿用来源标签。最终文件为 44.1 kHz 双声道 MP3，128 kbps。

从仓库根目录，把下方的源文件路径换成 SHA-256 与上表第二行一致的官方原件。命令保留作品标题、作者和包含生成时间及 ID 的原始注释。

```sh
ffmpeg -i "Clerestory Walk (1).mp3" -filter_complex_script scripts/audio/clerestory-walk.ffgraph -map "[gallery]" -map_metadata 0 -c:a libmp3lame -ar 44100 -b:a 128k apps/web/public/audio/clerestory-walk.mp3
```

### 本地验收记录 · 2026-12-04

| 解码后的 MP3 | 旧曲 | 展厅版 |
| --- | ---: | ---: |
| 文件大小 | 4,879,196 B | 1,429,301 B |
| 时长 | 243.880 秒 | 89.248 秒 |
| 整体响度 | −17.7 LUFS | −24.7 LUFS |
| 真峰值 | −4.4 dBTP | −8.9 dBTP |

- **人声筛查。** 生成时歌词留空。用本地 YAMNet 以 0.48 秒步进扫描两个完整版本。第二版的 singing、speech、choir、chant、humming 各类别全曲最高模型分数均低于 0.025。第一版的 singing 最高为 0.070。这是自动筛查，保留听者复核空间。[YAMNet 模型说明](https://github.com/tensorflow/models/tree/master/research/audioset/yamnet)
- **接缝。** 先拼接同拍乐句，再把文件起点移到内部的安静处，给 HTML5 播放器重启循环留出余地。解码长度为每声道 3,935,837 样本。文件首尾单样本差为左 −68.1、右 −64.5 dBFS，两侧各 20 毫秒的 RMS 相差 0.53 dB。
- **交互混音。** 在桌面 Chrome 以已有会话位姿面向投影，真实按 E、Q 和 W，记录到两个换片音和行走脚步。按默认通道增益，将实际换片缓冲与五个脚步 WAV 的最强 20 毫秒，对比全曲同频带的第 95 百分位背景 RMS。五个脚步在 40–180 Hz 高出 6.5–9.0 dB，两个换片音在 185–245 Hz、260–320 Hz 分别高出 5.2、3.3 dB。
- **播放所有权。** 大厅未请求配乐，进入后仅一个音乐元素播放。实测该元素的默认音量为 0.126，展品压低后为 0.0567。主音量或 BGM 通道设零时静音，路由往返后继续保持静音。可用已有 Playwright 安装复测淡入及页面隐藏与路由的组合，先设置 `SPACE_PLAYWRIGHT_MODULE`，再运行 `node apps/web/tests/space/gallery-score.browser.mjs <本地预览的根 URL，含末尾斜线>`。
- **浏览器时序。** 另用独立 Chrome 配置和受控前台焦点触发浏览器的原生可见性事件。隐藏时播放停在 4.155 秒，可见时从同一位置恢复。将 Howl 定位至片尾后，其正常循环在 89.248 秒处回到开头；这次 HTML5 `ended` 到下一次 `playing` 事件相隔约 69 毫秒。设备扬声器、耳机及 Safari/iOS 的听感尚待复核。

**历史基准。** 旧曲在提交 `8061b8209bcfa2df823bbe0b821fa0adae99409c` 的 `apps/web/public/audio/space_background_looped.mp3`，SHA-256 为 `d9991fdfc4fd062b00c6ac615140272ea8cb94e3253bfdeb7dd1a46d2083dcc8`。该版本可用于本地还原和对听。旧混音命令 `npm run audio:remix-space-bgm -- <source.mp3> [output.mp3]` 默认写入系统临时目录。

## 空间声音

`footstep_01.wav` 至 `footstep_05.wav` 按步频随机播放，避免连续重复。`jump_start.wav`、`jump_land.wav` 用于起跳和落地。脚步在左右耳之间轻微交替，脚底摩擦声与展厅的反射声一起合成。靠近放映机能听见卷片声，换片和翻阅摄影书各有不同的提示音。展台的马达声随下降、旋转、升起和停稳而变化。

入口旋律、展品回应、乐队展面的贝斯短句和环境音均由浏览器在现场合成。贝斯跟随主展厅配乐的播放位置，不使用乐队视频的翻演音轨。关闭顶部音符会同时关闭配乐和这些旋律，保留环境声与交互音效。
