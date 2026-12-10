// 剪辑模式素材分析：底层测量（footage.py）→ 视觉模型逐秒描述 → 文本模型挖高光时刻 → 逐时刻定主体框。
import { join, resolve } from 'node:path'
import { existsSync } from 'node:fs'
import { ROOT, LIB, run, readJSON, writeJSON, ensureDir, log, round } from './util.mjs'
import { chatJSON, imagePart } from './llm.mjs'
import { tile } from './media.mjs'

const OCR = join(ROOT, '.cache', 'vw-ocr')
export function ocrBin() {
  if (!existsSync(OCR)) { ensureDir(join(ROOT, '.cache')); run('swiftc', ['-O', join(LIB, 'ocr.swift'), '-o', OCR]) }
  return OCR
}

const pool = async (items, n, fn) => { let k = 0; const out = []; await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (k < items.length) { const i = k++; out[i] = await fn(items[i], i) } })); return out }
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`

/** 逐秒画面描述：每 8 秒拼一张 4×2 图交给视觉模型。 */
async function describe(raw, dir) {
  const fdir = join(dir, 'footage', 'frames'); const sheets = ensureDir(join(dir, 'footage', 'sheets'))
  const secs = raw.times.map((t, i) => [t, raw.frames[i]]).filter(([t]) => Number.isInteger(t))
  const groups = []; for (let i = 0; i < secs.length; i += 8) groups.push(secs.slice(i, i + 8))
  const res = await pool(groups, 4, async (g, gi) => {
    const img = join(sheets, `d${String(gi).padStart(3, '0')}.jpg`)
    tile(g.map(([, f]) => join(fdir, f)), img, { cols: 4, cellW: 480, labels: g.map(([t]) => `${t}s`) })
    const prompt = `这是一段实拍视频按每秒抽取的 ${g.length} 帧（4 列，左上到右下，左上角标了秒数）。逐帧描述，只输出 JSON：
{"frames":[{"t":秒数,"desc":"画面里正在发生什么，≤24字，具体到动作和物体","subject":"画面主体，≤8字","shot":"wide|medium|close","interest":1到5}]}
interest 表示这一秒作为精彩片段的价值：有清楚的关键动作或反应为高，过渡、晃动、模糊、遮挡为低。画面底部的字幕和角落水印不要描述。`
    try { const j = await chatJSON('vision', [{ role: 'user', content: [{ type: 'text', text: prompt }, imagePart(img)] }], { temperature: 0.1, tag: 'footage-describe' }); return j.frames ?? [] } catch (e) { log(`描述第 ${gi} 组失败：${e.message}`); return [] }
  })
  return res.flat().filter((x) => typeof x?.t === 'number').sort((a, b) => a.t - b.t)
}

/** 高光时刻：文本模型综合逐秒描述与原话。 */
async function findMoments(raw, frames) {
  const lines = frames.map((f) => `${f.t}s [${f.shot},${f.interest}] ${f.desc}`).join('\n')
  const speech = raw.speech.map((s) => `${s.t0}-${s.t1}s 「${s.text}」`).join('\n')
  const prompt = `你是剪辑师，在为一段 ${round(raw.duration, 0)} 秒的实拍素材做场记。下面是逐秒画面描述（[景别,精彩度]）和原片里说的话（来自烧录字幕，时间是字幕出现区间）。
画面：\n${lines}\n\n原话：\n${speech}\n
找出 8 到 16 个值得剪进精彩集锦的“时刻”。每个时刻是一个可用片段，只输出 JSON：
{"summary":"素材整体讲了什么、干了什么，2 句","moments":[{"id":"英文小写下划线，如 door_opens","label":"≤10字中文","t":峰值秒,"in":入点秒,"out":出点秒,"what":"这段画面具体发生什么，≤30字","quote":"这段里的原话，没有则空串","kind":"action|reaction|reveal|context|result"}]}
要求：in ≤ t ≤ out；out-in 在 1.5 到 12 秒之间；峰值是动作最清楚的那一秒；入点出点避开晃动和遮挡；时刻之间不要重叠；按时间排序。只写素材里真的有的东西。`
  return chatJSON('text', [{ role: 'user', content: prompt }], { temperature: 0.2, tag: 'footage-moments' })
}

/** 主体框：每个时刻的峰值帧单独看一次。 */
async function boxes(moments, raw, dir) {
  const fdir = join(dir, 'footage', 'frames')
  await pool(moments, 4, async (m) => {
    const i = Math.min(raw.frames.length - 1, Math.round(m.t * raw.fps))
    const prompt = `这是视频中「${m.label}：${m.what}」这一刻的画面。给出最能代表这一刻的主体的框，只输出 JSON：{"box":[x,y,w,h],"label":"主体是什么，≤8字"}。box 为 0 到 1 的归一化坐标，x,y 为左上角；框要紧贴主体（如方向盘、车门、人脸、车身）。`
    try {
      const j = await chatJSON('vision', [{ role: 'user', content: [{ type: 'text', text: prompt }, imagePart(join(fdir, raw.frames[i]))] }], { temperature: 0.1, tag: 'footage-box' })
      let b = (j.box ?? []).map(Number)
      if (b.length === 4 && b.some((v) => v > 1.5)) b = b.map((v) => v / 1000)
      if (b.length === 4 && b.every((v) => v >= 0 && v <= 1) && b[2] > 0.02 && b[3] > 0.02) m.box = b.map((v) => round(v, 3)), m.boxLabel = j.label ?? ''
    } catch (e) { log(`主体框 ${m.id} 失败：${e.message}`) }
  })
}

/** 镜头表：按场景切换分段；每段的景别（讲者近景 / 舞台全景 / 大屏 / 观众）、人物框、画面里的文字。 */
export function shotList(raw, frames = []) {
  const D = raw.duration, cuts = [0, ...(raw.cuts ?? []), D]
  const sub = raw.subsBand ? raw.subsBand[1] - 0.01 : 1.01
  const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0 }
  const out = []
  for (let i = 0; i + 1 < cuts.length; i++) {
    const t0 = cuts[i], t1 = cuts[i + 1]
    if (t1 - t0 < 0.3) continue
    const idx = raw.times.map((t, k) => [t, k]).filter(([t]) => t >= t0 && t < t1).map(([, k]) => k)
    const ps = idx.map((k) => raw.person?.[k]).filter(Boolean)
    const ph = ps.length >= idx.length * 0.5 ? med(ps.map((b) => b[3])) : 0
    const box = ps.length ? [0, 1, 2, 3].map((j) => round(med(ps.map((b) => b[j])), 3)) : null
    const seen = new Map()
    for (const k of idx) for (const it of raw.texts?.[k] ?? []) if (it.box[1] < sub && !seen.has(it.text)) seen.set(it.text, it.box)
    const texts = [...seen.entries()].map(([text, b]) => ({ text, box: b }))
    const desc = frames.filter((f) => f.t >= t0 && f.t < t1)
    const aud = desc.filter((f) => /观众|台下|听众/.test(f.desc)).length > desc.length / 2
    const kind = aud ? 'audience' : ph >= 0.45 ? 'speaker' : texts.length >= 2 || desc.some((f) => /屏|大屏|PPT|看板|字样|文字/.test(f.desc)) ? 'screen' : 'stage'
    out.push({ id: `s${String(out.length + 1).padStart(3, '0')}`, t0: round(t0, 2), t1: round(t1, 2), kind, person: ph ? box : null,
      lum: round(med(idx.map((k) => raw.lum?.[k] ?? 0)), 3), texts: texts.slice(0, 12), desc: desc[Math.floor(desc.length / 2)]?.desc ?? '' })
  }
  return out
}

/**
 * 素材分析。llm=false 时只做本地测量（抽帧、OCR、镜头表），不把任何画面或字幕发给模型：
 * moments 为空，cut.json / talk.json 里的片段改用 src:[a,b] 手动给区间。
 */
export async function analyzeFootage(video, dir, { llm = true } = {}) {
  ensureDir(join(dir, 'footage'))
  const summary = JSON.parse(run('python3', [join(LIB, 'footage.py'), resolve(video), join(dir, 'footage'), ocrBin()]))
  log(`底层分析：${JSON.stringify(summary)}`)
  const raw = readJSON(join(dir, 'footage', 'raw.json'))
  const frames = llm ? await describe(raw, dir) : []
  if (llm) log(`逐秒描述 ${frames.length} 条`)
  const mj = llm ? await findMoments(raw, frames) : { summary: '', moments: [] }
  const D = raw.duration
  const moments = (mj.moments ?? []).map((m) => ({ ...m, in: round(Math.max(0, +m.in), 2), out: round(Math.min(D - 0.1, +m.out), 2), t: round(+m.t, 2) }))
    .filter((m) => m.id && m.out - m.in >= 1 && m.t >= m.in - 0.01 && m.t <= m.out + 0.01)
  const seen = new Set(); for (const m of moments) { let id = String(m.id).replace(/[^a-z0-9_]/gi, '_').toLowerCase(), k = 2; while (seen.has(id)) id = `${m.id}_${k++}`; m.id = id; seen.add(id) }
  if (llm) await boxes(moments, raw, dir)
  // 时刻总览：每个时刻 入点/峰值/出点 三帧
  const fdir = join(dir, 'footage', 'frames'); const fr = (t) => join(fdir, raw.frames[Math.min(raw.frames.length - 1, Math.max(0, Math.round(t * raw.fps)))])
  const imgs = [], labels = []
  for (const m of moments) for (const [k, t] of [['in', m.in], ['t', m.t], ['out', m.out]]) { imgs.push(fr(t)); labels.push(`${m.id} ${k} ${fmt(t)}`) }
  if (imgs.length) tile(imgs, join(dir, 'footage', 'moments.jpg'), { cols: 6, cellW: 320, labels })
  const fj = { src: raw.src, duration: D, size: raw.size, crop: raw.crop, subsBand: raw.subsBand, overlays: raw.overlays, uiFrames: raw.uiFrames,
    summary: mj.summary ?? '', speech: raw.speech, frames, moments, shots: shotList(raw, frames),
    fps: raw.fps, person: raw.person, texts: raw.texts, lum: raw.lum, cuts: raw.cuts }
  writeJSON(join(dir, 'footage.json'), fj)
  return fj
}
