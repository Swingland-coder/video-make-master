// 配音时钟编译器：逐拍 TTS 真实时长 → 帧级时间线（锚点、marks、字幕、转场重叠）。模型不写任何时间。
import { join } from 'node:path'
import { config, round, canvasOf } from './util.mjs'
import { SHOTS } from './schema.mjs'
import { tts, mixVoice } from './media.mjs'

// 转场帧数与按相邻关系的默认选择（序列重叠 12-16f，不用裸切；强转场限量）
export const TRANS_FRAMES = { cut: 0, fade: 12, push: 14, rise: 14, zoom: 14, iris: 18, wipe: 16, whip: 10, flash: 8 }
const BY_RELATION = { continue: 'fade', detail: 'zoom', turn: 'push', chapter: 'iris', contrast: 'wipe', 'zoom-out': 'zoom' }

/** 发音权重：汉字 1，拉丁字母/数字约 0.45，标点按停顿折算。用于估计字符位置对应的时刻。 */
const weight = (ch) => /[\u4e00-\u9fff]/.test(ch) ? 1 : /[，、；：]/.test(ch) ? 0.9 : /[。！？.!?]/.test(ch) ? 1.3 : /[a-zA-Z0-9]/.test(ch) ? 0.45 : /\s/.test(ch) ? 0.2 : 0.3
export function charClock(text) {
  const chs = Array.from(text)
  const cum = [0]
  for (const c of chs) cum.push(cum[cum.length - 1] + weight(c))
  const total = cum[cum.length - 1] || 1
  return { chs, at: (i) => cum[Math.max(0, Math.min(chs.length, i))] / total }
}
/** 子串在文本中的起点（按 Array.from 字符计），找不到返回 -1。 */
const indexOfChars = (text, sub, from = 0) => {
  const k = text.indexOf(sub, from)
  return k < 0 ? -1 : Array.from(text.slice(0, k)).length
}

/** 口播切字幕块：在标点处断开，每块 ≤ maxChars。返回 [{text, a, b}]（a,b 为字符下标）。 */
export function splitSubs(text, maxChars) {
  const chs = Array.from(text)
  const out = []
  let s = 0
  while (s < chs.length) {
    let e = Math.min(chs.length, s + maxChars)
    if (e < chs.length) {
      // 在 [35%, max+3] 内找最后一个标点；找不到就硬切，且避免留下 ≤3 字的尾巴
      let best = -1
      const hi = Math.min(chs.length, s + maxChars + 3), lo = s + Math.floor(maxChars * 0.35)
      for (let k = hi; k > lo; k--) if (/[，。！？、；：,.!?]/.test(chs[k - 1])) { best = k; break }
      if (best > 0) e = best
      else if (chs.length - e < 6) e = chs.length
    }
    const raw = chs.slice(s, e).join('')
    const t = raw.replace(/[，。、；：,.;:]+$/, '').replace(/^[，。、；：]+/, '')
    if (t.trim()) out.push({ text: t, a: s, b: e })
    s = e
  }
  return out
}

/** 编译。script 已经过 checkScript（beats[i].resolved 存在）。返回 timeline 与 voice 计划。 */
export function compile(script, projectDir, { voice = true } = {}) {
  const cfg = config(); const T = cfg.timing; const fps = cfg.render.fps
  const S = (sec) => Math.round(sec * fps)
  const beats = script.beats
  const out = []; const subs = []; const voiceItems = []
  let from = 0
  beats.forEach((b, i) => {
    const spec = SHOTS[b.shot]
    const rel = b.relation ?? (i === 0 ? 'chapter' : 'continue')
    let tin = b.transition && b.transition !== 'auto' ? b.transition : i === 0 ? 'fade' : BY_RELATION[rel] ?? 'fade'
    const tinF = i === 0 ? S(0.5) : TRANS_FRAMES[tin]
    const v = voice ? tts(b.say, join(projectDir, 'voice')) : { path: null, duration: Array.from(b.say).length / 4.4 }
    // 语音在入场转场过半后开始
    const speechAt = Math.max(S(T.lead), Math.round(tinF * 0.6)) + (i === 0 ? S(0.35) : 0)
    const speechF = Math.round(v.duration * fps)
    const clock = charClock(b.say)
    const tAt = (charIdx) => speechAt + Math.round(clock.at(charIdx) * speechF) - S(T.anchorAdvance)
    const anchorIdx = b.anchor ? indexOfChars(b.say, b.anchor) : -1
    const anchor = anchorIdx >= 0 ? Math.max(0, tAt(anchorIdx)) : Math.max(6, speechAt)
    const marks = []
    let pos = 0
    for (const m of b.marks ?? []) {
      const k = b.say.indexOf(m, pos)
      if (k >= 0) { marks.push(Math.max(0, tAt(Array.from(b.say.slice(0, k)).length))); pos = k + m.length }
    }
    const last = Math.max(anchor, ...marks, 0)
    // 下一拍的入场转场与本拍尾部重叠
    const nxt = beats[i + 1]
    const nrel = nxt?.relation ?? 'continue'
    const ntin = nxt ? (nxt.transition && nxt.transition !== 'auto' ? nxt.transition : BY_RELATION[nrel] ?? 'fade') : 'fade'
    const toutF = nxt ? TRANS_FRAMES[ntin] : S(0.9)
    const extraHold = spec.marks || spec.camera === 'own' ? 0.6 : 0
    const end = Math.max(
      speechAt + speechF + S(T.gap) + (b.pause ? S(b.pause) : 0),
      last + S(T.hold + extraHold + T.settle),
    ) + (nxt ? Math.round(toutF * 0.5) : S(T.tail))
    const dur = Math.max(S(2.2), end)
    const camera = b.camera && b.camera !== 'auto' ? b.camera : spec.camera === 'own' || spec.camera === 'static' ? 'none' : spec.camera
    out.push({ id: b.id, shot: b.shot, args: b.resolved, from, dur, anchor, marks, speechEnd: speechAt + speechF, camera,
      tin: { type: i === 0 ? 'fade' : tin, frames: tinF }, tout: { type: nxt ? ntin : 'fade', frames: toutF } })
    if (v.path) voiceItems.push({ path: v.path, at: (from + speechAt) / fps })
    for (const c of splitSubs(b.say, T.subtitleMaxChars)) {
      subs.push({ from: from + speechAt + Math.round(clock.at(c.a) * speechF), to: from + speechAt + Math.round(clock.at(c.b) * speechF) + 3, text: c.text })
    }
    from += dur - (nxt ? toutF : 0)
  })
  const frames = from
  // 字幕不重叠
  for (let k = 0; k + 1 < subs.length; k++) subs[k].to = Math.min(subs[k].to, subs[k + 1].from)
  const [cw, ch] = script.aspect ? canvasOf(script.aspect) : [cfg.render.width, cfg.render.height]
  const timeline = { fps, width: cw, height: ch, frames, skin: script.skin ?? 'night', beats: out, subtitles: subs }
  return { timeline, voiceItems, seconds: round(frames / fps, 2) }
}

export function buildAudio(voiceItems, timeline, projectDir) {
  if (!voiceItems.length) return null
  mixVoice(voiceItems, timeline.frames / timeline.fps, join(projectDir, 'voice', 'mix.wav'))
  return 'voice/mix.wav'
}
