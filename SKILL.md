---
name: video-make-master
license: Apache-2.0
description: 把文章/PDF/讲稿做成有配音的讲解视频（Remotion 渲染）：理解文档 → 写逐拍台本 script.json → 配音编译、看帧、出片。适用于“把这篇文章/文档做成讲解视频”。剪辑模式：实拍素材 → 要点轮播（“把这段视频剪成精华”）。评述剪辑：演讲/发布会原片 → 带旁白的观点解读片（“把这场演讲做成解读视频”）。场景演示：App/网页操作录屏 → 产品运营视频，竖屏 9:16 默认（“用这些录屏做产品演示视频”）。Use when turning an article, PDF, talk, footage or screen recording into an explainer video, highlight reel, commentary video or product demo video.
---

# video-make-master（视频制作大师）

三阶段骨架：**理解文档 → 写台本 → 生成视频**。`script.json` 是唯一编辑源。你负责讲什么、按什么顺序、每拍用哪个镜头表达；`build` 用真实配音时长计算所有时间（锚点、字幕、转场）。不要手写任何时间。

工具位于本 skill 目录，下文 `vw` 指 `node <skill目录>/bin/vw.mjs`。工程目录 `<dir>` 自定。开工前先跑 `vw doctor` 确认环境；模型端点、密钥与配音引擎的配置见 [docs/CONFIGURATION.md](docs/CONFIGURATION.md)。

**数据流向**：`annotate`、`footage`、`see` 会把配图、抽帧、字幕文本和渲染静帧发给你配置的模型端点；`screens`、`demo`、`cut`、`talk`、`build`、`snap`、`render` 不出站。素材敏感时用 `vw footage --no-llm`（只做本地测量，片段区间手写 `src:[a,b]`）。

## 阶段一：理解文档

```bash
vw init <source.pdf|.md|.txt> <dir>      # 抽正文 source.txt、配图 media/、assets.json
vw annotate <dir>                        # 视觉模型标注每张图：主体、可放大区域、图中文字、遮挡问题
```

读 `source.txt` 和 annotate 的输出，查看 `<dir>/media-contact.jpg`。然后写 `<dir>/keyinfo.md`（给自己用，几行即可）：

- 观众是谁，看完应该记住哪一句话。
- 原文的主线：问题 → 回答 → 展开 → 收束。挑 4–6 个要点，每个要点一句话，附原文出处。
- 哪些图能用、各自适合哪一拍；有白色方块、马赛克、水印的图只用区域裁切或不用。
- 忽略网页导航、推荐列表、阅读数等噪声。

## 阶段二：写台本

先运行 `vw catalog` 看全部镜头，再读 [references/script.md](references/script.md) 的字段说明与选镜规则，然后写 `<dir>/script.json`。

写法要点：

1. **先写口播。** 每拍一句完整口播（say），整片读起来是一段连贯的讲解，开头是钩子或问题，结尾回到开头并收束。90 秒约 11–13 拍，总字数约 330–380 字（配音约 4.4 字/秒）。
2. **再定意图。** 每拍问：这一拍要让观众得到什么——一个数字、一组对比、一个结构、一句原话？写进 `intent`。
3. **最后选镜头。** 按意图和可用素材选 `shot`。画面表达意义，而不是把口播搬上屏幕：架构就让它分层叠起，闭环就让它转起来，汇聚就让它流进去。画面文字是 ≤12 字左右的提炼。
4. **对齐口播。** `anchor` 选口播中关键变化发生的那个词；多站镜头的 `marks` 依次写口播里对应每一项的词。
5. **相邻拍要变。** 换镜头类型、换构图重心；用 `relation` 表达与上一拍的关系，编译器据此选转场。

```bash
vw check <dir>        # 校验参数、素材、区域、出处、节奏；有 ✗ 必须改完
```

`check` 的 △ 提醒也要逐条判断。

## 阶段三：生成视频

```bash
vw build <dir>        # 逐拍 TTS（默认 Tingting），按真实时长编译 timeline.json，混音 voice/mix.wav
vw snap <dir>         # 渲染每拍落定帧 → <dir>/contact.jpg
vw see <dir>          # 视觉模型逐拍审查落定帧（重叠、截断、遮挡、跑题）→ review.json
vw render <dir>       # 出片 <dir>/out/final.mp4（--draft 为半分辨率快速预览）
```

- 先看 `contact.jpg`（能直接看图就看图），再看 `see` 的结果。有问题回到 `script.json` 改：文字太长就缩短，区域不对就换区域或换镜头，画面空就换更有内容的镜头。改完重新 `check → build → snap`。
- 单拍细查：`vw snap <dir> --beat b05` 会渲染该拍的开头、落定、结尾三帧到 `<dir>/snap/`。
- 总时长偏离目标超过 10% 时增删口播，不要靠 `pause` 硬凑。
- 配音默认开启（macOS `say`）。没有 `say` 的环境把 `tts.engine` 改成 `command` 接任意 TTS 命令行，或用 `--mute` 出无声版（时长按字数估算）。
- 无人值守时，各阶段的确认一律视为通过，但三阶段的产物（keyinfo.md、script.json、timeline.json、review.json）都要保留。

## 剪辑模式（实拍素材 → 要点轮播）

输入是视频而不是文档时走这条线。重点是剪，不是讲：不配音，时长由片段决定。

```bash
vw footage <video> <dir>   # 裁黑边、OCR 烧录字幕得到原话、逐秒画面描述、高光时刻 → footage.json、footage/moments.jpg
vw cut <dir>               # 校验并编译 cut.json：清理片段、变速、定格、卡强拍、原声闪避、混音 → timeline.json
vw snap <dir>              # 每段画面中点 + 要点标题卡 → contact.jpg
vw render <dir>            # 出片 out/final.mp4
```

读 `footage.json` 和 `footage/moments.jpg` 后写 `<dir>/cut.json`，字段与写法见 [references/cut.md](references/cut.md)。用户给了要点就按用户的；没给就自己挑 3–5 个，每个都要有能证明它的画面。看 `contact.jpg` 检查标题是否压住人脸、片段是否选错，改 cut.json 后重跑 `cut → snap`。

## 评述剪辑模式（演讲/发布会 → 观点解读片）

适用：素材是一段演讲、发布会或访谈，需要做成 3–5 分钟的解读片，让观众看完能复述主要论点。原片可以没有声音，原话从烧录字幕识别。

1. `node bin/vw.mjs footage <video> <dir>`（十几分钟的素材约 10 分钟）。
2. `node bin/vw.mjs transcript <dir>`：通读原话（q 编号）和镜头表（s 编号）。
3. 按论证链列 6–8 章，写 `<dir>/talk.json`。格式、图形类型和写法见 **references/talk.md**，动笔前先读。
4. `node bin/vw.mjs talk <dir>`：校验并编译，✗ 全部改掉再继续。校验内容：数字必须在原话或画面里出现，引语必须逐字，每拍必须挂原话。
5. `node bin/vw.mjs snap <dir>`：看 contact.jpg，确认图形没压住人物、大屏可读。然后 `node bin/vw.mjs render <dir>`，成片在 out/final.mp4。

视觉：原片保持原貌，不加调光调色；人物要突出就选原片的讲者近景。配音用 say。

## 场景演示模式（操作录屏 → 使用场景片）

适用：素材是 App、小程序或网页的操作录屏，要做成产品演示或运营宣传片。先按 **references/formats.md** 选形式（第一人称代入 / 产品特色混剪 / 痛点→解法 / 上手教程 / 数据口碑），再按该形式的骨架写场景。不做功能清单；第一人称代入要走剧情链，每一场由上一场的结果引出。

1. `node bin/vw.mjs screens <dir> <rec1> [rec2 ...]`：录屏分析（操作事件、静止段、屏幕文字、总览图）。
2. 读 `screens/screens.md` 和总览图，先读 **references/formats.md** 选形式，再写 `<dir>/demo.json`。字段、运镜表见 **references/demo.md**，运镜参数见 references/moves.md。
3. `node bin/vw.mjs demo <dir>`：校验并编译，✗ 全部改掉。校验内容：形式骨架（role 顺序）、剧情链（第一人称代入）、每场拍到真实操作、画面样式不单调、素材用全；数字必须在屏幕上出现过；推近不能超过录屏分辨率；强手法限次；死画面全片 ≤15%。
4. `node bin/vw.mjs snap <dir>` 看 contact.jpg，再 `node bin/vw.mjs render <dir>`。

画幅由 `aspect` 定（9:16 / 16:9 / 1:1 / 4:5 / 3:4），竖屏录屏默认 9:16。竖屏素材不要走剪辑模式（会被裁成横条，校验会拦）。

## 约束

- 画幅：四种模式都可以在 script.json / cut.json / talk.json / demo.json 顶层写 `aspect`（`16:9` / `9:16` / `1:1` / `4:5` / `3:4`）。讲解、剪辑、评述剪辑默认 16:9；设成竖屏等画幅时，16:9 画面整体按宽度放进画布，标题和当前章节放在画面上方，大字幕放在下方。场景演示默认 9:16，按画幅重新排版（设备、标签、字幕各自定位）。均为 30fps。讲解模式在 16:9 画面里底部 y≥900 是字幕带，镜头不往里放内容。
- 事实、数字、人名、引语必须来自原文；sourceRefs 逐字摘抄。不确定的内容不要写。
- whip/flash 强转场全片合计 ≤2；`statement` ≤2；同一镜头不连用 3 次。
- 讲解模式不加背景音乐；剪辑模式用 `assets/music/` 里的钢琴曲；评述剪辑和场景演示默认低音量钢琴垫底。
- **画面上不出现页码和编号**：不写 `01 / 05`、`第 3 章`、`PART 2`、`①②`，列表也不写 01/02 序号。视频是连续的，观众不需要知道自己在第几页，带页码就像在放 PPT。章节靠标题和画面转换来区分，顺序靠旁白（“第一……第二……”）来交代。各模式的校验都会把这类文字报 ✗。
- 演讲类素材要做“讲清楚他讲了什么”时用评述剪辑，不用剪辑模式（剪辑模式只有要点字，没有论证）。

## 素材与许可

背景音乐（CC BY 4.0）与字体（OFL）的来源和署名要求见 [NOTICE.md](NOTICE.md)。`remotion/` 下的组件、镜头语言与全部校验规则都是本仓库自己实现。
