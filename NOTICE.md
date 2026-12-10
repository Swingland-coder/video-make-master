# NOTICE

video-make-master（视频制作大师）的代码与文档以 **Apache License 2.0** 发布（见 [LICENSE](LICENSE)），**允许商业使用**。本文件记录随片使用的素材、字体，以及运行时依赖的许可。

`remotion/` 下的全部组件、镜头语言、校验规则与文档均为本仓库自己实现。

## 素材

### 背景音乐（`assets/music/`）

8 首 Kevin MacLeod（incompetech.com）的钢琴曲，**CC BY 4.0**。文件不随 git 分发，由 `scripts/fetch-assets.mjs` 按 SHA256 下载校验；节拍与能量数据在 `assets/music/library.json`。

| 仓库内文件 | 曲名 | 来源 |
|---|---|---|
| `piano-uplift.mp3` | Vision of Persistence | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Vision%20of%20Persistence.mp3 |
| `piano-drive.mp3` | Midday Dance | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Midday%20Dance.mp3 |
| `piano-steady.mp3` | Stoic Morning | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Stoic%20Morning.mp3 |
| `piano-pulse.mp3` | Dream Culture | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Dream%20Culture.mp3 |
| `piano-bright.mp3` | Water Droplets on the River | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Water%20Droplets%20on%20the%20River.mp3 |
| `piano-cello.mp3` | Reawakening | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Reawakening.mp3 |
| `piano-gentle.mp3` | Luminous Rain | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Luminous%20Rain.mp3 |
| `piano-dreamer.mp3` | Dreamer | https://incompetech.com/music/royalty-free/mp3-royaltyfree/Dreamer.mp3 |

**署名要求（CC BY 4.0）**：用了哪首，成片或发布简介里就要有哪首的署名。编译器会自动把下面这三行写进片尾（剪辑、评述剪辑、场景演示三种模式都会）：

```
"<曲名>" Kevin MacLeod (incompetech.com)
Licensed under Creative Commons: By Attribution 4.0
https://creativecommons.org/licenses/by/4.0/
```

**改动声明**：video-make-master 会对音乐做响度归一化（−20 LUFS）、裁剪与淡入淡出，属于 CC BY 4.0 意义上的「修改」，署名时请一并说明。

### 字体（`remotion/public/fonts/`）

Noto Sans SC（可变字重），**SIL Open Font License 1.1**，许可全文见 `remotion/public/fonts/LICENSE.md`。文件同样由 `scripts/fetch-assets.mjs` 下载校验。OFL 允许随软件再分发与商用，渲染出的视频成品不受限制。

## 运行时依赖（不随仓库分发）

| 依赖 | 许可 | 说明 |
|---|---|---|
| Remotion 4.0.x（`remotion`、`@remotion/bundler`、`@remotion/renderer`） | **Remotion License（非 OSI 开源）** | 个人与不超过 3 人的公司免费；更大的公司需购买 Company License；批量/自动化渲染属 Remotion for Automators（按渲染次数计费）。使用前请自行确认是否需要授权：https://www.remotion.dev/pricing |
| React / React DOM 18 | MIT | 仅渲染时在 bundle 内使用 |
| ffmpeg / ffprobe | LGPL/GPL（取决于构建） | 需包含 libx264、libfreetype 等滤镜 |
| Python：numpy、Pillow、pdfplumber、pypdfium2 | BSD-3 / HPND / MIT / Apache-2.0 | 见 `requirements.txt` |
| macOS `say`、swiftc + Vision | Apple 系统工具 | 配音与 OCR；可替换或跳过 |
| Chrome Headless Shell | BSD-3-Clause（Chromium 系） | 首次渲染时由 Remotion 自动下载 |
| 你配置的模型端点 | 取决于服务商 | 文档、抽帧、字幕会被发送到你配置的接口，见 [SECURITY.md](SECURITY.md) |
