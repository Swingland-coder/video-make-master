// 剪辑模式：校验剪辑台本 cut.json → 编译时间线（片段、变速、定格、卡点、字幕、闪避）。
import { join } from 'node:path'
import { readJSON, ROOT, round, clamp, log, pageMark, canvasOf } from './util.mjs'
import { chatJSON, imagePart } from './llm.mjs'
import { musicCredit } from './media.mjs'
import { clipFile, stillFile, mixCut } from './cutmedia.mjs'

const FPS = 30
const LIMIT = { title: 12, tag: 6, label: 12, hero: 8, sub: 22 }
const len = (s) => Array.from(String(s ?? '')).length
const STYLES = { launch: { accent: '#3BE0A8', opener: 1.5 } }

/** 片段来源区间：moment 或 src:[a,b]。 */
function srcRange(c, fj) {
  if (Array.isArray(c.src)) return [+c.src[0], +c.src[1]]
  const m = fj.moments.find((x) => x.id === c.moment)
  return m ? [m.in, m.out] : null
}

/** 原声片段的入出点：落在一句话中间时，0.8 秒内就挪到句子边界。 */
function snapToSpeech(a, b, speech) {
  const notes = []
  for (const s of speech) {
    if (s.t0 < a && s.t1 > a + 0.25) { if (a - s.t0 <= 0.8) a = s.t0; else notes.push(`入点 ${a}s 切在「${s.text}」中间`) }
    if (s.t0 < b - 0.25 && s.t1 > b) { if (s.t1 - b <= 0.8) b = s.t1; else notes.push(`出点 ${b}s 切在「${s.text}」中间`) }
  }
  return { a: round(a, 2), b: round(b, 2), notes }
}

export function checkCut(cut, fj) {
  const errors = [], warnings = []
  const groups = [...(cut.intro ? [{ ...cut.intro, id: 'intro' }] : []), ...(cut.points ?? []), ...(cut.outro ? [{ ...cut.outro, id: 'outro' }] : [])]
  if (!(cut.points ?? []).length) errors.push('points 为空')
  try { canvasOf(cut.aspect) } catch (e) { errors.push(e.message) }
  // 竖屏素材（手机录屏、竖拍）不能裁成横条塞进 16:9：改用场景演示模式（vw screens / vw demo），按原画幅出片
  if (fj.size && fj.size[1] > fj.size[0] * 1.05) errors.push(`素材是竖屏（${fj.size.join('×')}），剪辑模式会把它裁成横条。竖屏录屏/竖拍改用场景演示模式（vw screens + vw demo，aspect 可选 9:16 等）`)
  const used = []
  for (const p of groups) {
    const where = p.id ?? '?'
    for (const s of [p.title, p.tag, p.sub]) { const pm = pageMark(s); if (pm) errors.push(`${where}: 「${s}」里有页码/编号「${pm}」。视频不显示要点序号或页码`) }
    if (p.title && len(p.title) > LIMIT.title) errors.push(`${where}: title「${p.title}」超过 ${LIMIT.title} 字`)
    if (p.tag && len(p.tag) > LIMIT.tag) errors.push(`${where}: tag 超过 ${LIMIT.tag} 字`)
    if (p.sub && len(p.sub) > LIMIT.sub) errors.push(`${where}: sub 超过 ${LIMIT.sub} 字`)
    if (p.id !== 'intro' && p.id !== 'outro' && !p.why) warnings.push(`${where}: 缺少 why（为什么这个要点值这么长）`)
    if (!(p.clips ?? []).length) errors.push(`${where}: 没有片段`)
    for (const [i, c] of (p.clips ?? []).entries()) {
      const r = srcRange(c, fj)
      if (!r) { errors.push(`${where}.clips[${i}]: 找不到时刻 ${c.moment}`); continue }
      const [a, b] = r, sp = c.speed ?? 1
      if (!(a >= 0 && b <= fj.duration + 0.01 && b > a)) errors.push(`${where}.clips[${i}]: 区间 ${a}–${b} 越界`)
      // speed 不校验会让 (b-a)/sp 变成 Infinity/NaN，时间线整条坏掉
      if (!Number.isFinite(sp) || sp < 0.25 || sp > 8) errors.push(`${where}.clips[${i}]: speed ${sp} 不在 0.25–8 之间（常用 0.5–4）`)
      else if (sp < 0.5 || sp > 4) warnings.push(`${where}.clips[${i}]: speed ${sp} 超出常用范围 0.5–4，画面会明显变速`)
      if (c.fx?.freeze && !(Number.isFinite(c.fx.freeze.len) && c.fx.freeze.len > 0 && c.fx.freeze.len <= 5)) errors.push(`${where}.clips[${i}]: freeze.len 应为 0–5 秒（常用 0.6–1.2）`)
      const out = (b - a) / sp
      if (out < 0.9) errors.push(`${where}.clips[${i}]: 成片时长 ${out.toFixed(1)}s 太短（≥1s）`)
      if (out > 6.5 && sp === 1 && !c.fx?.freeze) warnings.push(`${where}.clips[${i}]: 单镜 ${out.toFixed(1)}s，超过 6s 考虑变速或拆开`)
      for (const u of used) if (Math.min(b, u.b) - Math.max(a, u.a) > 0.3) errors.push(`${where}.clips[${i}]: 与 ${u.where} 复用了同一段原片`)
      used.push({ a, b, where: `${where}.clips[${i}]` })
      if (c.label && len(c.label.text) > LIMIT.label) errors.push(`${where}.clips[${i}]: label 超过 ${LIMIT.label} 字`)
      if (c.fx?.freeze?.text && len(c.fx.freeze.text) > LIMIT.hero) errors.push(`${where}.clips[${i}]: 定格大字超过 ${LIMIT.hero} 字`)
      if (c.fx?.freeze && !(c.fx.freeze.at >= a && c.fx.freeze.at <= b)) errors.push(`${where}.clips[${i}]: freeze.at 不在片段内`)
      if (c.fx?.spot && !(c.fx.spot.at >= a && c.fx.spot.at <= b)) errors.push(`${where}.clips[${i}]: spot.at 不在片段内`)
      if (sp !== 1 && (c.audio ?? 'orig') === 'orig') warnings.push(`${where}.clips[${i}]: 变速片段不放原声，已改为 mute`)
    }
    const pd = (p.clips ?? []).reduce((s, c) => { const r = srcRange(c, fj); return s + (r ? (r[1] - r[0]) / (c.speed ?? 1) + (c.fx?.freeze?.len ?? 0) : 0) }, 0)
    if (p.id !== 'intro' && p.id !== 'outro' && pd > 18) warnings.push(`${where}: 要点总长 ${pd.toFixed(1)}s，超过 15s 需要有新信息支撑`)
  }
  return { errors, warnings }
}

/** 遮幅：2.39:1 黑边，并把画面下移，让原片烧录字幕落进下边黑边。 */
export function framing(fj) {
  const B = Math.round((1080 - 1920 / 2.39) / 2)
  if (!fj.subsBand) return { bar: B, dy: 0, scale: 1 }
  const top = fj.subsBand[1] * 1080
  let dy = Math.ceil(1080 - B - top + 6), scale = 1
  if (dy > B) { scale = (1080 - 2 * B) / (top - 6); dy = B }
  return { bar: B, dy, scale: round(scale, 4) }
}

const near = (list, x) => list.reduce((best, d) => (Math.abs(d - x) < Math.abs(best - x) ? d : best), Infinity)

export function compileCut(cut, fj, dir) {
  const lib = readJSON(join(ROOT, 'assets', 'music', 'library.json'))
  const music = cut.music ? lib.tracks.find((t) => t.id === (cut.music.track ?? cut.music)) : null
  if (cut.music && !music) throw new Error(`没有这首音乐：${cut.music.track ?? cut.music}`)
  const mStart = music ? (cut.music.start ?? music.downbeats.find((d, i) => (music.energy[Math.floor(d)] ?? 0) > 0.3) ?? 0) : 0
  const downs = music && music.downbeats.length > 4 && music.tempo ? music.downbeats.map((d) => d - mStart).filter((d) => d > 0) : []
  const fix = (s) => Object.entries(cut.captionFix ?? {}).reduce((x, [a, b]) => x.split(a).join(b), s)
  const groups = [...(cut.intro ? [{ ...cut.intro, id: 'intro', kind: 'intro' }] : []), ...cut.points.map((p, i) => ({ ...p, kind: 'point', index: i + 1 })), ...(cut.outro ? [{ ...cut.outro, id: 'outro', kind: 'outro' }] : [])]
  const segs = [], audio = [], caps = [], marks = [], notes = []
  let t = 0
  for (const [gi, g] of groups.entries()) {
    const start = t
    for (const [ci, c] of g.clips.entries()) {
      let [a, b] = srcRange(c, fj); const sp = c.speed ?? 1
      const aud = sp !== 1 ? 'mute' : (c.audio ?? 'orig')
      if (aud === 'orig') { const r = snapToSpeech(a, b, fj.speech); a = r.a; b = r.b; notes.push(...r.notes.map((n) => `${g.id}.clips[${ci}]: ${n}`)) }
      const fz = c.fx?.freeze
      // 要点之间的切点卡到强拍：只动这一组最后一个片段的出点
      const last = ci === g.clips.length - 1 && gi < groups.length - 1
      if (last && downs.length) {
        const end = t + (b - a) / sp + (fz ? fz.len ?? 0.9 : 0)
        // 候选：前 0.7 秒到后 1.4 秒内的强拍；放原声时不能把一句话切断
        const ok = downs.filter((d) => d >= end - 0.7 && d <= end + 1.4).map((d) => ({ d, nb: round(b + (d - end) * sp, 3) }))
          .filter(({ nb }) => nb <= fj.duration - 0.05 && (nb - a) / sp >= 1 && !(aud === 'orig' && fj.speech.some((s) => s.t0 < nb - 0.1 && s.t1 > nb + 0.1)))
          .sort((x, y) => Math.abs(x.d - end) - Math.abs(y.d - end))
        if (ok.length) b = ok[0].nb
        else notes.push(`${g.id}: 切点 ${end.toFixed(2)}s 附近没有可用强拍，未卡上`)
      }
      const file = clipFile(fj, dir, a, b)
      const pieces = fz ? [[a, clamp(fz.at, a, b)], [clamp(fz.at, a, b), b]] : [[a, b]]
      for (const [pi, [x, y]] of pieces.entries()) {
        const dur = (y - x) / sp
        if (dur > 0.02) {
          segs.push({ kind: 'video', from: t, dur, src: file, offset: x - a, rate: sp, srcIn: x, fx: { push: c.fx?.push ?? 0, spot: c.fx?.spot ? { box: c.fx.spot.box ?? fj.moments.find((m) => m.id === c.moment)?.box, at: Math.max(t + (c.fx.spot.at - x) / sp, g.kind === 'point' ? start + 2.1 : 0), label: c.fx.spot.label } : null }, group: gi })
          if (aud === 'orig') audio.push({ s0: x, s1: y, at: t, vol: 1 })
          if (aud === 'orig') for (const s of fj.speech) {
            const p = Math.max(s.t0, x), q = Math.min(s.t1, y)
            if (q - p > 0.3) caps.push({ from: t + p - x, to: t + q - x, text: fix(s.text).replace(/^[，,]/, '') })
          }
          t += dur
        }
        if (fz && pi === 0) {
          const L = fz.len ?? 0.9
          segs.push({ kind: 'still', from: t, dur: L, src: stillFile(fj, dir, x === y ? x : y), text: fz.text ?? '', box: fz.box ?? null, group: gi })
          t += L
        }
      }
      if (c.label) marks.push({ from: t - (b - a) / sp - (fz ? fz.len ?? 0.9 : 0), to: t, text: c.label.text })
    }
    g.from = start; g.to = t
  }
  const style = STYLES[cut.style] ?? STYLES.launch
  // 用了 CC BY 音乐就必须有署名：没写 end 也补一个只带署名的片尾
  const hasEnd = Boolean(cut.end) || Boolean(music)
  const endLen = hasEnd ? 3.2 : 0
  const total = t + endLen
  const F = (s) => Math.round(s * FPS)
  const tl = {
    comp: 'cut', fps: FPS, width: canvasOf(cut.aspect)[0], height: canvasOf(cut.aspect)[1], frames: F(total), style: cut.style ?? 'launch', accent: cut.accent ?? style.accent, chrome: cut.chrome ?? undefined,
    frame: framing(fj), title: cut.title ?? '', count: cut.points.length,
    segs: segs.map((s) => ({ ...s, from: F(s.from), dur: Math.max(1, F(s.from + s.dur) - F(s.from)), fx: s.fx ? { ...s.fx, spot: s.fx.spot ? { ...s.fx.spot, at: F(s.fx.spot.at) - F(s.from) } : null } : undefined })),
    groups: groups.map((g) => ({ id: g.id, kind: g.kind, index: g.index ?? 0, title: g.title ?? '', tag: g.tag ?? '', sub: g.sub ?? '', from: F(g.from), to: F(g.to),
      // 主体在哪半边：文字放另一半，避免压住人脸/主体
      subjectX: (() => { const c = g.clips[0]; const m = fj.moments.find((x) => x.id === c.moment) ?? fj.moments.find((x) => x.box && x.t >= srcRange(c, fj)[0] && x.t <= srcRange(c, fj)[1]); return m?.box ? round(m.box[0] + m.box[2] / 2, 3) : 0.5 })() })),
    captions: caps.map((c) => ({ ...c, from: F(c.from), to: F(c.to) })),
    labels: marks.map((m) => ({ ...m, from: F(m.from), to: F(m.to) })),
    end: hasEnd ? { from: F(t), dur: F(endLen), title: cut.end?.title ?? cut.title ?? '', sub: cut.end?.sub ?? '', credit: [cut.end?.credit, musicCredit(music)].filter(Boolean).join('\n') } : null,
  }
  const ducks = audio.map((it) => [it.at, it.at + it.s1 - it.s0])
  tl.audio = mixCut(fj, dir, { items: audio, music, musicStart: mStart, ducks, total })
  return { timeline: tl, seconds: round(total, 1), notes, groups }
}
