<div align="center">

# video-make-master · 视频制作大师

**把文章、PDF、演讲和操作录屏变成带配音的视频 —— 由你的 AI agent 驱动。**

[English](README.md) · **简体中文** · [日本語](README.ja.md)

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Node ≥ 18.18](https://img.shields.io/badge/node-%E2%89%A518.18-brightgreen)](package.json)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)
[![Tests](https://img.shields.io/badge/tests-node%3Atest-informational)](tests/)

</div>

<!--
  主视觉演示 —— 上线前补充：
  <p align="center"><img src="docs/demo.gif" width="720" alt="video-make-master demo"></p>
  并在 GitHub Release 资源里放一段 60–90 秒的视频。
  使用你自己生成的素材。绝不要提交客户的成片。
-->

video-make-master 是一个 **Agent Skill**：一份供你的编码 agent 阅读的 `SKILL.md`，外加一个小型 CLI（`vw`），负责确定性的工作 —— 文本转语音、时间线编译、画面审阅、渲染。你描述想要的视频；agent 逐拍写出脚本；`vw` 把它变成 MP4。

核心规则：**脚本是你唯一要编辑的东西，而且你绝不写时间戳。** `vw build` 会测量真实的配音音频，并由此推导出每一个锚点、字幕和转场。

---

## 它能做出什么

| 模式 | 输入 | 输出 | 脚本文件 |
|---|---|---|---|
| **Explainer** 讲解视频 | 文章、PDF、演讲稿（+ 图片） | 带配音的讲解视频，19 种镜头类型 | `script.json` |
| **Cut** 剪辑 | 原始素材（发布会、vlog、录制） | 要点集锦：片段 + 特效 + 要点卡片 + 卡拍钢琴曲 | `cut.json` |
| **Commentary** 评述剪辑 | 演讲 / 主题演讲 / 访谈录像 | 3–5 分钟的带配音评述解读：论证链 + 逐字引用 + 叠加在原片上的图形 | `talk.json` |
| **Demo** 场景演示 | 应用 / 网页操作录屏 | 产品视频：真实 UI 的动态画面、镜头运动、5 种叙事骨架、默认 9:16 | `demo.json` |

四种模式都接受 `aspect`（`16:9` / `9:16` / `1:1` / `4:5` / `3:4`），用 Remotion 以 30 fps 渲染，并以正确的音乐署名收尾。

---

## 快速开始

```bash
git clone https://github.com/Swingland-coder/video-make-master.git
cd video-make-master
./install.sh                      # → ~/.agents/skills/video-make-master
# or target your agent explicitly:
./install.sh ~/.claude/skills/video-make-master
```

`install.sh` 会安装 Node 依赖、下载音乐与字体（经 SHA256 校验），并检查外部工具。然后：

```bash
export OPENAI_API_KEY=sk-...      # any OpenAI-compatible endpoint, see docs/CONFIGURATION.md
node ~/.agents/skills/video-make-master/bin/vw.mjs doctor
```

如果 `doctor` 全绿，就对你的 agent 说：

> 把 `./article.md` 做成 90 秒讲解视频
>
> *“Turn `./article.md` into a 90-second explainer video.”*

agent 会自己跑完三个阶段：

```bash
vw init article.md ./my-video      # extract text + images
vw annotate ./my-video             # vision model labels each image
#    … agent writes ./my-video/script.json …
vw check ./my-video                # hard validation — ✗ must be zero
vw build ./my-video                # TTS per beat → timeline.json from real audio durations
vw snap  ./my-video                # contact sheet of every beat
vw see   ./my-video                # vision model reviews the frames → review.json
vw render ./my-video               # ./my-video/out/final.mp4
```

提示：`alias vw="node ~/.agents/skills/video-make-master/bin/vw.mjs"`。

---

## 工作原理

```mermaid
flowchart TD
  A[Source: PDF / MD / footage / screen recording] --> B[vw init / footage / screens<br/>extract text, images, OCR, events]
  B --> C[Agent writes one script file<br/>script.json · cut.json · talk.json · demo.json]
  C --> D{vw check<br/>hard rules}
  D -- ✗ --> C
  D -- ✓ --> E[vw build / cut / talk / demo<br/>TTS → real durations → timeline.json]
  E --> F[vw snap → contact.jpg]
  F --> G[vw see → review.json<br/>vision model finds overlap, clipping, off-topic frames]
  G -- problems --> C
  G -- clean --> H[vw render → out/final.mp4]
```

为什么这套设计能自洽：

- **唯一的事实来源。** agent 只写*说什么、按什么顺序说、用哪个镜头* —— 绝不写时间码。`vw build` 测量配音并计算锚点、字幕块和转场重叠。
- **校验不是建议性的。** `vw check` 会拒绝未知镜头、错误的参数类型、不在配音里的 `anchor`/`marks`、不在源文本里的数字和 `sourceRefs`、画面上出现页码、连续三个相同镜头、超过两个甩镜/闪白转场。
- **模型自己审阅自己的画面。** `vw snap` 渲染每一拍稳定后的画面；`vw see` 让视觉模型在你花时间做完整渲染之前，先标出重叠、裁切、遮挡和跑题的画面。
- **品味是编码进去的，不是临场发挥的。** 画面文字是 ≤12 个字的提炼，绝不是配音的复制。架构层层堆叠、循环旋转、收敛流动 —— 画面本身承载含义。

---

## 环境要求

| | 用途 | 说明 |
|---|---|---|
| Node.js ≥ 18.18（推荐 20 LTS） | 全部 | `fetch`、`AbortSignal.timeout` |
| ffmpeg + ffprobe | 全部 | 需要 `libx264`、`libfreetype`（drawtext） |
| Python 3.9+，带 `numpy`、`Pillow` | 全部 | `pip3 install -r requirements.txt` |
| `pdfplumber`、`pypdfium2` | 对 PDF 执行 `vw init` | 其他情况可选 |
| TTS 引擎 | 带配音的模式 | 默认用 macOS `say`；通过 `tts.engine: command` 可用**任意 CLI TTS**（edge-tts、piper、OpenAI TTS…） |
| swiftc + macOS Vision | `vw footage`、`vw screens` | 烧录字幕 OCR；**讲解视频（Explainer）模式不需要它** |
| Chrome Headless Shell | `vw render`、`vw snap` | 首次渲染时由 Remotion 自动下载（约 140 MB，放在当前目录的 `node_modules/.remotion/`） |
| OpenAI 兼容的端点（视觉 + 文本） | `annotate`、`see`、`footage` | `build`、`cut`、`talk`、`demo`、`snap`、`render` 不需要模型 |

**平台支持**

| | 讲解视频（Explainer） | 剪辑（Cut）/ 评述解读（Commentary）/ 场景演示（Demo） |
|---|---|---|
| macOS | ✅ 完整 | ✅ 完整 |
| Linux | ✅ 需配 `tts.engine: command` | ⚠️ OCR 不可用 —— 目前 `footage`/`screens` 需要 macOS Vision（见 [路线图](docs/ROADMAP.md)） |
| Windows | ⚠️ 未测试（请用 WSL） | ⚠️ 未测试 |

---

## 配置

三层，后者覆盖前者：`config.json`（默认值）→ `config.local.json`（已 gitignore）→ 环境变量。

```bash
export VW_BASE_URL=https://api.openai.com/v1   # or OpenRouter / DeepSeek / DashScope / Ollama …
export VW_API_KEY=sk-...
export VW_MODEL_VISION=gpt-4o-mini
export VW_MODEL_TEXT=gpt-4o-mini
export VW_VOICE=Tingting                       # macOS say voice
```

完整参考、供应商预设和可插拔 TTS 的配方：**[docs/CONFIGURATION.md](docs/CONFIGURATION.md)**。

---

## 隐私 —— 哪些数据会离开你的机器

| 命令 | 发送到你所配置的模型端点 |
|---|---|
| `vw annotate` | 项目里的每一张图片（base64） |
| `vw footage` | 覆盖整段视频的帧总览图、完整的 OCR 字幕文本、峰值帧（可能含人脸） |
| `vw see` | 你内容的渲染静帧 |

`vw screens`、`demo`、`cut`、`talk`、`build`、`snap`、`render` 不发送任何数据。本仓库**没有任何遥测**。

- 素材敏感？`vw footage --no-llm` 让一切留在本地（只有 OCR + 镜头列表；之后你用 `src:[a,b]` 手工给出片段范围）。
- 调用日志（`.vw/llm.jsonl`）记录模型名、输入的哈希和 token 用量 —— 绝不记录内容。`VW_NO_AUDIT=1` 可关闭。
- 请核对你所配置的端点的数据处理条款。video-make-master 无法替你做这个决定。

更多：[SECURITY.md](SECURITY.md)。

---

## 仓库结构

```
SKILL.md              what the agent reads (modes, constraints, workflow)
bin/vw.mjs            CLI: doctor init annotate catalog check build snap see render footage cut transcript talk screens demo
lib/                  compilers, validators, media + render helpers, OCR (Python/Swift)
remotion/             React compositions for the four modes (19 shot components)
references/           the specs the agent reads before writing each script file
assets/music/         library.json (beats, downbeats, energy) — MP3s are fetched, not committed
docs/                 configuration, architecture, roadmap
tests/                node:test suite (validators, JSON parsing, TTS engines, asset manifest)
scripts/              fetch-assets (SHA256), lint (syntax + private-info scan), test runner
```

---

## 常见问题

**不接 LLM 能用吗？** `build` / `cut` / `talk` / `demo` / `snap` / `render` 可以 —— 你自己写脚本文件。`annotate`、`see` 和 `footage` 的关键瞬间定位是依赖模型的步骤。

**能用本地模型吗？** 可以，任何 OpenAI 兼容端点都行（Ollama、vLLM、LM Studio…）。视觉能力决定 `annotate`/`see` 的质量。

**Remotion 是开源的吗？** 不是。Remotion 对个人和 3 人及以下的公司免费；更大的公司需要 Company License，自动化批量渲染适用 *Remotion for Automators*（按次渲染计价）。商用前请查看 <https://www.remotion.dev/pricing>。video-make-master 本身是 Apache-2.0。

**仓库里为什么没有音乐文件？** 45 MB 的 CC BY 曲目加一个 17 MB 的字体，会让这个「skill」仓库克隆起来很重。`scripts/fetch-assets.mjs` 会从原始来源下载并校验 SHA256 —— `library.json` 里的卡拍数据只与那些确切的文件匹配。

**音乐是 CC BY —— 必须署名吗？** 是的，而且编译器会替你做：每部用了音乐的成片结尾都会给出标题 / 作者 / 许可 URL。

**做一条 90 秒的讲解视频要多久？** 大约 11–13 拍：几分钟的 TTS + 时间线编译，然后一次 Remotion 渲染（几分钟，取决于你的机器和 `render.concurrency`）。

---

## 路线图

见 [docs/ROADMAP.md](docs/ROADMAP.md)。简短版：跨平台 OCR、更多镜头类型、托管渲染配方、模板库。

## 贡献

欢迎提 issue 和 PR —— 见 [CONTRIBUTING.md](CONTRIBUTING.md)。适合新手的 issue 带有标签；校验器套件是最容易上手的地方。

## 许可与致谢

video-make-master 采用 **Apache-2.0**（[LICENSE](LICENSE)），允许商业使用。音乐、字体与运行时依赖（含 Remotion 的许可条款）列在 [NOTICE.md](NOTICE.md)。

如果 video-make-master 帮你省下了一个下午，点个 ⭐ 能让更多人找到它。
