// 台本校验：镜头参数类型、素材引用、锚点、出处、节奏与重复约束。
// 参数类型写在 lib/shots.json：
//   text:N          字符串，≤N 字           num:N   含数字的字符串，≤N 字      pct  0-100 的百分数
//   image           assets.json 中的图片 id  region:K  K 参数所指图片的区域 id
//   sub:K           K 参数文字的子串         idx:K   K 列表的下标
//   pair            {label, value?, note?}   list:T:..:a-b  长度 a..b 的列表，T 为 text:N / image / item / node / point
//   末尾 ! 表示必填
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { LIB, norm, pageMark, canvasOf } from './util.mjs'

export const SHOTS = JSON.parse(readFileSync(join(LIB, 'shots.json'), 'utf8'))
export const RELATIONS = ['continue', 'detail', 'turn', 'chapter', 'contrast', 'zoom-out']
export const TRANSITIONS = ['auto', 'cut', 'fade', 'push', 'rise', 'zoom', 'iris', 'wipe', 'whip', 'flash']
export const CAMERAS = ['auto', 'none', 'push', 'pull', 'drift', 'rise']
const STRONG = new Set(['whip', 'flash'])
const len = (s) => Array.from(String(s ?? '')).length
/** 视觉字宽：汉字/全角 1，拉丁字母数字 0.55，空格 0.3。字数上限按它计。 */
const vlen = (s) => Math.ceil(Array.from(String(s ?? '')).reduce((a, ch) => a + (/[\u2E80-\uFFFF]/.test(ch) ? 1 : ch === ' ' ? 0.3 : 0.55), 0))

/** 校验单个参数值，errs 收集错误。返回解析后的值（图片 id 解析为图片对象）。 */
function checkArg(type, v, ctx, path, errs) {
  const req = type.endsWith('!')
  const t = req ? type.slice(0, -1) : type
  if (v === undefined || v === null || v === '') { if (req) errs.push(`${path} 必填`); return v }
  const [kind, ...rest] = t.split(':')
  const textOk = (s, n, p) => {
    if (typeof s !== 'string') { errs.push(`${p} 应为字符串`); return }
    if (vlen(s) > n) errs.push(`${p}「${s}」约 ${vlen(s)} 字宽，超过 ${n}`)
    const pm = pageMark(s); if (pm) errs.push(`${p}「${s}」里有页码/编号「${pm}」。视频不显示页码、章节序号或 01/02 这类编号`)
  }
  switch (kind) {
    case 'text': textOk(v, Number(rest[0]), path); return v
    case 'num': textOk(v, Number(rest[0]), path); if (!/\d/.test(String(v))) errs.push(`${path} 需要含数字`); return v
    case 'pct': { const n = Number(String(v).replace(/[^\d.]/g, '')); if (!(n >= 0 && n <= 100)) errs.push(`${path} 应为 0-100 的百分数`); return v }
    case 'image': {
      const img = ctx.assets[v]
      if (!img) { errs.push(`${path} 图片「${v}」不在 assets.json`); return v }
      return img
    }
    case 'region': {
      const img = ctx.assets[ctx.args[rest[0]]]
      const r = img?.regions?.find((x) => x.id === v)
      if (!r) { errs.push(`${path} 区域「${v}」不在图片 ${ctx.args[rest[0]]} 的标注里（可选：${(img?.regions ?? []).map((x) => x.id).join('、') || '无'}）`); return v }
      return r.box
    }
    case 'sub': {
      const host = ctx.args[rest[0]]
      if (typeof host === 'string' && !host.includes(v)) errs.push(`${path}「${v}」不是 ${rest[0]} 的子串`)
      return v
    }
    case 'idx': {
      const host = ctx.args[rest[0]]
      if (!Number.isInteger(v) || !Array.isArray(host) || v < 0 || v >= host.length) errs.push(`${path} 应为 ${rest[0]} 的下标`)
      return v
    }
    case 'pair': {
      if (typeof v !== 'object') { errs.push(`${path} 应为 {label,value?,note?}`); return v }
      textOk(v.label, 10, `${path}.label`); if (v.value) textOk(v.value, 8, `${path}.value`); if (v.note) textOk(v.note, 24, `${path}.note`)
      return v
    }
    case 'list': {
      const [a, b] = rest[rest.length - 1].split('-').map(Number)
      const inner = rest.slice(0, -1).join(':')
      if (!Array.isArray(v)) { errs.push(`${path} 应为数组`); return v }
      if (v.length < a || v.length > b) errs.push(`${path} 应有 ${a}-${b} 项，现为 ${v.length}`)
      return v.map((x, i) => {
        const p = `${path}[${i}]`
        if (inner === 'item' || inner === 'point') {
          if (typeof x !== 'object') { errs.push(`${p} 应为对象`); return x }
          const o = { ...x }
          if (inner === 'point') textOk(x.label, 8, `${p}.label`)
          textOk(x.title, 12, `${p}.title`)
          if (x.desc) textOk(x.desc, 20, `${p}.desc`)
          if (x.image) o.image = checkArg('image', x.image, ctx, `${p}.image`, errs)
          return o
        }
        if (inner === 'node') {
          if (typeof x !== 'object') { errs.push(`${p} 应为 {label,kind}`); return x }
          textOk(x.label, 6, `${p}.label`)
          return x
        }
        return checkArg(inner + '!', x, ctx, p, errs)
      })
    }
    default: errs.push(`${path} 未知类型 ${t}`); return v
  }
}

/** 画面文字（用于抄字幕检查）。 */
function screenTexts(args) {
  const out = []
  const walk = (v) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => k !== 'image' && walk(x)) }
  walk(args)
  return out
}

/**
 * 校验 script，返回 {errors, warnings, beats}。beats[i].resolved 是解析后的参数（图片已展开）。
 * assets: {id: {src,width,height,kind,regions}}，source: 原文
 */
export function checkScript(script, assets, source) {
  const errors = [], warnings = []
  const E = (m) => errors.push(m), Wn = (m) => warnings.push(m)
  const beats = script.beats ?? []
  if (!Array.isArray(beats) || beats.length < 3) E('beats 至少 3 拍')
  if (script.aspect) { try { canvasOf(script.aspect) } catch (e) { E(e.message) } }
  const src = norm(source)
  const counts = {}
  let chars = 0, strong = 0, statement = 0
  const ids = new Set()
  beats.forEach((b, i) => {
    const at = `beats[${i}](${b.id ?? '?'})`
    if (!b.id || ids.has(b.id)) E(`${at} id 缺失或重复`); ids.add(b.id)
    const spec = SHOTS[b.shot]
    if (!spec) { E(`${at} 未知镜头「${b.shot}」，用 catalog 查看可选镜头`); return }
    const say = String(b.say ?? '')
    chars += len(say.replace(/[\s，。！？、；：“”‘’（）《》,.!?;:"'()]/g, ''))
    if (len(say) < 8 || len(say) > 90) E(`${at} 口播 ${len(say)} 字，应在 8-90`)
    if (!b.intent) Wn(`${at} 缺 intent`)
    if (b.anchor && !say.includes(b.anchor)) E(`${at} anchor「${b.anchor}」不在口播里`)
    if (spec.marks) {
      const list = b.args?.[spec.marks] ?? []
      const marks = b.marks ?? []
      if (marks.length !== list.length) E(`${at} ${b.shot} 需要 marks 与 args.${spec.marks} 等长（每项一个口播触发词），现为 ${marks.length}/${list.length}`)
      let pos = -1
      for (const m of marks) {
        const k = say.indexOf(m, pos + 1)
        if (k < 0) E(`${at} mark「${m}」不在口播里，或顺序不对`)
        else pos = k
      }
    }
    if (b.transition && !TRANSITIONS.includes(b.transition)) E(`${at} transition 只能是 ${TRANSITIONS.join('/')}`)
    if (b.camera && !CAMERAS.includes(b.camera)) E(`${at} camera 只能是 ${CAMERAS.join('/')}`)
    if (b.relation && !RELATIONS.includes(b.relation)) E(`${at} relation 只能是 ${RELATIONS.join('/')}`)
    if (STRONG.has(b.transition)) strong++
    if (b.shot === 'statement') statement++
    const errs = []
    const resolved = {}
    const ctx = { assets, args: b.args ?? {} }
    for (const [k, t] of Object.entries(spec.args)) resolved[k] = checkArg(t, b.args?.[k], ctx, `${at}.args.${k}`, errs)
    for (const k of Object.keys(b.args ?? {})) if (!(k in spec.args)) errs.push(`${at}.args.${k} 不是 ${b.shot} 的参数（可用：${Object.keys(spec.args).join('、')}）`)
    errors.push(...errs)
    b.resolved = resolved
    // 画面文字不能整句抄口播
    const ns = norm(say)
    for (const s of b.shot === 'quote-pull' ? [] : screenTexts(b.args ?? {})) {
      const n = norm(s)
      if (n.length >= 10 && ns.includes(n) && n.length / Math.max(1, ns.length) > 0.6) Wn(`${at} 画面文字「${s}」几乎是口播原句，提炼成短语`)
    }
    // 出处
    const refs = b.sourceRefs ?? []
    if (!refs.length && !['hook', 'outro', 'chapter'].includes(b.intent)) Wn(`${at} 缺 sourceRefs`)
    for (const r of refs) { const n = norm(r); if (n.length >= 4 && !src.includes(n)) E(`${at} sourceRef「${r}」在原文中找不到（逐字摘抄原文片段）`) }
    // 口播里的数字须出自原文
    for (const m of say.match(/\d+(\.\d+)?/g) ?? []) if (!src.includes(m)) Wn(`${at} 数字 ${m} 未在原文出现`)
    counts[b.shot] = (counts[b.shot] ?? 0) + 1
    if (i >= 2 && beats[i - 1].shot === b.shot && beats[i - 2].shot === b.shot) E(`${at} ${b.shot} 连续使用 3 次`)
  })
  const n = beats.length
  for (const [k, c] of Object.entries(counts)) if (c > Math.max(2, Math.ceil(n / 3))) E(`镜头 ${k} 用了 ${c} 次，上限 ${Math.max(2, Math.ceil(n / 3))}`)
  if (strong > 2) E(`whip/flash 强转场 ${strong} 次，上限 2`)
  if (statement > 2) E(`statement 用了 ${statement} 次，上限 2`)
  if (Object.keys(counts).length < Math.min(6, n - 1)) Wn(`只用了 ${Object.keys(counts).length} 种镜头，画面容易单调`)
  if (beats[0] && beats[0].intent !== 'hook') Wn('首拍 intent 建议为 hook')
  if (beats[n - 1] && beats[n - 1].shot !== 'outro-reprise') Wn('末拍建议用 outro-reprise')
  const est = chars / 4.4 + n * 0.75
  const target = Number(script.durationTarget ?? 0)
  if (target && Math.abs(est - target) / target > 0.15) Wn(`按字数估算约 ${est.toFixed(0)} 秒，目标 ${target} 秒`)
  return { errors, warnings, beats, estSeconds: est }
}
