// 场景演示模式：操作录屏 + 人物的一天 → 场景台本 demo.json → 校验 → 编译时间线（comp=demo）。
// 画面是录屏原片（动态播放），设备居前、同一录屏的动态虚化垫底；运镜、点击、定格、放大镜、转场由编译器按台本落帧。
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { readJSON, ROOT, round, clamp, run, ensureDir, sha, norm, pageMark } from './util.mjs'
import { tts } from './media.mjs'
import { mixTalk } from './cutmedia.mjs'
import { charClock, splitSubs } from './compile.mjs'
import { numbersIn } from './talk.mjs'

export const FPS = 30
const len = (s) => Array.from(String(s ?? '')).length
import { ASPECTS } from './util.mjs'
import { pieces, srcToOut } from './demomedia.mjs'
export { ASPECTS }
export const LOOKS = ['device', 'full', 'tilt', 'card']
export const HEAD_FORMATS = new Set(['montage', 'problem', 'howto', 'proof'])
export const MOVES = ['push', 'tour', 'follow', 'crash', 'spot', 'magnify', 'freeze', 'tap']
export const TRANS = { cut: 0, blur: 14, whip: 12, zoom: 16, push: 24, flash: 10 }
// 次数上限（强手法限量；全画面冲击 ≤3）
// 转场计数带 t: 前缀，和同名运镜（push）分开
const CAP = { crash: 2, magnify: 2, freeze: 2, 't:flash': 1, 't:whip': 3, 't:zoom': 3, 't:push': 2 }
const UPSCALE = 1.5   // 推近后录屏像素最多放大 1.5 倍，再大就糊
const LIMIT = { tag: 12, label: 10, title: 14, sub: 20, situation: 30, motive: 30 }
// 旁白在介绍功能而不是讲人在做什么的写法
const FEATURE_RE = /(功能|模块|板块|入口|页面|页签|界面|支持|提供了|可以看到|这里是|这是.{0,4}页)/

/** 读 vw screens 的结果。 */
export function loadScreens(dir) {
  const sj = readJSON(join(dir, 'screens.json'))
  const recs = {}
  for (const [id, r] of Object.entries(sj.recs)) recs[id] = { ...readJSON(join(dir, 'screens', `${id}.json`)), src: r.src }
  return recs
}

/** 画面布局：设备（录屏有效区）放哪、场景标签、大标题和字幕放哪。
 *  look：device 设备居中（背景是同段录屏虚化）/ full 录屏铺满画布 / tilt 设备斜放（3D）/ card 大字卡（只有虚化背景）。
 *  head：上方留出大标题区（混剪、痛点、教程用）。竖屏上下排；横屏设备居右、文字在左栏。 */
export function layout(W, H, a, { look = 'device', head = false } = {}) {
  if (look === 'full') {
    let w = W, h = Math.round(W / a)
    if (h < H) { h = H; w = Math.round(H * a) }
    const size = Math.round(Math.max(56, Math.min(W, H) * 0.054))
    return { mode: 'full', dev: { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h },
      tag: { x: Math.round(W * 0.06), y: Math.round(H * 0.05), w: Math.round(W * 0.88), align: 'center' },
      head: { x: Math.round(W * 0.06), y: Math.round(H * 0.07), w: Math.round(W * 0.88), align: 'center', size: Math.round(size * 1.5) },
      subs: { x: Math.round(W * 0.06), y: Math.round(H * 0.8), w: Math.round(W * 0.88), align: 'center', size } }
  }
  const k = look === 'tilt' ? 0.84 : 1
  const side = { h: Math.round(H * 0.88 * k) }; side.w = Math.round(side.h * a)
  const col = W - side.w - W * 0.16
  if (col >= W * 0.3) {
    const x = Math.round(W - side.w - W * 0.09), tw = Math.round(x - W * 0.08 - W * 0.05), size = Math.round(Math.max(52, H * 0.05))
    return { mode: 'side', dev: { x, y: Math.round((H - side.h) / 2), w: side.w, h: side.h },
      tag: { x: Math.round(W * 0.08), y: Math.round(H * 0.16), w: tw, align: 'left' },
      head: { x: Math.round(W * 0.08), y: Math.round(H * 0.3), w: tw, align: 'left', size: Math.round(size * 1.7) },
      subs: { x: Math.round(W * 0.08), y: Math.round(H * 0.62), w: tw, align: 'left', size } }
  }
  const top = Math.round(H * (head ? 0.17 : 0.08)), bottom = Math.round(H * 0.17)
  let h = Math.round((H - top - bottom) * k), w = Math.round(h * a)
  if (w > W * 0.9 * k) { w = Math.round(W * 0.9 * k); h = Math.round(w / a) }
  const y = top + Math.round((H - top - bottom - h) / 2), x = Math.round((W - w) / 2)
  const size = Math.round(Math.max(56, W * 0.054))
  return { mode: 'stack', dev: { x, y, w, h },
    tag: { x: Math.round(W * 0.06), y: Math.round(top * 0.28), w: Math.round(W * 0.88), align: 'center' },
    head: { x: Math.round(W * 0.06), y: Math.round(H * 0.035), w: Math.round(W * 0.88), align: 'center', size: Math.round(size * 1.45) },
    subs: { x: Math.round(W * 0.06), y: y + h + Math.round(bottom * 0.18), w: Math.round(W * 0.88), align: 'center', size } }
}

/** 录屏有效区的像素尺寸。 */
const screenPx = (rec) => ({ w: rec.screen[2] * rec.width, h: rec.screen[3] * rec.height })

/** 录屏坐标的框 → 有效区内 0-1 坐标。 */
const toScreen = (rec, b) => {
  const [sx, sy, sw, sh] = rec.screen
  return [round((b[0] - sx) / sw, 4), round((b[1] - sy) / sh, 4), round(b[2] / sw, 4), round(b[3] / sh, 4)]
}

/** 屏幕文字 → 框：在 at 前后 1 秒的逐秒 OCR 里找包含这段文字的条目。返回有效区坐标，找不到返回 null。 */
export function findText(rec, at, text) {
  const want = norm(text)
  if (!want) return null
  for (const d of [0, -1, 1, -2, 2]) {
    const items = rec.texts[String(Math.floor(at) + d)] ?? []
    const hit = items.find((it) => norm(it.text).includes(want)) ?? items.find((it) => want.includes(norm(it.text)) && norm(it.text).length >= Math.min(4, want.length))
    if (hit) return toScreen(rec, hit.box)
  }
  return null
}

/** 运镜目标框：box（有效区 0-1）或 text（屏幕上的文字）。外扩一点留白。 */
function targetBox(rec, at, m) {
  let b = null
  if (Array.isArray(m.box) && m.box.length === 4) b = m.box.map(Number)
  else if (m.text) b = findText(rec, at, m.text)
  if (!b) return null
  const px = 0.03, py = 0.012
  const x = clamp(b[0] - px, 0, 1), y = clamp(b[1] - py, 0, 1)
  return [round(x, 4), round(y, 4), round(clamp(b[2] + 2 * px, 0.02, 1 - x), 4), round(clamp(b[3] + 2 * py, 0.01, 1 - y), 4)]
}

/** 屏幕上出现过的全部数字（核对旁白数字用）。 */
function screenNumbers(rec) {
  const out = new Set()
  for (const items of Object.values(rec.texts)) for (const it of items) for (const n of numbersIn(it.text)) out.add(n.v)
  return out
}

export function checkDemo(demo, recs) {
  const errors = [], warnings = []
  const E = (s) => errors.push(s), Wn = (s) => warnings.push(s)
  if (demo.format === 'story' && !demo.persona) E('缺少 persona：「我」是谁（例如「我，一个周末总不知道去哪的上班族」）。旁白用第一人称「我」')
  if (demo.aspect && !ASPECTS[demo.aspect]) E(`aspect 只能是 ${Object.keys(ASPECTS).join(' / ')}`)
  if (!(demo.scenes ?? []).length) E('scenes 为空')
  const count = {}
  const bump = (k, where) => { count[k] = (count[k] ?? 0) + 1; if (CAP[k] && count[k] === CAP[k] + 1) E(`${where}: ${k.replace('t:', '转场 ')} 全片最多 ${CAP[k]} 次`) }
  const texts = [['title', demo.title, LIMIT.title], ['sub', demo.sub, LIMIT.sub], ['end.title', demo.end?.title, LIMIT.title], ['end.sub', demo.end?.sub, LIMIT.sub]]
  const used = []
  for (const [si, sc] of (demo.scenes ?? []).entries()) {
    const where = sc.id ?? `s${si + 1}`
    if (sc.situation && Object.values(recs).some((r) => Object.values(r.texts).some((items) => items.some((it) => norm(it.text) === norm(sc.situation)))))
      E(`${where}: situation「${sc.situation}」是屏幕上的页面名。写人的处境（例如「开完会，饭点到了」），不写页面名`)
    for (const k of ['situation', 'motive']) if (sc[k] && len(sc[k]) > LIMIT[k]) E(`${where}: ${k} 超过 ${LIMIT[k]} 字`)
    texts.push([`${where}.tag`, sc.tag ?? `${sc.time ?? ''}${sc.place ? ` · ${sc.place}` : ''}`, LIMIT.tag])
    const says = [sc.say, ...(sc.shots ?? []).map((s) => s.say)].filter(Boolean)
    for (const s of says) {
      const m = FEATURE_RE.exec(s)
      if (m) Wn(`${where}: 旁白「${s}」在介绍界面（「${m[0]}」）。改成人在做什么、为什么这么做`)
    }
    if (sc.transition && TRANS[sc.transition] == null) E(`${where}: transition 只能是 ${Object.keys(TRANS).join(' / ')}`)
    if (sc.transition && si > 0) bump(`t:${sc.transition}`, where)
    if (!(sc.shots ?? []).length) E(`${where}: 没有镜头`)
    for (const [ki, sh] of (sc.shots ?? []).entries()) {
      const w = `${where}.shots[${ki}]`, rec = recs[sh.rec]
      if (!rec) { E(`${w}: 没有录屏 ${sh.rec}（可用：${Object.keys(recs).join(', ')}）`); continue }
      const a = +sh.from, b = +sh.to
      if (!(a >= 0 && b > a && b <= rec.duration + 0.01)) { E(`${w}: 区间 ${sh.from}–${sh.to} 越界（${sh.rec} 长 ${rec.duration.toFixed(1)}s）`); continue }
      for (const u of used) if (u.rec === sh.rec && Math.min(b, u.b) - Math.max(a, u.a) > 0.5) E(`${w}: 和 ${u.w} 用了同一段录屏`)
      used.push({ rec: sh.rec, a, b, w })
      for (const e of rec.events.filter((e) => e.kind === 'page')) {
        if (e.at > a && e.at <= a + 0.8) Wn(`${w}: 开头 ${(e.at - a).toFixed(1)}s 就跳页（${e.at}s），会带着上一页的残影。from 改到 ${round(e.at + 0.4, 1)} 之后，或提前到跳页前 1 秒以上把点击拍进来`)
        if (e.at > b - 0.5 && e.at < b) Wn(`${w}: 结尾 ${(b - e.at).toFixed(1)}s 前跳页，新页面一闪而过。to 改到 ${round(e.at - 0.1, 1)} 之前或 ${round(e.at + 1.2, 1)} 之后`)
      }
      // 跳页后的加载 / 白屏 / 骨架屏：成片里露出 ≥0.5 秒就报
      const ps = pieces(sh)
      for (const L of loadings(rec)) {
        const x = Math.max(a, L.a), y = Math.min(b, L.b)
        if (y - x <= 0) continue
        const shown = srcToOut(ps, y) - srcToOut(ps, x)
        if (shown >= 0.15) E(`${w}: ${L.a}–${L.b}s 是跳页后的加载（白屏或骨架屏），成片里露出 ${shown.toFixed(1)}s，观众只看到空白。from 改到 ${round(L.b + 0.2, 1)} 之后，或给 ${L.a}–${L.b} 加 ramp 快进（speed ≥4）`)
      }
      const st = rec.spans.filter((x) => x.kind === 'still').map((x) => Math.min(b, x.t1) - Math.max(a, x.t0)).filter((x) => x > 0)
      const stillSec = st.reduce((x, y) => x + y, 0)
      if (b - a > 3 && stillSec / (b - a) > 0.8 && !(sh.moves ?? []).some((m) => ['push', 'tour', 'follow', 'crash'].includes(m.type)) && !(sh.ramp ?? []).length)
        
        Wn(`${w}: 这段录屏 ${Math.round(stillSec / (b - a) * 100)}% 时间屏幕没动，镜头里也没有运镜或变速，会像贴图`)
      for (const [ri, r] of (sh.ramp ?? []).entries()) {
        if (!(r.from >= a && r.to <= b && r.to > r.from)) E(`${w}.ramp[${ri}]: 区间不在镜头内`)
        if (!(r.speed > 0 && r.speed <= 8)) E(`${w}.ramp[${ri}]: speed 要在 (0, 8]`)
      }
      const freezes = (sh.moves ?? []).filter((m) => m.type === 'freeze')
      if (freezes.length && (sh.ramp ?? []).length) E(`${w}: 一个镜头只能有一个时间操纵者，ramp 和 freeze 不能同时用`)
      for (const [mi, m] of (sh.moves ?? []).entries()) {
        const mw = `${w}.moves[${mi}]`
        if (!MOVES.includes(m.type)) { E(`${mw}: type 只能是 ${MOVES.join(' / ')}`); continue }
        bump(m.type, mw)
        const at = +(m.at ?? a)
        if (!(at >= a && at <= b)) E(`${mw}: at=${m.at} 不在镜头区间 ${a}–${b} 内`)
        if (m.label) { texts.push([`${mw}.label`, m.label, LIMIT.label]) }
        if (m.type === 'tour') {
          if (!(m.stops ?? []).length) E(`${mw}: tour 要有 stops`)
          for (const [k, st] of (m.stops ?? []).entries()) if (!targetBox(rec, at, st)) E(`${mw}.stops[${k}]: 屏幕上找不到「${st.text ?? JSON.stringify(st.box)}」`)
        } else if (m.type === 'follow') {
          if (!(m.to > at)) E(`${mw}: follow 要写 to（跟到哪一秒）`)
        } else if (m.type === 'tap') {
          if (!(m.text || (m.x != null && m.y != null))) E(`${mw}: tap 要写被点的文字 text，或 x/y`)
          else if (m.text && !targetBox(rec, at - 0.4, m)) E(`${mw}: 点击前的屏幕上找不到「${m.text}」`)
        } else if (!targetBox(rec, at, m)) E(`${mw}: 找不到目标${m.text ? `「${m.text}」（屏幕文字要照抄 screens 里的 OCR）` : '，写 text 或 box'}`)
        if (m.type === 'spot') { const tb = targetBox(rec, at, m); if (tb && tb[2] * tb[3] < 0.012) Wn(`${mw}: 聚焦目标太小（占屏 ${(tb[2] * tb[3] * 100).toFixed(1)}%），整屏压暗只剩一个小亮点，看不清。先 push 推近再 spot，或换成 push + label`) }
        if (['push', 'crash', 'magnify'].includes(m.type) && m.zoom) {
          const L = layout(...(ASPECTS[demo.aspect ?? '9:16'] ?? ASPECTS['9:16']), screenPx(rec).w / screenPx(rec).h, { look: sh.look ?? 'device', head: HEAD_FORMATS.has(demo.format) })
          const up = L.dev.w * m.zoom / screenPx(rec).w
          if (up > UPSCALE) E(`${mw}: zoom ${m.zoom} 会把录屏放大到 ${up.toFixed(2)} 倍像素（上限 ${UPSCALE}），会糊。这个画幅下最多 zoom ${(Math.floor(UPSCALE * screenPx(rec).w / L.dev.w * 100) / 100).toFixed(2)}`)
        }
      }
    }
  }
  for (const [k, s, n] of texts) {
    if (!s) continue
    if (len(s) > n) E(`${k}:「${s}」超过 ${n} 字`)
    const pm = pageMark(s); if (pm) E(`${k}:「${s}」里有页码/编号「${pm}」。画面不显示序号`)
  }
  // 旁白里的数字要在录屏上出现过（场景时间点除外）
  const nums = new Set(Object.values(recs).flatMap((r) => [...screenNumbers(r)]))
  for (const sc of demo.scenes ?? []) {
    const own = new Set(numbersIn(String(sc.time ?? '').replace(':', ' ')).map((n) => n.v))
    for (const s of [sc.say, ...(sc.shots ?? []).map((x) => x.say)].filter(Boolean))
      for (const n of numbersIn(s)) if (!own.has(n.v) && !nums.has(n.v)) E(`${sc.id ?? '?'}: 旁白里的「${n.raw}」在录屏屏幕上没出现过。数字要照录屏写`)
  }
  // 第一人称：旁白、片名、标签里不出现人名或「他/她」，至少有一句带「我」
  const words = []
  for (const sc of demo.scenes ?? []) {
    words.push([`${sc.id}.say`, sc.say], [`${sc.id}.tag`, sc.tag])
    for (const sh of sc.shots ?? []) { words.push([`${sc.id}.shots.say`, sh.say]); for (const m of sh.moves ?? []) { words.push([`${sc.id}.${m.type}.label`, m.label]); for (const s of m.stops ?? []) words.push([`${sc.id}.${m.type}.label`, s.label]) } }
  }
  words.push(['title', demo.title], ['sub', demo.sub], ['end.title', demo.end?.title], ['end.sub', demo.end?.sub])
  const name = String(demo.persona ?? '').split(/[，,、\s]/)[0]
  for (const [w, s] of demo.format === 'story' ? words : []) {
    if (!s) continue
    if (name && name !== '我' && name.length >= 2 && s.includes(name)) E(`${w}: 出现了「${name}」。用第一人称「我」讲，不要用人名`)
    else if (/[他她]/.test(s)) E(`${w}: 出现了「他/她」。用第一人称「我」讲`)
  }
  if (demo.format === 'story' && !(demo.scenes ?? []).some((sc) => /我/.test(sc.say ?? '') || (sc.shots ?? []).some((sh) => /我/.test(sh.say ?? '')))) E('第一人称代入：旁白里没有一句带「我」。用第一人称讲：「我先看一眼热榜」')
  return { errors, warnings }
}

// ---- 画面清单：把各段录屏的静止段按屏幕文字归成「画面」，用来检查素材有没有用全 ----
const CHROME_MIN = 0.6     // 出现在 60% 以上静止段里的文字算界面框架（App 名、楼宇名），不参与比对
const SAME = 0.5           // 和画面首段的文字重合度（Dice）≥ 这个值算同一个画面（含滑动后的同一页）
const SENSITIVE = /(税号|身份证|手机号|银行卡|免确认金额|消费上限|密码|@[\w.-]+\.(com|cn))/

/** 返回 [{id:'P1', title, spans:[{rec,t0,t1}], sample, sensitive}]，按第一次出现的顺序。 */
export function pagesOf(recs) {
  const stills = []
  for (const [rid, r] of Object.entries(recs)) for (const sp of r.spans) {
    if (sp.kind !== 'still' || sp.t1 - sp.t0 < 0.8) continue
    const secs = []; for (let s = Math.ceil(sp.t0); s < sp.t1; s++) secs.push(String(s))
    const items = secs.flatMap((s) => r.texts[s] ?? [])
    const mid = r.texts[String(Math.floor((sp.t0 + sp.t1) / 2))] ?? items
    stills.push({ rec: rid, t0: sp.t0, t1: sp.t1, items, mid, back: items.some((x) => /返回/.test(x.text)), set: new Set(items.map((x) => norm(x.text)).filter((x) => x.length >= 2)) })
  }
  const freq = new Map()
  for (const s of stills) for (const t of s.set) freq.set(t, (freq.get(t) ?? 0) + 1)
  const chrome = new Set([...freq].filter(([, n]) => n >= stills.length * CHROME_MIN).map(([t]) => t))
  for (const s of stills) s.key = new Set([...s.set].filter((t) => !chrome.has(t)))
  const sim = (a, b) => { let n = 0; for (const t of a) if (b.has(t)) n++; return (2 * n) / Math.max(1, a.size + b.size) }
  const pages = []
  for (const s of stills) {
    if (!s.key.size) continue
    // 有「返回」的二级页和一级页不合并（活动详情和首页共用不少文字）
    const p = pages.find((p) => p.members[0].back === s.back && sim(p.members[0].key, s.key) >= SAME)
    if (p) p.members.push(s); else pages.push({ members: [s] })
  }
  return pages.map((p, i) => {
    const first = p.members[0]
    const top = first.mid.filter((x) => !chrome.has(norm(x.text)) && norm(x.text).length >= 2 && !/返回/.test(x.text)).sort((a, b) => a.box[1] - b.box[1])
    const all = p.members.flatMap((m) => m.items.map((x) => x.text))
    return { id: `P${i + 1}`, title: [...new Set(top.map((x) => x.text))].slice(0, 2).join(' '), spans: p.members.map((m) => ({ rec: m.rec, t0: m.t0, t1: m.t1 })),
      sample: [...new Set(top.map((x) => x.text))].slice(0, 10).join(' | '), sensitive: all.find((t) => SENSITIVE.test(t)) ?? null }
  })
}

/** 素材用全检查：每段录屏都要用到；每个画面要么进片，要么在 skip 里写明原因；敏感画面不能进片。 */
export function checkCoverage(demo, recs) {
  const errors = [], warnings = [], pages = pagesOf(recs)
  const shots = (demo.scenes ?? []).flatMap((sc) => (sc.shots ?? []).map((sh) => ({ ...sh, scene: sc.id })))
  for (const rid of Object.keys(recs)) if (!shots.some((sh) => sh.rec === rid)) errors.push(`录屏 ${rid} 一个镜头都没用。几段录屏要结合起来讲同一天，每段都要用上`)
  const skip = new Map((demo.skip ?? []).map((s) => [s.page, s.why]))
  for (const [pid, why] of skip) if (!pages.some((p) => p.id === pid)) errors.push(`skip 里的 ${pid} 不在画面清单里（见 screens/screens.md）`)
    else if (!why) errors.push(`skip ${pid} 没写 why（为什么不用）`)
  const used = []
  for (const p of pages) {
    // 敏感画面露出 0.1 秒就算进片；普通画面要拍到 1 秒（或一半）才算用上
    const need = (s) => (p.sensitive ? 0.1 : Math.min(1, (s.t1 - s.t0) / 2))
    const hit = (shots.filter((sh) => sh.look !== 'card')).filter((sh) => p.spans.some((s) => s.rec === sh.rec && Math.min(+sh.to, s.t1) - Math.max(+sh.from, s.t0) >= need(s)))
    const where = `${p.id}「${p.title}」（${p.spans.slice(0, 3).map((s) => `${s.rec} ${s.t0}–${s.t1}s`).join('、')}）`
    if (hit.length && p.sensitive) errors.push(`${where} 有敏感信息「${p.sensitive}」，不能进片。镜头避开它，并在 skip 里写上`)
    else if (hit.length) used.push(p.id)
    else if (!skip.has(p.id) && !p.sensitive) errors.push(`${where} 没用上。安排进某个场景，或在 skip 里写明不用的原因`)
  }
  return { errors, warnings, pages, used }
}

/** 跳页后的加载窗口：页面分两段渲染（1.5 秒内又跳一次），或一次跳页持续 ≥0.6 秒。 */
export function loadings(rec) {
  const pg = rec.events.filter((e) => e.kind === 'page').sort((x, y) => x.t0 - y.t0)
  const out = []
  for (let i = 0; i < pg.length; i++) {
    const e = pg[i], n = pg[i + 1]
    if (n && n.t0 - e.t1 <= 1.5) out.push({ a: e.t0, b: n.t1 })
    else if (e.t1 - e.t0 >= 0.6) out.push({ a: e.t0, b: e.t1 })
  }
  return out
}

// ---- 运营片形式（台本骨架）：详见 references/formats.md ----
// roles：按顺序出现的场景角色 [role, 最少, 最多]；scene：单场景秒数范围；head：每场要大标题；voice：必须有旁白；story：要走剧情链
export const FORMATS = {
  story:   { name: '第一人称代入', roles: [['hook', 1, 1], ['try', 1, 3], ['turn', 0, 2], ['solve', 1, 3], ['payoff', 1, 1]], scene: [4, 12], head: false, voice: true, story: true, music: 'piano-gentle' },
  montage: { name: '产品特色混剪', roles: [['open', 1, 1], ['feature', 3, 7], ['close', 1, 1]], scene: [1.5, 4.5], head: true, voice: false, beat: true, music: 'piano-bright' },
  problem: { name: '痛点→解法', roles: [['pain', 1, 2], ['reveal', 1, 1], ['solve', 2, 4], ['result', 1, 1], ['cta', 0, 1]], scene: [3, 10], head: true, voice: true, music: 'piano-drive' },
  howto:   { name: '上手教程', roles: [['goal', 1, 1], ['step', 2, 6], ['done', 1, 1]], scene: [3, 12], head: true, voice: true, music: 'piano-steady' },
  proof:   { name: '数据口碑', roles: [['number', 1, 1], ['evidence', 2, 4], ['review', 0, 2], ['cta', 1, 1]], scene: [2.5, 8], head: true, voice: true, music: 'piano-uplift' },
}

/** 形式与结构校验：形式选对、场景角色按骨架顺序、剧情链字段齐全、画面样式不单调。 */
export function checkFormat(demo, recs) {
  const errors = [], warnings = []
  const E = (s) => errors.push(s), Wn = (s) => warnings.push(s)
  const F = FORMATS[demo.format]
  if (!F) { E(`format 必填，只能是 ${Object.entries(FORMATS).map(([k, v]) => `${k}（${v.name}）`).join(' / ')}。先读 references/formats.md 选形式`); return { errors, warnings } }
  if (!demo.why) E('why 必填：为什么这批录屏适合这个形式（一句话，依据录屏里有什么）')
  const scenes = demo.scenes ?? []
  // 角色顺序：把场景角色序列和骨架逐段匹配
  let k = 0
  const seen = {}
  for (const [i, sc] of scenes.entries()) {
    if (!sc.role) { E(`${sc.id ?? i + 1}: 缺少 role。${F.name}的骨架是 ${F.roles.map(([r, a, b]) => `${r}×${a === b ? a : `${a}–${b}`}`).join(' → ')}`); continue }
    while (k < F.roles.length && F.roles[k][0] !== sc.role) {
      if ((seen[F.roles[k][0]] ?? 0) < F.roles[k][1]) break
      k++
    }
    if (k >= F.roles.length || F.roles[k][0] !== sc.role) { E(`${sc.id ?? i + 1}: role「${sc.role}」不在这个位置。骨架顺序：${F.roles.map(([r]) => r).join(' → ')}`); continue }
    seen[sc.role] = (seen[sc.role] ?? 0) + 1
    if (seen[sc.role] > F.roles[k][2]) E(`${sc.id ?? i + 1}: role「${sc.role}」最多 ${F.roles[k][2]} 个`)
  }
  for (const [r, a] of F.roles) if ((seen[r] ?? 0) < a) E(`缺少 role「${r}」（至少 ${a} 个）。骨架：${F.roles.map(([x]) => x).join(' → ')}`)
  // 大标题 / 旁白
  for (const sc of scenes) {
    const says = [sc.say, ...(sc.shots ?? []).map((s) => s.say)].filter(Boolean)
    if (F.head && !sc.head) E(`${sc.id}: ${F.name}每个场景要写 head（画面上方大标题，≤12 字，写这一场的卖点或动作结论）`)
    if (sc.head && len(sc.head) > 12) E(`${sc.id}: head「${sc.head}」超过 12 字`)
    if (sc.head) { const pm = pageMark(sc.head); if (pm) E(`${sc.id}: head 里有编号「${pm}」`) }
    if (F.voice && !says.length) E(`${sc.id}: 没有旁白（say）`)
  }
  // 剧情链（第一人称代入）
  if (F.story) {
    if (!demo.hook) E('hook 必填：开场抛出的问题或麻烦（「饭点到了，今天吃什么？」）。整条片子要回答它')
    for (const [i, sc] of scenes.entries()) {
      for (const f of ['time', 'situation', 'motive']) if (!sc[f]) E(`${sc.id}: 缺少 ${f}`)
      if (i > 0 && !sc.because) E(`${sc.id}: 缺少 because：这一场为什么会发生，要接上一场的结果（「热门榜前三都去过了」→ 才去抽签）`)
      if (!sc.result) E(`${sc.id}: 缺少 result：这一场结束时我得到了什么、心情怎么变（下一场的 because 要接它）`)
    }
    const last = scenes[scenes.length - 1]
    if (last && !last.answer) E(`${last.id}: 最后一场要写 answer：怎么回答开场的 hook`)
  }
  // 每场都要拍到真实操作（点击、滑动、跳页、动画），只有静止画面 + 标注的场景就是一页 PPT
  for (const sc of scenes) {
    if ((sc.shots ?? []).every((sh) => sh.look === 'card')) continue
    const ops = (sc.shots ?? []).flatMap((sh) => (recs[sh.rec]?.events ?? []).filter((e) => e.t1 > +sh.from && e.t0 < +sh.to))
    if (!ops.length) E(`${sc.id}: 这一场的镜头里没有任何屏幕操作（点击/滑动/跳页），只有静止画面加标注，就是一页 PPT。把镜头区间挪到有 ▶ 操作的地方，拍到「我做了什么」`)
  }
  if (F.story) {
    const bi = (s) => { const t = norm(s ?? ''), out = new Set(); for (let i = 0; i + 1 < t.length; i++) out.add(t.slice(i, i + 2)); return out }
    const share = (a, b) => { const A = bi(a), B = bi(b); let n = 0; for (const x of A) if (B.has(x)) n++; return n }
    const sayOf = (sc) => [sc.say, ...(sc.shots ?? []).map((x) => x.say)].filter(Boolean).join('')
    if (scenes[0] && demo.hook && share(demo.hook, sayOf(scenes[0])) < 2) E(`${scenes[0].id}: 开场旁白要把 hook「${demo.hook}」说出来`)
    for (const [i, sc] of scenes.entries()) {
      if (i > 0 && sc.because && share(sc.because, sayOf(sc)) < 2) E(`${sc.id}: 旁白没有讲出 because「${sc.because}」。观众要听到「为什么接下来做这件事」，否则场景之间是跳的`)
      if (i > 0 && sc.because && scenes[i - 1].result && share(sc.because, scenes[i - 1].result) < 1) Wn(`${sc.id}: because「${sc.because}」和上一场 result「${scenes[i - 1].result}」接不上`)
      if (FEATURE_RE.test(sayOf(sc))) E(`${sc.id}: 第一人称代入的旁白在介绍界面（「${FEATURE_RE.exec(sayOf(sc))[0]}」）。讲我在干什么、为什么`)
    }
    // 复读：这一场旁白不要重复上一场的话（because 是一句连接，不是把上一场再说一遍）
    const plain = (x) => norm(x).replace(/[，。！？、；：,.!?\s—-]/g, '')
    for (let i = 1; i < scenes.length; i++) {
      const A = plain(sayOf(scenes[i - 1])), B = plain(sayOf(scenes[i]))
      let best = ''
      for (let p = 0; p < B.length; p++) for (let q = p + best.length + 1; q <= B.length; q++) { if (A.includes(B.slice(p, q))) best = B.slice(p, q); else break }
      if (best.length >= 4) Wn(`${scenes[i].id}: 旁白重复了上一场的「${best}」。because 用一句连接带过（「那就…」「干脆…」），不要把上一场再说一遍`)
    }
    const last = scenes[scenes.length - 1]
    if (last?.answer && share(last.answer, sayOf(last)) < 2) E(`${last.id}: 最后一场的旁白要讲出 answer「${last.answer}」`)
  }
  // 数字后的单位要和屏幕一致：屏幕是「已报名 750」就不能写「750 份」
  const ocr = Object.values(recs).flatMap((r) => Object.values(r.texts ?? {}).flat().map((x) => String(x.text ?? '')))
  const lines = scenes.flatMap((sc) => [[sc.id, sc.say], [sc.id, sc.head], ...(sc.shots ?? []).flatMap((sh) => [[sc.id, sh.say], ...(sh.moves ?? []).flatMap((m) => [[sc.id, m.label], ...(m.stops ?? []).map((x) => [sc.id, x.label])])])]).filter(([, t]) => t)
  for (const [id, t] of lines) for (const m of String(t).matchAll(/(\d+(?:\.\d+)?)\s*(人|份|道|单|位|次)/g)) {
    const re = new RegExp(`(?<![\\d.])${m[1].replace('.', '\\.')}(?![\\d.])`)
    const hits = ocr.filter((x) => re.test(x))
    if (!hits.length) continue
    const ok = hits.some((x) => x.includes(m[2]) || (m[2] === '份' && /售/.test(x)))
    if (!ok) E(`${id}:「${m[0]}」的单位屏幕上没有。屏幕上是「${hits[0]}」，照屏幕的意思写（已报名 750 → 报名了 750 人，不是 750 份）`)
  }
  // 画面样式：不连续 3 个镜头同一样式；混剪/痛点/口碑至少用两种
  const shots = scenes.flatMap((sc) => (sc.shots ?? []).map((sh) => ({ ...sh, sc })))
  for (const sh of shots) if (sh.look && !LOOKS.includes(sh.look)) E(`${sh.sc.id}: look 只能是 ${LOOKS.join(' / ')}`)
  let run = 1
  for (let i = 1; i < shots.length; i++) {
    run = (shots[i].look ?? 'device') === (shots[i - 1].look ?? 'device') ? run + 1 : 1
    if (run === 4) Wn(`${shots[i].sc.id}: 连续 4 个镜头都是 ${shots[i].look ?? 'device'} 画面，像翻 PPT。穿插 full（满屏）/ tilt（斜放）/ card（大字卡）`)
  }
  const kinds = new Set(shots.map((s) => s.look ?? 'device'))
  if (['montage', 'problem', 'proof'].includes(demo.format) && kinds.size < 2) E(`${F.name}至少用两种画面样式（look），现在全是 ${[...kinds][0]}`)
  const cards = shots.filter((s) => s.look === 'card')
  if (cards.length > 2) E(`card（大字卡）全片最多 2 个，现在 ${cards.length} 个。字卡多了就是 PPT`)
  for (const c of cards) { if (!c.sc.head) E(`${c.sc.id}: card 画面要有 head（大字）`); if (+c.to - +c.from > 3) Wn(`${c.sc.id}: card 超过 3 秒，字卡停太久`) }
  for (const sh of shots.filter((s) => s.look === 'card' || s.look === 'tilt')) for (const m of sh.moves ?? []) if (!['push', 'tap'].includes(m.type) || sh.look === 'card') E(`${sh.sc.id}: ${sh.look} 画面不能用 ${m.type}（card 不放标注；tilt 只能 push / tap）`)
  return { errors, warnings }
}
