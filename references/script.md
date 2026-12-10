# script.json 写法

`script.json` 是唯一编辑源。模型只写叙事与视觉选择；时长、锚点帧、字幕、转场重叠全部由 `build` 根据真实配音计算。

## 顶层

```json
{ "title": "片名", "durationTarget": 90, "skin": "night", "beats": [ ... ] }
```

- `skin`：`night`（深色细点网格 + 斜向扫光，适合科技/发布会）或 `paper`（米白纸面，适合政策/财经/人文）。全片一个皮肤。
- `durationTarget`：目标秒数。`check` 按字数估算并提醒偏差。

## 一拍（beat）

```json
{
  "id": "b03",
  "intent": "detail",
  "shot": "photo-focus",
  "relation": "detail",
  "say": "仔细看试点线路的站牌，首班车已经提前到了早上六点。",
  "anchor": "六点",
  "args": { "image": "p2-1", "region": "sign", "label": "首班 06:00" },
  "sourceRefs": ["首班车时间提前至6:00"]
}
```

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | 是 | 唯一，建议 b01、b02… |
| `intent` | 是 | 这一拍要让观众得到什么：hook / claim / turn / evidence / detail / number / proportion / compare / quote / list / steps / principle / sequence / timeline / layers / structure / network / loop / mechanism / converge / chapter / scene / outro |
| `shot` | 是 | 镜头 id，只能从 `catalog` 中选 |
| `say` | 是 | 这一拍的完整口播，8–90 字，口语化。配音和字幕都来自它 |
| `anchor` | 视镜头 | 口播中的一个词。画面的关键变化（换色、放大镜弹出、数字落定、对照亮起）在读到这个词时发生 |
| `marks` | 多站镜头必填 | 与列表参数等长、按口播顺序出现的触发词。读到第 i 个词时第 i 项点亮 |
| `args` | 是 | 镜头参数，类型见下 |
| `relation` | 否 | 与上一拍的关系，决定默认转场：continue→fade，detail→zoom，turn→push，chapter→iris，contrast→wipe，zoom-out→zoom |
| `transition` | 否 | 覆盖入场转场：cut / fade / push / rise / zoom / iris / wipe / whip / flash。whip 与 flash 全片合计 ≤2 |
| `camera` | 否 | 覆盖相机层：none / push / pull / drift / rise。默认取镜头目录里的值 |
| `pause` | 否 | 本拍口播后额外停顿秒数，用于重要结论后留白 |
| `sourceRefs` | 是 | 从 source.txt **逐字**摘抄的短片段（4–40 字），证明这一拍的事实来自原文。hook/outro/chapter 可省略 |

## 参数类型

`lib/shots.json` 中每个参数都写了类型，`!` 表示必填。

- `text:N`：字符串，视觉宽度 ≤N（汉字算 1，英文字母和数字算 0.55）。
- `num:N`：含数字的字符串，如 `"30%"`、`"7909"`、`"10年"`。
- `pct`：0–100 的百分数，如 `"37%"`。
- `image`：`assets.json` 中的图片 id，如 `"p2-1"`。
- `region:image`：该图片标注里的区域 id，如 `"headline"`。没有合适区域就换镜头，不要编。
- `sub:K`：参数 K 的子串，用于标出重点词。
- `idx:K`：列表 K 的下标（从 0 开始）。
- `pair`：`{"label": "≤10", "value": "≤8 可选", "note": "≤24 可选"}`。
- `list:T:a-b`：长度 a 到 b 的列表。`item` 是 `{"title": "≤12", "desc": "≤20 可选", "image": "可选"}`；`node` 是 `{"label": "≤6", "kind": "human|agent"}`；`point` 是 `{"label": "≤8，如年份", "title": "≤12", "desc": "可选"}`。

## 怎样选镜头

先问这一拍的意图，再看手里有什么素材：

- 有清晰的现场照片、且口播在讲“这件事发生了” → `photo-hero`；要指出照片里某处细节 → `photo-focus`（需要区域）。
- 一个关键数字 → `number-hero`；比例 → `unit-grid`。
- 新旧对比、纠正误解 → `strike-replace`（一句话的翻转）或 `compare-split`（两组同口径信息）。
- 并列的 2–4 条要点 → `step-stack`；有图可配时 → `split-photo-points`；三条且是全片骨架 → `triad-3d`。
- 分层架构 → `layer-stack`；闭环、迭代 → `loop-cycle`；汇聚、沉淀到平台 → `converge`；协作关系、网络 → `network-grow`；有年份的演进 → `timeline-run`；多张同类图片 → `gallery-dolly`。
- 原话引语 → `quote-pull`（可配人物照片区域）。
- 开场钩子 → `title-impact`；收束 → `outro-reprise`。`statement` 只在确实没有更好画面时使用。

## 节奏规则（check 会强制）

- 同一镜头不能连续 3 次；任一镜头不超过全片拍数的 1/3（至少允许 2 次）。
- 画面文字是提炼，不是字幕：不能和口播同句。引语镜头除外。
- 带图的镜头要看 `annotate` 的输出：标注里有白色方块、遮挡、水印问题的图片，尽量只用区域裁切或换图。
- 口播中的数字必须出现在原文；sourceRefs 必须逐字来自原文（标点不敏感）。

## 一个多站镜头的例子

```json
{
  "id": "b06", "intent": "steps", "shot": "step-stack", "relation": "continue",
  "say": "新规落地分三步：先在两个城区试点，再扩到全市，最后接入医保结算。",
  "marks": ["两个城区试点", "扩到全市", "接入医保结算"],
  "args": { "title": "落地路线", "items": [
    { "title": "两城区试点" },
    { "title": "扩展到全市" },
    { "title": "接入医保结算" } ] },
  "sourceRefs": ["先在两个城区试点"]
}
```
