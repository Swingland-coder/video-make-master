// 评述剪辑：演讲/发布会原片 → 台本 talk.json（章节 → 拍：旁白 + 引用原话 + 原片镜头 + 图形）→ 时间线。
// 时钟是旁白配音；画面从镜头表里截取；数字、引语都必须能在原话或画面文字里找到。
import { join } from 'node:path'
import { readJSON, ROOT, round, clamp, norm, pageMark, canvasOf } from './util.mjs'
import { tts, musicCredit } from './media.mjs'
import { clipFile, stillFile, mixTalk } from './cutmedia.mjs'
import { charClock, splitSubs } from './compile.mjs'
import { framing } from './cut.mjs'

const FPS = 30
const LIMIT = { title: 14, claim: 18, item: 10, label: 12, quote: 36, side: 8, say: 70 }
const GRAPHICS = ['number', 'stack', 'chain', 'compare', 'list', 'quote']
const len = (s) => Array.from(String(s ?? '')).length

// ---------- 数字出处 ----------
const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 }
function cnNum(s) {
  let sec = 0, num = 0
  for (const ch of s) {
    if (ch in CN) num = CN[ch]
    else if (ch === '十') { sec += (num || 1) * 10; num = 0 }
    else if (ch === '百') { sec += num * 100; num = 0 }
    else if (ch === '千') { sec += num * 1000; num = 0 }
  }
  return sec + num
}
/** 文本里的数字（阿拉伯数字全部算；汉字数字只算带量词的、且 ≥3；序数“第N”不算）。 */
export function numbersIn(text) {
  // 千分位逗号；字幕断行把“8点4万”拆成“8点。”+“4万”时接回去；“8点4万”读作 8.4 万
  const s = String(text ?? '').replace(/(\d),(?=\d{3})/g, '$1').replace(/(\d)\s*点[。，、\s]*(\d)/g, '$1.$2')
  const out = []
  for (const m of s.matchAll(/(第)?(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千]+)\s*(万|亿)?/g)) {
    if (m[1]) continue
    const arabic = /\d/.test(m[2])
    let v = arabic ? parseFloat(m[2]) : cnNum(m[2])
    if (!arabic) {
      const next = s[m.index + m[0].length] ?? ''
      if (v < 3 || !/[年层倍个条类项种次大万亿位%成]/.test(m[3] ?? next)) continue
    }
    if (m[3] === '万') v *= 1e4
    if (m[3] === '亿') v *= 1e8
    out.push({ raw: m[0], v: round(v, 4) })
  }
  return out
}
const sameNum = (a, b) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 1e-6)

// ---------- 引语忠实度 ----------
function lcs(a, b) {
  const A = Array.from(a), B = Array.from(b)
  let prev = new Array(B.length + 1).fill(0)
  for (let i = 1; i <= A.length; i++) {
    const cur = new Array(B.length + 1).fill(0)
    for (let j = 1; j <= B.length; j++) cur[j] = A[i - 1] === B[j - 1] ? prev[j - 1] + 1 : Math.max(prev[j], cur[j - 1])
    prev = cur
  }
  return prev[B.length]
}
const STOP = new Set(['我们', '一个', '这个', '那个', '就是', '他的', '他说', '今天', '什么', '没有', '不是', '因为', '所以', '可以', '他们', '这些', '也就', '的话', '还是', '已经', '而是', '那么', '其实', '如果', '大家', '自己', '这样', '一些', '时候', '起来', '现在', '一样'])
const bigrams = (s) => { const c = Array.from(norm(s)).filter((ch) => /[\u4e00-\u9fffa-z0-9]/.test(ch)); const out = new Set(); for (let i = 0; i + 1 < c.length; i++) { const g = c[i] + c[i + 1]; if (!STOP.has(g)) out.add(g) } return out }

// ---------- 镜头 ----------
function shotRange(e, fj) {
  if (typeof e === 'string') { const s = fj.shots.find((x) => x.id === e); return s ? { a: s.t0, b: s.t1, shot: s } : null }
  if (Array.isArray(e?.src)) {
    const [a, b] = e.src.map(Number)
    const s = fj.shots.find((x) => x.t0 <= a + 0.01 && x.t1 > a) ?? null
    return { a, b, shot: s }
  }
  return null
}
const graphicStrings = (g) => !g ? [] : [g.label, g.from, g.to, g.note, g.title, g.text, ...(g.items ?? []), g.left?.label, g.left?.text, g.right?.label, g.right?.text].filter((x) => x != null).map(String)

export function checkTalk(talk, fj) {
  const errors = [], warnings = []
  const Q = new Map(fj.speech.map((s) => [s.id, s]))
  if (!fj.shots?.length) errors.push('footage.json 里没有镜头表 shots，先重跑 vw footage')
  if (talk.aspect) { try { canvasOf(talk.aspect) } catch (e) { errors.push(e.message) } }
  if (fj.size && fj.size[1] > fj.size[0] * 1.05) errors.push(`素材是竖屏（${fj.size.join('×')}），评述剪辑会把它裁成横条。竖屏录屏改用场景演示模式（vw screens + vw demo）`)
  if (!(talk.chapters ?? []).length) errors.push('chapters 为空')
  if (talk.title && len(talk.title) > LIMIT.title) errors.push(`title 超过 ${LIMIT.title} 字`)
  let beats = 0
  for (const [ci, ch] of (talk.chapters ?? []).entries()) {
    const where = ch.id ?? `chapters[${ci}]`
    if (!ch.title) errors.push(`${where}: 缺少 title`)
    if (len(ch.title) > LIMIT.title) errors.push(`${where}: title「${ch.title}」超过 ${LIMIT.title} 字`)
    if (ch.claim && len(ch.claim) > LIMIT.claim) errors.push(`${where}: claim 超过 ${LIMIT.claim} 字`)
    for (const s of [ch.title, ch.claim]) { const pm = pageMark(s); if (pm) errors.push(`${where}: 「${s}」里有页码/编号「${pm}」。视频不显示章节序号或页码，标题只写内容`) }
    if (ch.claim && norm(ch.claim) === norm(ch.title)) warnings.push(`${where}: claim 和 title 一样，章节卡会重复显示；写本章结论，或者删掉 claim`)
    if (!(ch.beats ?? []).length) { errors.push(`${where}: 没有拍`); continue }
    const chNums = [], chSrc = []
    let evidence = false, quoted = false
    for (const [bi, b] of ch.beats.entries()) {
      beats++
      const w = `${where}.beats[${bi}]`
      const refs = b.refs ?? []
      if (!refs.length) errors.push(`${w}: 没有 refs。每一拍都要挂上它在讲的那段原话（防止旁白离开演讲本身）`)
      const refTexts = []
      for (const r of refs) { const q = Q.get(r); if (!q) errors.push(`${w}: 找不到原话 ${r}`); else refTexts.push(q.text) }
      const refJoined = refTexts.join('')
      if (!b.say && !b.graphic) errors.push(`${w}: 既没有 say 也没有 graphic`)
      if (b.say && len(b.say) > LIMIT.say) errors.push(`${w}: say ${len(b.say)} 字，超过 ${LIMIT.say} 字，拆成两拍`)
      if (!(b.shots ?? []).length) errors.push(`${w}: 没有 shots`)
      const shotTexts = []
      for (const e of b.shots ?? []) {
        const r = shotRange(e, fj)
        if (!r) { errors.push(`${w}: 镜头 ${JSON.stringify(e)} 不存在`); continue }
        if (!(r.a >= 0 && r.b <= fj.duration + 0.01 && r.b - r.a >= 0.8)) errors.push(`${w}: 镜头区间 ${r.a}–${r.b} 无效（至少 0.8 秒）`)
        if (r.shot?.kind === 'screen') evidence = true
        for (const t of r.shot?.texts ?? []) shotTexts.push(t.text)
      }
      const g = b.graphic
      if (g) {
        if (!GRAPHICS.includes(g.type)) errors.push(`${w}: graphic.type 只能是 ${GRAPHICS.join('/')}`)
        for (const it of g.items ?? []) if (len(it) > LIMIT.item) errors.push(`${w}: 图形条目「${it}」超过 ${LIMIT.item} 字`)
        for (const k of ['label', 'title']) if (g[k] && len(g[k]) > LIMIT.label) errors.push(`${w}: graphic.${k} 超过 ${LIMIT.label} 字`)
        for (const v of [g.title, g.label, ...(g.items ?? []), g.left?.label, g.left?.text, g.right?.label, g.right?.text]) { const pm = pageMark(v); if (pm) errors.push(`${w}: 图形文字「${v}」里有编号「${pm}」。列表和层级不要写 01/02、①②、Step 1 这类序号`) }
        for (const k of ['from', 'to', 'note']) if (g[k] && len(g[k]) > LIMIT.side) errors.push(`${w}: graphic.${k} 超过 ${LIMIT.side} 字`)
        for (const k of ['left', 'right']) if (g[k] && (len(g[k].text) > LIMIT.side || len(g[k].label) > LIMIT.side)) errors.push(`${w}: graphic.${k} 超过 ${LIMIT.side} 字`)
        if (g.type === 'compare' && !(g.left && g.right)) errors.push(`${w}: compare 需要 left 和 right`)
        if (['stack', 'chain', 'list'].includes(g.type) && !((g.items ?? []).length >= 2 && g.items.length <= 6)) errors.push(`${w}: ${g.type} 需要 2–6 个 items`)
        if (g.type === 'number' && !g.to) errors.push(`${w}: number 需要 to`)
        if (g.type === 'quote') {
          quoted = true
          if (!g.text) errors.push(`${w}: quote 需要 text`)
          else {
            if (len(g.text) > LIMIT.quote) errors.push(`${w}: 引语超过 ${LIMIT.quote} 字`)
            const qt = norm(g.text.replace(/…/g, '')), src = norm(refTexts.join(''))
            const r = qt.length ? lcs(qt, src) / qt.length : 0
            if (r < 0.9) errors.push(`${w}: 引语「${g.text}」和 refs 原话对不上（吻合 ${(r * 100).toFixed(0)}%）。引语必须逐字来自原话，只允许删去语气词`)
          }
        }
        if (b.marks && ['stack', 'chain', 'list'].includes(g.type) && b.marks.length !== g.items.length) warnings.push(`${w}: marks 数量和 items 不一致`)
      }
      for (const m of b.marks ?? []) if (b.say && !b.say.includes(m)) errors.push(`${w}: mark「${m}」不在 say 里`)
      // 数字出处：旁白和图形里的每个数，都要在 refs 原话或镜头画面文字里出现
      const allowed = [refJoined, ...refTexts, ...shotTexts].flatMap(numbersIn).map((n) => n.v)
      for (const s of [b.say, ...graphicStrings(g)]) for (const n of numbersIn(s)) {
        if (!allowed.some((v) => sameNum(n.v, v))) errors.push(`${w}: 数字「${n.raw}」在 refs 原话和镜头画面里都找不到（原话：${refTexts.map((t) => `「${t}」`).join('') || '无'}）`)
      }
      chNums.push(...allowed); chSrc.push(...refTexts)
      // 旁白要讲的是演讲本身：和引用原话至少有一个共同的词
      if (b.say && refTexts.length) {
        const A = bigrams(b.say), B = bigrams(refTexts.join(''))
        if (![...A].some((x) => B.has(x))) errors.push(`${w}: 旁白「${b.say}」和引用的原话没有任何共同内容。旁白只讲演讲里的东西，不讲制作方法`)
      }
    }
    for (const s of [ch.title, ch.claim]) for (const n of numbersIn(s)) if (!chNums.some((v) => sameNum(n.v, v))) errors.push(`${where}: 标题里的数字「${n.raw}」在本章原话里找不到`)
    if (!evidence) warnings.push(`${where}: 本章没有大屏/画面证据镜头（kind=screen）`)
    if (!quoted && !ch.beats.some((b) => b.graphic?.type === 'number')) warnings.push(`${where}: 本章没有原话引语也没有数字，观众看不到他本人怎么说`)
  }
  if (beats > 60) warnings.push(`共 ${beats} 拍，偏多`)
  return { errors, warnings }
}

// ---------- 画面判断：某段原片是讲者近景、舞台还是大屏 ----------
const median = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[Math.floor(b.length / 2)] : 0 }
export function lookAt(fj, a, b) {
  const idx = []
  for (let k = 0; k < (fj.person ?? []).length; k++) { const t = k / (fj.fps ?? 2); if (t >= a && t < b) idx.push(k) }
  if (!idx.length) idx.push(clamp(Math.round(a * (fj.fps ?? 2)), 0, (fj.person?.length ?? 1) - 1))
  const ps = idx.map((k) => fj.person?.[k]).filter(Boolean)
  const big = ps.filter((p) => p[3] >= 0.45)
  const sub = fj.subsBand ? fj.subsBand[1] - 0.01 : 1.01
  const texts = new Map()
  for (const k of idx) for (const it of fj.texts?.[k] ?? []) if (it.box[1] < sub && !texts.has(it.text)) texts.set(it.text, it.box)
  const kind = big.length >= idx.length * 0.5 ? 'speaker' : texts.size >= 2 ? 'screen' : ps.length >= idx.length * 0.5 ? 'stage' : 'screen'
  const pick = kind === 'speaker' ? big : ps
  const person = pick.length ? [0, 1, 2, 3].map((j) => median(pick.map((p) => p[j]))) : null
  return { kind, person, textBoxes: [...texts.values()] }
}

const graphicMin = (g) => !g ? 0 : g.type === 'quote' ? len(g.text) / 6 + 1.6 : g.type === 'number' ? 3.4 : g.type === 'compare' ? 3.4 : 1.4 + 0.65 * (g.items?.length ?? 0)

/** 编译台本 → 时间线（comp=talk）。 */
export function compileTalk(talk, fj, dir, { voice = true } = {}) {
  const S = (sec) => Math.round(sec * FPS)
  const fr = framing(fj)
  const Q = new Map(fj.speech.map((s) => [s.id, s]))
  const segs = [], beats = [], chapters = [], captions = [], voices = [], notes = []
  const used = new Map()
  const PIC = { top: fr.bar, bottom: 1080 - fr.bar }
  const toPx = (bx) => ({ x: bx[0] * 1920, y: bx[1] * 1080 * fr.scale + fr.dy, w: bx[2] * 1920, h: bx[3] * 1080 * fr.scale })
  let from = 0
  // 片头：第一拍第一个镜头，压暗，片名
  const first = shotRange(talk.chapters[0].beats[0].shots[0], fj)
  const introDur = talk.title ? S(3.4) : 0
  if (introDur) {
    const a = first.a
    segs.push({ from: 0, dur: introDur, src: clipFile(fj, dir, a, Math.min(fj.duration, a + 3.6)), rate: 1, look: 'intro', layout: 'full', shift: 0, person: null })
    from = introDur
  }
  talk.chapters.forEach((ch, ci) => {
    const chFrom = from
    ch.beats.forEach((b, bi) => {
      const lead = bi === 0 ? 1.7 : 0.25
      const v = b.say ? (voice ? tts(b.say, join(dir, 'voice')) : { path: null, duration: len(b.say) / 4.6 }) : { path: null, duration: 0 }
      const dur = S(Math.max(lead + v.duration + 0.4, lead + graphicMin(b.graphic), 2.2) + (b.pause ?? 0))
      const speechAt = S(lead)
      const speechF = S(v.duration)
      if (v.path) voices.push({ path: v.path, at: (from + speechAt) / FPS })
      if (b.say) {
        const clock = charClock(b.say)
        for (const c of splitSubs(b.say.replace(/(\d)\.(?=\d)/g, '$1\u2024'), 20)) captions.push({ from: from + speechAt + Math.round(clock.at(c.a) * speechF), to: from + speechAt + Math.round(clock.at(c.b) * speechF) + 4, text: c.text.replace(/\u2024/g, '.') })
      }
      // 图形条目的出现时刻：marks 在旁白里的位置；没有 marks 就依次出现
      const g = b.graphic
      let marks = []
      if (g && b.say && b.marks?.length) {
        const clock = charClock(b.say); let pos = 0
        for (const m of b.marks) { const k = b.say.indexOf(m, pos); if (k >= 0) { marks.push(speechAt + Math.round(clock.at(Array.from(b.say.slice(0, k)).length) * speechF) - 4); pos = k + m.length } }
      }
      const nItems = g?.items?.length ?? (g?.type === 'compare' ? 2 : 1)
      while (marks.length < nItems) marks.push(speechAt + S(0.25) + marks.length * S(0.55))
      // 镜头：平分本拍时长，每个镜头在原片里取一段（贴近引用原话的时刻，避免重复用同一段）
      const shots = (b.shots ?? []).slice(0, Math.max(1, Math.floor(dur / S(1.4))))
      if (shots.length < (b.shots ?? []).length) notes.push(`${ch.id ?? ci}.${bi}: 本拍太短，只用了前 ${shots.length} 个镜头`)
      const refT = Q.get((b.refs ?? [])[0])?.t0
      let layout = 'full', side = null, panel = null
      const H0 = PIC.bottom - PIC.top
      const splitRect = (pn) => {
        const right = pn.x > 960
        const x = right ? 60 : pn.x + pn.w + 50, w = right ? pn.x - 50 - 60 : 1860 - (pn.x + pn.w + 50)
        const h = w * H0 / 1920
        return { x: Math.round(x), y: Math.round(PIC.top + (H0 - h) / 2), w: Math.round(w), h: Math.round(h) }
      }
      shots.forEach((e, si) => {
        const r = shotRange(e, fj)
        const sf = si === shots.length - 1 ? dur - Math.round(dur * si / shots.length) : Math.round(dur * (si + 1) / shots.length) - Math.round(dur * si / shots.length)
        const need = sf / FPS
        const key = `${r.a}-${r.b}`
        let a0 = r.a
        if (r.b - r.a > need) {
          if (Array.isArray(e?.src)) a0 = r.a
          else if (refT != null && refT >= r.a && refT <= r.b) a0 = clamp(refT - need * 0.3, r.a, r.b - need)
          const last = used.get(key)
          if (last != null && last > a0 && last + need <= r.b) a0 = last
        }
        const span = Math.min(r.b - a0, need)
        let rate = 1
        if (span < need) rate = Math.max(0.5, span / need)
        used.set(key, a0 + span)
        const lk = lookAt(fj, a0, a0 + span)
        const seg = { from: from + Math.round(dur * si / shots.length), dur: sf, src: clipFile(fj, dir, round(a0, 2), round(a0 + span + 0.1, 2)), rate: round(rate, 3), kind: lk.kind,
          look: 'clean', layout: 'full', shift: 0, person: lk.person ? toPx(lk.person) : null,
          hold: span / rate < need - 0.05 ? stillFile(fj, dir, round(a0 + span - 0.05, 2)) : null, holdAt: Math.round(span / rate * FPS), chapterIn: bi === 0 && si === 0 }
        // 图形放哪（整拍只定一次，按第一个镜头）：讲者镜头把人移到一侧，图形放在另一侧的暗处；
        // 其他镜头左右分屏，原片不压字。之后的镜头服从同一个面板位置。
        if (g) {
          if (!panel && lk.kind === 'speaker' && seg.person) {
            const cx = (seg.person.x + seg.person.w / 2) / 1920
            const right = cx <= 0.5
            const shift = Math.round(clamp(((right ? 0.31 : 0.69) - cx) * 1920, -560, 560))
            const px0 = seg.person.x + shift, px1 = px0 + seg.person.w
            const pn = right ? { x: Math.max(px1 + 70, 1000), y: PIC.top + 60, w: 0, h: H0 - 120 } : { x: 90, y: PIC.top + 60, w: 0, h: H0 - 120 }
            pn.w = right ? 1840 - pn.x : Math.min(px0 - 70, 920) - 90
            if (pn.w >= 600) { panel = pn; side = right ? 'right' : 'left'; layout = 'side' }
          }
          if (!panel) { panel = { x: 1230, y: PIC.top + 60, w: 610, h: H0 - 120 }; side = 'right'; layout = 'split' }
          let placed = false
          if (lk.kind === 'speaker' && seg.person) {
            // 人物移到面板对侧的空地中央，人物框不得碰到面板
            const free = side === 'right' ? [0, panel.x] : [panel.x + panel.w, 1920]
            const shift = Math.round(clamp((free[0] + free[1]) / 2 - (seg.person.x + seg.person.w / 2), -620, 620))
            const px0 = seg.person.x + shift, px1 = px0 + seg.person.w
            if (px0 >= free[0] - 40 && px1 <= free[1] + 40) { seg.layout = 'side'; seg.shift = shift; placed = true }
          }
          if (!placed) { seg.layout = 'split'; seg.rect = splitRect(panel) }
          seg.side = side
        }
        segs.push(seg)
      })
      beats.push({ from, dur, id: `${ch.id ?? `c${ci + 1}`}.${bi + 1}`, graphic: g ?? null, marks, layout, side, panel, speechAt })
      from += dur
    })
    chapters.push({ from: chFrom, to: from, index: ci + 1, title: ch.title, claim: ch.claim ?? '' })
  })
  // 片尾
  const lib = readJSON(join(ROOT, 'assets', 'music', 'library.json'))
  const music = talk.music === 'none' ? null : lib.tracks.find((t) => t.id === (talk.music ?? 'piano-cello')) ?? lib.tracks[0]
  const endDur = S(3.6)
  const lastSeg = segs[segs.length - 1]
  segs.push({ from, dur: endDur, src: lastSeg.src, rate: 1, look: 'intro', layout: 'full', shift: 0, person: null })
  // 音乐署名由编译器补上（CC BY 4.0 要求），用户自己写的 credit 排在前
  const end = { from, dur: endDur, text: talk.end ?? '', credit: [talk.credit, musicCredit(music)].filter(Boolean).join('\n') }
  from += endDur
  for (let k = 0; k + 1 < captions.length; k++) captions[k].to = Math.min(captions[k].to, captions[k + 1].from)
  const timeline = { comp: 'talk', fps: FPS, width: canvasOf(talk.aspect)[0], height: canvasOf(talk.aspect)[1], frames: from, accent: talk.accent ?? '#f2b544', title: talk.title ?? '', sub: talk.sub ?? '',
    frame: fr, intro: introDur ? { from: 0, dur: introDur } : null, end, segs, beats, chapters, captions }
  timeline.audio = mixTalk(dir, { voices, music, total: from / FPS })
  return { timeline, seconds: round(from / FPS, 1), notes }
}
