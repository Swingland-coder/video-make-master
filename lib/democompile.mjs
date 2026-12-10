// 场景演示编译：镜头烘焙 → 运镜关键帧 / 点击 / 定格 / 放大镜 / 聚焦 → 旁白（say）与字幕 → 转场 → 静止度测量。
import { join } from 'node:path'
import { readJSON, ROOT, round, clamp, log } from './util.mjs'
import { tts, musicCredit } from './media.mjs'
import { mixTalk } from './cutmedia.mjs'
import { charClock, splitSubs } from './compile.mjs'
import { FPS, ASPECTS, TRANS, HEAD_FORMATS, FORMATS, layout, findText } from './demo.mjs'
import { pieces, srcToOut, outToSrc, bakeShot } from './demomedia.mjs'

const UPSCALE = 1.5
const S = (sec) => Math.round(sec * FPS)
const END = 2.8
const PAD = 0.9  // 片段前后多烘一点，留给转场重叠

/** 有效区框（0-1）→ 画布像素框。 */
const devBox = (L, b) => ({ x: L.dev.x + b[0] * L.dev.w, y: L.dev.y + b[1] * L.dev.h, w: b[2] * L.dev.w, h: b[3] * L.dev.h })

export function compileDemo(demo, recs, dir, { voice = true } = {}) {
  const [W, H] = ASPECTS[demo.aspect ?? '9:16']
  const notes = [], shots = [], tags = [], captions = [], voices = [], marks = [], heads = []
  const F = FORMATS[demo.format] ?? FORMATS.story
  // 混剪按音乐强拍切：场景交界吸到最近的强拍（±0.7 秒内，靠改最后一个镜头的出点）
  const lib0 = readJSON(join(ROOT, 'assets', 'music', 'library.json'))
  const track = demo.music === 'none' ? null : lib0.tracks.find((x) => x.id === (demo.music ?? F.music)) ?? null
  const downs = F.beat && track ? track.downbeats : []
  const accent = demo.accent ?? '#ff7a3d'
  let t = 0              // 画面时钟（帧）
  let voiceEnd = 0       // 上一句旁白结束（帧）
  let impact = 0
  const counters = {}
  const scenes = demo.scenes
  scenes.forEach((sc, si) => {
    const scFrom = t
    const sayQ = []      // 本场景的旁白：[{text, at(帧)}]
    if (sc.say) sayQ.push({ text: sc.say, at: scFrom + S(0.35) })
    sc.shots.forEach((sh0, ki) => {
      const rec = recs[sh0.rec]
      let sh = sh0
      if (downs.length && ki === sc.shots.length - 1 && si < scenes.length - 1) {
        const est = t + S(pieces(sh).at(-1).o1)
        const near = downs.map((d) => S(d)).filter((d) => Math.abs(d - est) <= S(0.7)).sort((x, y) => Math.abs(x - est) - Math.abs(y - est))[0]
        if (near != null) { const to = round(+sh.to + (near - est) / FPS, 3); if (to <= rec.duration - 0.05 && to - +sh.from >= 1) sh = { ...sh, to } }
        else notes.push(`△ ${sc.id}: 场景结尾 ${(est / FPS).toFixed(1)}s 附近 0.7 秒内没有强拍，没卡上`)
      }
      const L = layout(W, H, (rec.screen[2] * rec.width) / (rec.screen[3] * rec.height), { look: sh.look ?? 'device', head: HEAD_FORMATS.has(demo.format) })
      const zmax = UPSCALE * rec.screen[2] * rec.width / L.dev.w
      // 旁白比画面长：先放慢最后一段（不低于 0.85x 不明显），不够就把镜头往后延（录屏里还有画面时）
      const ps = pieces(sh)
      // 片尾：最后一个镜头末尾定格 END 秒，给片尾字（旁白读完之后才出现）
      if (demo.end && si === scenes.length - 1 && ki === sc.shots.length - 1) {
        const l = ps[ps.length - 1]
        ps.push({ kind: 'hold', t: l.kind === 'hold' ? l.t : l.b, len: END, o: l.o1, o1: round(l.o1 + END, 4) })
      }
      const from = t, dur = S(ps[ps.length - 1].o1)
      if (sh.say) sayQ.push({ text: sh.say, at: from + S(0.2) })
      const baked = bakeShot(rec, dir, { ...sh, from: sh.from, to: sh.to }, withPad(ps, rec))
      const cam = [{ f: 0, x: W / 2, y: H / 2, z: 1, e: 'hold' }]
      const fx = []
      const of = (src) => S(srcToOut(ps, src))   // 源时刻 → 镜头内帧
      const camAt = (b, z0) => {
        const r = devBox(L, b)
        let z = z0 ?? clamp(Math.min(W * 0.84 / r.w, H * 0.62 / r.h), 1.15, zmax)
        z = Math.min(z, zmax)
        const cx = r.x + r.w / 2, cy = r.y + r.h / 2
        const fit = (c, d0, d1, view) => { const A = d0 + view / 2, B = d1 - view / 2; return clamp(c, Math.min(A, B), Math.max(A, B)) }
        return { x: round(fit(cx, L.dev.x, L.dev.x + L.dev.w, W / z), 1), y: round(fit(cy, L.dev.y, L.dev.y + L.dev.h, H / z), 1), z: round(z, 3) }
      }
      const home = { x: W / 2, y: H / 2, z: 1 }
      const key = (f, st, e) => {
        const last = cam[cam.length - 1]
        if (f <= last.f) f = last.f + 1
        cam.push({ f, ...st, e })
      }
      const boxOf = (m, at) => {
        if (Array.isArray(m.box)) return m.box
        const b = findText(rec, at, m.text)
        if (!b) return null
        const px = 0.03, py = 0.012
        return [b[0] - px, b[1] - py, b[2] + 2 * px, b[3] + 2 * py]
      }
      const moves = [...(sh.moves ?? [])].sort((x, y) => (x.at ?? sh.from) - (y.at ?? sh.from))
      for (const [mi, m] of moves.entries()) {
        const at = +(m.at ?? sh.from)
        const f0 = of(at)
        const next = moves.slice(mi + 1).find((x) => ['push', 'tour', 'follow', 'crash'].includes(x.type))
        const nextF = next ? of(+next.at) - 4 : dur
        counters[m.type] = (counters[m.type] ?? 0) + 1
        if (m.type === 'push') {
          const b = boxOf(m, at), st = camAt(b, m.zoom)
          const hold = m.hold ? S(m.hold) : Math.min(nextF - f0 - 22, S(2.4))
          key(f0, cam[cam.length - 1], 'hold'); key(f0 + 22, st, 'fly')
          if (!m.stay) { key(f0 + 22 + Math.max(S(1), hold), st, 'hold'); key(f0 + 22 + Math.max(S(1), hold) + 24, home, 'smooth') }
          if (m.label) fx.push({ type: 'label', from: f0 + 22, to: f0 + 22 + Math.max(S(1), hold), box: b, text: m.label })
        } else if (m.type === 'tour') {
          let f = f0; key(f, cam[cam.length - 1], 'hold')
          for (const s of m.stops) {
            const b = boxOf(s, at), st = camAt(b, s.zoom ?? m.zoom)
            key(f + 22, st, 'fly'); f += 22 + S(s.hold ?? 1.1); key(f, st, 'hold')
            if (s.label) fx.push({ type: 'label', from: f - S(s.hold ?? 1.1), to: f, box: b, text: s.label })
          }
          if (!m.stay) key(f + 24, home, 'smooth')
        } else if (m.type === 'follow') {
          const z = Math.min(m.zoom ?? 1.35, zmax)
          const t1 = +m.to, keys = []
          let last = null
          for (let src = at; src <= t1; src += 0.2) {
            const i = Math.round(src / rec.step)
            const bs = rec.boxes.slice(Math.max(0, i - 2), i + 3).filter((b) => b && b[2] * b[3] < 0.45)
            if (bs.length) { const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])); last = [x0, y0, Math.max(...bs.map((b) => b[0] + b[2])) - x0, Math.max(...bs.map((b) => b[1] + b[3])) - y0].map((v) => clamp(v, 0, 1)) }
            if (last) keys.push({ f: of(src), ...camAt(toScreenBox(rec, last), z) })
          }
          // 双向平滑 + 死区（位移 <5% 画幅不跟）
          const sm = keys.map((k, i) => { const w = keys.slice(Math.max(0, i - 3), i + 4); return { f: k.f, x: avg(w, 'x'), y: avg(w, 'y'), z } })
          key(f0, cam[cam.length - 1], 'hold')
          let prev = null
          for (const k of sm) { if (prev && Math.hypot(k.x - prev.x, k.y - prev.y) < W * 0.05) continue; key(Math.max(k.f, f0 + 20), { x: round(k.x, 1), y: round(k.y, 1), z }, 'fly'); prev = k }
          if (!m.stay) key(of(t1) + 24, home, 'smooth')
        } else if (m.type === 'crash') {
          const b = boxOf(m, at), st = camAt(b, m.zoom ?? zmax)
          const cur = cam[cam.length - 1]
          key(f0 - 6, cur, 'hold'); key(f0, { ...cur, z: round(cur.z * 0.965, 3) }, 'smooth'); key(f0 + 6, st, 'crash')
          key(f0 + 6 + S(m.hold ?? 1.6), st, 'hold'); key(f0 + 6 + S(m.hold ?? 1.6) + 18, home, 'smooth')
          impact++
          if (m.label) fx.push({ type: 'label', from: f0 + 6, to: f0 + 6 + S(m.hold ?? 1.6), box: b, text: m.label })
        } else if (m.type === 'spot' || m.type === 'magnify') {
          const b = boxOf(m, at)
          const mag = m.type === 'magnify' ? Math.min(m.zoom ?? 1.8, UPSCALE * rec.screen[2] * rec.width / L.dev.w) : 1
          fx.push({ type: m.type, from: f0, to: f0 + S(m.len ?? 2.2), box: b, zoom: round(mag, 3), label: m.label ?? '' })
        } else if (m.type === 'freeze') {
          const b = m.text || m.box ? boxOf(m, at) : null
          fx.push({ type: 'freeze', from: f0, to: f0 + S(m.len ?? 1.8), box: b, label: m.label ?? '' })
        } else if (m.type === 'tap') {
          let p
          if (m.x != null) p = [m.x, m.y]
          else { const b = findText(rec, at - 0.4, m.text); p = [b[0] + b[2] / 2, b[1] + b[3] / 2] }
          fx.push({ type: 'tap', from: f0 - 3, to: f0 + 18, x: round(p[0], 4), y: round(p[1], 4) })
        }
      }
      if (cam[cam.length - 1].f < dur) key(dur, cam[cam.length - 1], 'hold')
      const look = sh.look ?? 'device'
      shots.push({ id: `${sc.id ?? `s${si + 1}`}.${ki + 1}`, scene: si, from, dur, fg: baked.fg, bg: baked.bg, pad: S(PAD), size: baked.size, layout: L, look, cam, fx,
        still: look === 'card' || look === 'tilt' ? '0'.repeat(dur) : stillFrames(rec, ps, dur, cam, fx) })
      t += dur
    })
    // 旁白排队：不重叠；本场景画面不够长就提示
    for (const q of sayQ) {
      const at = Math.max(q.at, voiceEnd + S(0.25))
      const v = voice ? tts(q.text, join(dir, 'voice')) : { path: null, duration: Array.from(q.text).length / 4.6 }
      const vf = S(v.duration)
      if (v.path) voices.push({ path: v.path, at: at / FPS })
      const clock = charClock(q.text)
      const maxC = Math.max(8, Math.floor(shots[shots.length - 1].layout.subs.w / shots[shots.length - 1].layout.subs.size) - 4)  // splitSubs 可能超出 3 字
      for (const c of splitSubs(q.text, maxC)) captions.push({ from: at + Math.round(clock.at(c.a) * vf), to: at + Math.round(clock.at(c.b) * vf) + 4, text: c.text })
      voiceEnd = at + vf
    }
    const sceneEnd = demo.end && si === scenes.length - 1 ? t - S(END) : t
    if (voiceEnd > sceneEnd + S(0.2)) notes.push(`✗ ${sc.id ?? si + 1}: 旁白读完要到 ${(voiceEnd / FPS).toFixed(1)}s，画面只到 ${(sceneEnd / FPS).toFixed(1)}s。加长镜头（to 往后）或删短旁白`)
    if (F.story || sc.tag) tags.push({ from: scFrom, to: t, time: sc.time ?? '', place: sc.place ?? '', text: sc.tag ?? '' })
    if (sc.head) heads.push({ from: scFrom, to: t, text: sc.head })
    marks.push({ from: scFrom, transition: si === 0 ? 'cut' : (sc.transition ?? 'blur') })
  })
  return finish({ demo, W, H, accent, shots, tags, captions, voices, marks, notes, total: t, impact, dir, heads, track })
}

const avg = (a, k) => a.reduce((s, x) => s + x[k], 0) / a.length
/** 录屏坐标框 → 有效区坐标框。 */
function toScreenBox(rec, b) { const [sx, sy, sw, sh] = rec.screen; return [(b[0] - sx) / sw, (b[1] - sy) / sh, b[2] / sw, b[3] / sh] }

/** 烘焙用的时间片：前后各多 PAD 秒（源不够就定格补齐），渲染时用 trimBefore 跳过前面的 PAD。 */
function withPad(ps, rec) {
  const a = ps[0].kind === 'hold' ? ps[0].t : ps[0].a, l = ps[ps.length - 1], b = l.kind === 'hold' ? l.t : l.b
  const pre = Math.min(PAD, a), post = Math.min(PAD, rec.duration - 0.05 - b)
  const out = []
  if (pre < PAD) out.push({ kind: 'hold', t: a, len: round(PAD - pre, 3) })
  if (pre > 0.02) out.push({ kind: 'play', a: a - pre, b: a, speed: 1 })
  out.push(...ps)
  if (post > 0.02) out.push({ kind: 'play', a: b, b: b + post, speed: 1 })
  out.push({ kind: 'hold', t: b + Math.max(0, post), len: round(PAD - Math.max(0, post) + 0.2, 3) })
  return out
}

/** 镜头里每帧是不是"死画面"：录屏、相机、标注在之前 1.3 秒内都没有任何变化（变化之后留 1.3 秒给观众读，不算死）。返回标记串（'1' 死）。 */
const READ = 40
function stillFrames(rec, ps, dur, cam, fx) {
  const out = []
  let alive = -1e9
  for (let f = 0; f < dur; f++) {
    const s = outToSrc(ps, f / FPS)
    const i = Math.round(s.t / rec.step)
    const mv = s.hold ? 0 : Math.max(...[i - 1, i, i + 1].map((k) => rec.motion[k] ?? 0)) * Math.max(1, s.speed)
    const k = cam.findIndex((c) => c.f > f)
    const moving = k > 0 && (cam[k].x !== cam[k - 1].x || cam[k].y !== cam[k - 1].y || cam[k].z !== cam[k - 1].z)
    const entering = fx.some((x) => f >= x.from && f < x.from + 20)
    if (mv >= 0.35 || moving || entering) alive = f
    out.push(f - alive > READ ? '1' : '0')
  }
  return out.join('')
}

function finish({ demo, W, H, accent, shots, tags, captions, voices, marks, notes, total, impact, dir, heads, track }) {
  // 转场：场景交界用场景的 transition，场景内镜头之间默认 blur（短）
  for (let i = 1; i < shots.length; i++) {
    const m = marks.find((x) => x.from === shots[i].from)
    const kind = m ? m.transition : (demo.scenes[shots[i].scene].shots.find((_, k) => `${shots[i].id}`.endsWith(`.${k + 1}`))?.transition ?? 'blur')
    const n = Math.min(TRANS[kind] ?? 0, shots[i - 1].pad, shots[i].pad)
    shots[i].tin = { kind, frames: n }
    if (kind === 'flash') impact++
  }
  if (shots.length) shots[0].tin = { kind: 'rise', frames: 26 }
  if (impact > 3) notes.push(`✗ 全画面冲击（crash + flash）共 ${impact} 次，上限 3`)
  // 静止度：连续静止 >2 秒提醒，全片静止占比 >35% 不通过
  const all = shots.map((s) => s.still).join('')
  const runs = []
  let k = 0
  for (const s of shots) {
    for (const m of s.still.matchAll(/1+/g)) if (m[0].length > S(1.2)) runs.push({ shot: s.id, at: round((s.from + m.index) / FPS, 1), len: round(m[0].length / FPS, 1) })
    k += s.dur
  }
  const share = all.length ? [...all].filter((c) => c === '1').length / all.length : 0
  for (const r of runs) notes.push(`△ ${r.shot}: ${r.at}s 起有 ${r.len}s 死画面（读完之后录屏、相机、标注都没再动）。剪短、加运镜，或换一段有操作的录屏`)
  if (share > 0.15) notes.push(`✗ 全片 ${Math.round(share * 100)}% 的帧是死画面（上限 15%）。挑有操作的片段，静止段剪短或快进`)
  for (let i = 0; i + 1 < captions.length; i++) captions[i].to = Math.min(captions[i].to, captions[i + 1].from)
  const music = track
  const endDur = demo.end ? S(END) : 0
  if (music && !demo.end) notes.push(`✗ 用了音乐（${music.title}，CC BY 4.0）但没有 end：片尾不会出现署名，成片会违约。在 demo.json 里加 end（片尾会自动带曲名、作者与许可链接），或把 music 设成 "none"`)
  const timeline = { comp: 'demo', fps: FPS, width: W, height: H, frames: total, accent, title: demo.title ?? '', sub: demo.sub ?? '',
    end: demo.end ? { from: total - endDur, title: demo.end.title ?? '', sub: demo.end.sub ?? '' } : null,
    credit: musicCredit(music),
    format: demo.format ?? 'story', shots: shots.map(({ still, ...s }) => s), tags, heads, captions }
  timeline.audio = mixTalk(dir, { voices, music, total: total / FPS, musicVol: voices.length ? 0.32 : 0.75 })
  return { timeline, seconds: round(total / FPS, 1), notes, stillShare: round(share, 3), runs }
}
