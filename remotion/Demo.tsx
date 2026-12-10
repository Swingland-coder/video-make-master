// 场景演示合成：录屏原片动态播放（设备居前）+ 同一录屏的动态虚化背景 + 运镜 + 点击/聚焦/放大镜/定格/标注 + 场景标签 + 旁白字幕 + 转场。
import React from 'react'
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, useCurrentFrame, interpolate, Easing } from 'remotion'
import { FONT, tw, mix, clamp01 } from './kit'

type Box = { x: number; y: number; w: number; h: number }
type Key = { f: number; x: number; y: number; z: number; e: string }
type Fx = { type: string; from: number; to: number; box?: number[] | null; zoom?: number; label?: string; text?: string; x?: number; y?: number }
type Lay = { mode: string; dev: Box; tag: Box & { align: string }; head?: Box & { align: string; size: number }; subs: Box & { align: string; size: number } }
type Shot = { id: string; scene: number; from: number; dur: number; fg: string; bg: string; pad: number; size: number[]; layout: Lay; look?: string; cam: Key[]; fx: Fx[]; tin?: { kind: string; frames: number } }
export type DemoTimeline = { comp: 'demo'; fps: number; width: number; height: number; frames: number; accent: string; title: string; sub: string
  end: { from: number; title: string; sub: string } | null; credit: string; shots: Shot[]; tags: { from: number; to: number; time: string; place: string; text: string }[]
  heads?: { from: number; to: number; text: string }[]; format?: string
  captions: { from: number; to: number; text: string }[]; audio?: string | null }

// 缓动：飞行 bezier(0.55,0,0.18,1)，回位 smooth，急推 ease-in
const EASE: Record<string, (t: number) => number> = {
  fly: Easing.bezier(0.55, 0, 0.18, 1), smooth: Easing.bezier(0.65, 0, 0.35, 1), crash: Easing.bezier(0.6, 0, 0.9, 0.4), hold: (t) => t,
}
const snappy = Easing.bezier(0.16, 1, 0.3, 1)

/** 相机在镜头内第 f 帧的状态。 */
export function camAt(cam: Key[], f: number) {
  if (f <= cam[0].f) return cam[0]
  for (let i = 1; i < cam.length; i++) {
    const a = cam[i - 1], b = cam[i]
    if (f <= b.f) {
      const t = (EASE[b.e] ?? EASE.smooth)(clamp01((f - a.f) / Math.max(1, b.f - a.f)))
      // 缩放按对数插值，位置跟着缩放走（视觉上匀称）
      return { f, x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), z: Math.exp(mix(Math.log(a.z), Math.log(b.z), t)), e: b.e }
    }
  }
  return cam[cam.length - 1]
}

const bx = (L: Lay, b: number[]) => ({ x: L.dev.x + b[0] * L.dev.w, y: L.dev.y + b[1] * L.dev.h, w: b[2] * L.dev.w, h: b[3] * L.dev.h })

/** 点击：双圈涟漪（起点差 3f，各 10f，3px 描边 + 辉光），对准界面响应前 3 帧。 */
const Tap: React.FC<{ fx: Fx; L: Lay; f: number; accent: string; z: number }> = ({ fx, L, f, accent, z }) => {
  const x = L.dev.x + (fx.x ?? 0.5) * L.dev.w, y = L.dev.y + (fx.y ?? 0.5) * L.dev.h
  const ring = (d: number, r1: number) => {
    const p = clamp01((f - fx.from - d) / 12)
    if (p <= 0 || p >= 1) return null
    const r = mix(14, r1, Easing.out(Easing.cubic)(p)) / z
    return <div style={{ position: 'absolute', left: x - r, top: y - r, width: 2 * r, height: 2 * r, borderRadius: '50%', border: `${3 / z}px solid ${accent}`, boxShadow: `0 0 ${24 / z}px ${accent}`, opacity: 1 - p }} />
  }
  const dot = clamp01(1 - Math.abs(f - fx.from - 3) / 5)
  return <>{ring(0, 56)}{ring(3, 82)}{dot > 0 ? <div style={{ position: 'absolute', left: x - 18 / z, top: y - 18 / z, width: 36 / z, height: 36 / z, borderRadius: '50%', background: 'rgba(255,255,255,.55)', opacity: dot }} /> : null}</>
}

/** 标注：贴着目标框的短标签（上方放不下放下方），框四角咬合。尺寸按相机缩放反算，屏幕上字号恒定。 */
const Label: React.FC<{ fx: Fx; L: Lay; f: number; accent: string; z: number; W: number }> = ({ fx, L, f, accent, z, W }) => {
  if (!fx.box || !(fx.label || fx.text)) return null
  const r = bx(L, fx.box), p = tw(f, fx.from, 12, snappy), out = 1 - tw(f, fx.to - 8, 8)
  const size = Math.max(40, W * 0.036) / z
  const above = r.y - size * 2 > L.dev.y + 8
  const k = 1 / z
  return (
    <div style={{ opacity: p * out }}>
      <Corners r={r} p={p} color={accent} k={k} />
      <div style={{ position: 'absolute', left: r.x + r.w / 2, top: above ? r.y - 14 * k : r.y + r.h + 14 * k, transform: `translate(-50%, ${above ? '-100%' : '0'}) translateY(${(1 - p) * 12 * k}px)`,
        background: accent, color: '#fff', fontFamily: FONT, fontWeight: 800, fontSize: size, lineHeight: 1.2, padding: `${size * 0.22}px ${size * 0.45}px`, borderRadius: size * 0.3, whiteSpace: 'nowrap', boxShadow: `0 ${8 * k}px ${24 * k}px rgba(0,0,0,.25)` }}>
        {fx.label ?? fx.text}
      </div>
    </div>
  )
}
const Corners: React.FC<{ r: Box; p: number; color: string; k: number }> = ({ r, p, color, k }) => {
  const g = (1 - p) * 40 * k, arm = mix(40, 26, p) * k, th = 3.5 * k
  const c = (x: number, y: number, sx: number, sy: number, i: number) => (
    <div key={i} style={{ position: 'absolute', left: x + sx * g - (sx > 0 ? 0 : arm), top: y + sy * g - (sy > 0 ? 0 : arm), width: arm, height: arm,
      borderLeft: sx > 0 ? `${th}px solid ${color}` : 'none', borderRight: sx < 0 ? `${th}px solid ${color}` : 'none', borderTop: sy > 0 ? `${th}px solid ${color}` : 'none', borderBottom: sy < 0 ? `${th}px solid ${color}` : 'none' }} />
  )
  const m = 6 * k
  return <>{c(r.x - m, r.y - m, 1, 1, 0)}{c(r.x + r.w + m, r.y - m, -1, 1, 1)}{c(r.x - m, r.y + r.h + m, 1, -1, 2)}{c(r.x + r.w + m, r.y + r.h + m, -1, -1, 3)}</>
}

/** 聚焦：目标框外压暗 + 轻虚化（四块 backdrop-filter），框边发丝光。主阅读区不加 blur。 */
const Spot: React.FC<{ fx: Fx; L: Lay; f: number; z: number }> = ({ fx, L, f, z }) => {
  if (!fx.box) return null
  const r = bx(L, fx.box), d = L.dev
  const p = tw(f, fx.from, 14) * (1 - tw(f, fx.to - 10, 10))
  const st = (x: number, y: number, w: number, h: number): React.CSSProperties => ({ position: 'absolute', left: x, top: y, width: Math.max(0, w), height: Math.max(0, h), background: `rgba(10,12,16,${0.34 * p})`, backdropFilter: `blur(${4 * p}px)` })
  return (
    <>
      <div style={st(d.x, d.y, d.w, r.y - d.y)} />
      <div style={st(d.x, r.y + r.h, d.w, d.y + d.h - r.y - r.h)} />
      <div style={st(d.x, r.y, r.x - d.x, r.h)} />
      <div style={st(r.x + r.w, r.y, d.x + d.w - r.x - r.w, r.h)} />
      <div style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, borderRadius: 10 / z, boxShadow: `0 0 0 ${1.5 / z}px rgba(255,255,255,${0.8 * p})` }} />
    </>
  )
}

/** 放大镜：圆形透镜里是同一段录屏的放大副本（同一时钟），透镜悬在目标旁边。 */
const Magnify: React.FC<{ fx: Fx; L: Lay; f: number; z: number; src: string; trim: number; W: number; H: number; cx0: number; cy0: number }> = ({ fx, L, f, z, src, trim, W, H, cx0, cy0 }) => {
  if (!fx.box) return null
  const r = bx(L, fx.box), d = L.dev, k = fx.zoom ?? 1.8
  const D = Math.min(W * 0.42, d.w * 0.8) / z
  const p = tw(f, fx.from, 15, snappy), out = 1 - tw(f, fx.to - 10, 10)
  const vx0 = Math.max(d.x, cx0 - W / 2 / z), vx1 = Math.min(d.x + d.w, cx0 + W / 2 / z)
  const vy0 = Math.max(d.y, cy0 - H / 2 / z), vy1 = Math.min(d.y + d.h, cy0 + H / 2 / z)
  const cx = clampN(r.x + r.w / 2, vx0 + D / 2 + 60 / z, vx1 - D / 2 - 60 / z)
  const below = r.y + r.h + D * 1.1 < vy1, cy = below ? r.y + r.h + D * 0.6 : r.y - D * 0.6
  const tx = r.x + r.w / 2, ty = r.y + r.h / 2
  return (
    <div style={{ position: 'absolute', left: cx - D / 2, top: cy - D / 2, width: D, height: D, borderRadius: '50%', overflow: 'hidden', opacity: p * out,
      transform: `scale(${mix(0.6, 1, p)})`, border: `${4 / z}px solid #fff`, boxShadow: `0 ${16 / z}px ${48 / z}px rgba(0,0,0,.35)` }}>
      <div style={{ position: 'absolute', left: D / 2 - (tx - d.x) * k, top: D / 2 - (ty - d.y) * k, width: d.w * k, height: d.h * k }}>
        <OffthreadVideo src={src} trimBefore={trim} muted style={{ width: '100%', height: '100%' }} />
      </div>
    </div>
  )
}
const clampN = (v: number, a: number, b: number) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), v))

/** 定格信号：快门白闪 3f + 取景四角；没有这个，观众分不清定格和卡顿。 */
const Freeze: React.FC<{ fx: Fx; L: Lay; f: number; accent: string; z: number; W: number }> = ({ fx, L, f, accent, z, W }) => {
  const flash = clamp01(1 - (f - fx.from) / 3) * (f >= fx.from ? 1 : 0)
  const d = L.dev, p = tw(f, fx.from, 10, snappy) * (1 - tw(f, fx.to - 6, 6))
  return (
    <>
      <div style={{ position: 'absolute', left: d.x, top: d.y, width: d.w, height: d.h, background: '#fff', opacity: 0.75 * flash }} />
      <Corners r={{ x: d.x + 24 / z, y: d.y + 24 / z, w: d.w - 48 / z, h: d.h - 48 / z }} p={p} color="#fff" k={1 / z} />
      {fx.box ? <Label fx={{ ...fx, from: fx.from + 4 }} L={L} f={f} accent={accent} z={z} W={W} /> : null}
    </>
  )
}

/** 转场：新镜头进场方式（旧镜头在下面继续播放尾巴）。返回新镜头的样式。 */
function enter(kind: string, f: number, n: number, W: number, H: number): React.CSSProperties {
  if (!n || f >= n) return {}
  const t = f / n
  if (kind === 'blur') return { opacity: Easing.inOut(Easing.quad)(t), filter: `blur(${(1 - t) * 26}px)` }
  if (kind === 'whip') { const e = Easing.bezier(0.3, 0, 0.1, 1)(t); return { transform: `translateX(${(1 - e) * W}px)`, filter: `blur(${Math.sin(Math.PI * Math.min(1, t * 1.4)) * 40}px)` } }
  if (kind === 'zoom') { const e = Easing.bezier(0.7, 0, 0.3, 1)(t); return { transform: `scale(${mix(1.35, 1, e)})`, opacity: clamp01(t * 1.8 - 0.2), filter: `blur(${(1 - e) * 18}px)` } }
  if (kind === 'push') { const e = Easing.bezier(0.16, 1, 0.3, 1)(t); return { transform: `translateY(${(1 - e) * H}px)`, boxShadow: '0 -40px 56px rgba(0,0,0,.35)' } }
  if (kind === 'flash') return { opacity: t < 0.5 ? 0 : 1 }
  if (kind === 'rise') { const e = snappy(t); return { transform: `translateY(${(1 - e) * 90}px)`, opacity: clamp01(t * 1.6) } }
  return {}
}
/** 旧镜头在下一镜头进场期间的样子。 */
function leave(kind: string, f: number, n: number, W: number, H: number): React.CSSProperties {
  const t = clamp01(f / Math.max(1, n))
  if (kind === 'whip') { const e = Easing.bezier(0.3, 0, 0.1, 1)(t); return { transform: `translateX(${-e * W}px)`, filter: `blur(${Math.sin(Math.PI * Math.min(1, t * 1.4)) * 40}px)` } }
  if (kind === 'zoom') { const e = Easing.bezier(0.7, 0, 0.3, 1)(t); return { transform: `scale(${mix(1, 2.2, e)})`, filter: `blur(${e * 22}px)` } }
  if (kind === 'push') { const e = Easing.bezier(0.16, 1, 0.3, 1)(t); return { transform: `translateY(${-e * H * 0.3}px)`, filter: `brightness(${1 - 0.4 * e})` } }
  return {}
}

/** 一个镜头：背景（同段录屏虚化，慢漂 + 0.35 视差）→ 舞台（设备 + 标注，跟相机）。f 为镜头内帧（可为负，转场重叠）。 */
const ShotView: React.FC<{ s: Shot; base: string; accent: string; W: number; H: number; lead: number; next?: Shot }> = ({ s, base, accent, W, H, lead, next }) => {
  const g = useCurrentFrame(), f = g - lead
  const L = s.layout, c = camAt(s.cam, f)
  const trim = s.pad - lead
  const stage = `translate(${W / 2}px, ${H / 2}px) scale(${c.z}) translate(${-c.x}px, ${-c.y}px)`
  const bgK = 1.18 + 0.06 * (f / Math.max(1, s.dur)) + 0.35 * (c.z - 1)
  const bgX = -(c.x - W / 2) * 0.35, bgY = -(c.y - H / 2) * 0.35
  const look = s.look ?? 'device'
  const R = look === 'full' ? 0 : L.dev.w * 0.055
  // tilt：设备斜放，镜头内缓慢转正一点（有景深的运动感）
  const tp = clamp01(f / Math.max(1, s.dur))
  const tilt = look === 'tilt' ? `perspective(${W * 2.2}px) rotateY(${mix(-18, -9, tp)}deg) rotateX(${mix(8, 4, tp)}deg) rotateZ(${mix(2, 0.5, tp)}deg)` : ''
  const tin = s.tin ?? { kind: 'cut', frames: 0 }
  const out = next?.tin && f > s.dur - (next.tin.frames ?? 0) ? leave(next.tin.kind, f - (s.dur - next.tin.frames), next.tin.frames, W, H) : {}
  const t0 = -lead  // 叠化类转场：新镜头从 -lead 帧起和旧镜头重叠；rise 不重叠
  const inn = f - t0 < tin.frames ? enter(tin.kind, f - t0, tin.frames, W, H) : {}
  const fx = s.fx.filter((x) => f >= x.from - 1 && f <= x.to + 1)
  const frozen = fx.find((x) => x.type === 'freeze')
  return (
    <AbsoluteFill style={{ overflow: 'hidden', ...inn, ...out }}>
      <AbsoluteFill style={{ background: '#111' }}>
        {look === 'full' ? null : <OffthreadVideo src={base + s.bg} trimBefore={trim} muted style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, objectFit: 'cover',
          transform: `translate(${bgX}px, ${bgY}px) scale(${bgK})`, filter: `blur(${look === 'card' ? 26 : 14}px) saturate(1.15)` }} />}
        <AbsoluteFill style={{ background: `rgba(0,0,0,${look === 'card' ? 0.38 : 0.12})` }} />
      </AbsoluteFill>
      <AbsoluteFill style={{ transform: stage, transformOrigin: '0 0' }}>
        {look === 'card' ? null : <div style={{ position: 'absolute', left: L.dev.x, top: L.dev.y, width: L.dev.w, height: L.dev.h, borderRadius: R, overflow: 'hidden', background: '#000',
          transform: tilt, transformOrigin: '50% 50%',
          boxShadow: look === 'full' ? 'none' : look === 'tilt' ? '40px 50px 90px -10px rgba(0,0,0,.55), 0 4px 10px rgba(0,0,0,.25)' : '0 4px 10px rgba(0,0,0,.25), 0 40px 80px -20px rgba(0,0,0,.45), 0 90px 140px -40px rgba(0,0,0,.5)' }}>
          <OffthreadVideo src={base + s.fg} trimBefore={trim} muted style={{ width: '100%', height: '100%' }} />
        </div>}
        {fx.map((x, i) => x.type === 'tap' ? <Tap key={i} fx={x} L={L} f={f} accent={accent} z={c.z} />
          : x.type === 'label' ? <Label key={i} fx={x} L={L} f={f} accent={accent} z={c.z} W={W} />
          : x.type === 'spot' ? <React.Fragment key={i}><Spot fx={x} L={L} f={f} z={c.z} />{x.label ? <Label fx={x} L={L} f={f} accent={accent} z={c.z} W={W} /> : null}</React.Fragment>
          : x.type === 'magnify' ? <Magnify key={i} fx={x} L={L} f={f} z={c.z} src={base + s.fg} trim={trim} W={W} H={H} cx0={c.x} cy0={c.y} />
          : x.type === 'freeze' ? <Freeze key={i} fx={x} L={L} f={f} accent={accent} z={c.z} W={W} /> : null)}
      </AbsoluteFill>

    </AbsoluteFill>
  )
}

/** 场景标签：时间大字 + 地点，blur-slide 入场（y 0.38em + blur 18→0），场景结束前淡出。 */
const Tag: React.FC<{ t: DemoTimeline['tags'][0]; L: Lay; accent: string; W: number }> = ({ t, L, accent, W }) => {
  const f = useCurrentFrame()
  const size = Math.max(48, W * 0.05)
  const seg = (k: number) => { const p = tw(f, 6 + k * 4, 22, snappy); return { opacity: p, transform: `translateY(${(1 - p) * 0.38}em)`, filter: `blur(${(1 - p) * 18}px)`, display: 'inline-block' } }
  const life = Math.min(t.to - t.from, 96)
  const out = (1 - tw(f, life - 12, 12)) * tw(f, 4, 14)
  const words = t.text ? [t.text] : [t.time, t.place].filter(Boolean)
  return (
    <div style={{ position: 'absolute', left: L.tag.x, top: L.tag.y, width: L.tag.w, textAlign: L.tag.align as any, fontFamily: FONT, color: '#fff', opacity: out }}>
      <span style={{ display: 'inline-block', background: 'rgba(12,14,18,.55)', padding: `${size * 0.14}px ${size * 0.42}px`, borderRadius: size * 0.6, textShadow: '0 1px 6px rgba(0,0,0,.3)' }}>
      {words.map((w, i) => (
        <span key={i} style={{ ...seg(i), fontSize: i === 0 ? size : size * 0.62, fontWeight: i === 0 ? 800 : 600, marginRight: i === words.length - 1 ? 0 : size * 0.3, letterSpacing: i === 0 ? '0.02em' : 0, color: i === 0 ? '#fff' : 'rgba(255,255,255,.9)' }}>
          {i === 0 && !t.text ? <span style={{ display: 'inline-block', width: size * 0.16, height: size * 0.16, borderRadius: '50%', background: accent, marginRight: size * 0.22, verticalAlign: 'middle' }} /> : null}{w}
        </span>
      ))}
      </span>
    </div>
  )
}

/** 大标题（混剪 / 痛点 / 教程 / 口碑）：逐字 blur-slide 入场，accent 色块打底；card 画面居中放大。 */
const Head: React.FC<{ text: string; L: Lay; dur: number; accent: string; card: boolean; W: number; H: number }> = ({ text, L, dur, accent, card, W, H }) => {
  const f = useCurrentFrame()
  const hd = L.head ?? { x: L.tag.x, y: L.tag.y, w: L.tag.w, align: L.tag.align, size: L.subs.size * 1.4 }
  const chars = Array.from(text)
  // 一行放下：字号按字数收（≤9 字一行，再长两行）
  const per = chars.length <= 9 ? chars.length : Math.ceil(chars.length / 2)
  const size = Math.min(card ? Math.min(W * 0.12, hd.size * 1.6) : hd.size, (card ? W * 0.84 : hd.w) / (per * 1.04 + 0.7))
  const out = 1 - tw(f, dur - 8, 8)
  const bar = tw(f, 0, 14, snappy)
  const box: React.CSSProperties = card
    ? { position: 'absolute', left: W * 0.08, width: W * 0.84, top: H * 0.5 - size, textAlign: 'center' }
    : { position: 'absolute', left: hd.x, top: hd.y, width: hd.w, textAlign: hd.align as any }
  return (
    <div style={{ ...box, fontFamily: FONT, opacity: out }}>
      <span style={{ display: 'inline-block', position: 'relative', padding: `${size * 0.1}px ${size * 0.3}px`, lineHeight: 1.2 }}>
        <span style={{ position: 'absolute', inset: 0, background: accent, borderRadius: size * 0.16, transform: `scaleX(${bar})`, transformOrigin: hd.align === 'left' && !card ? '0 50%' : '50% 50%' }} />
        {chars.map((c, i) => { const p = tw(f, 4 + i * 1.5, 16, snappy); return (
          <span key={i} style={{ position: 'relative', display: 'inline-block', fontSize: size, fontWeight: 900, color: '#fff', letterSpacing: '0.02em',
            opacity: p, transform: `translateY(${(1 - p) * 0.4}em)`, filter: `blur(${(1 - p) * 14}px)`, whiteSpace: 'pre' }}>{c}</span>) })}
      </span>
    </div>
  )
}

const Caption: React.FC<{ text: string; L: Lay; dur: number }> = ({ text, L, dur }) => {
  const f = useCurrentFrame()
  const p = tw(f, 0, 6), out = 1 - tw(f, dur - 4, 4)
  const S = L.subs
  return (
    <div style={{ position: 'absolute', left: S.x, top: S.y, width: S.w, textAlign: S.align as any, opacity: p * out }}>
      <span style={{ fontFamily: FONT, fontSize: S.size, fontWeight: 700, color: '#fff', lineHeight: 1.35, background: 'rgba(12,14,18,.55)', padding: `${S.size * 0.12}px ${S.size * 0.36}px`,
        borderRadius: S.size * 0.22, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' as any }}>{text}</span>
    </div>
  )
}

export const Demo: React.FC<{ timeline: DemoTimeline; base: string }> = ({ timeline: tl, base }) => {
  const W = tl.width, H = tl.height
  const L0 = tl.shots[0]?.layout
  return (
    <AbsoluteFill style={{ background: '#111' }}>
      {tl.shots.map((s, i) => {
        const lead = s.tin?.kind === 'rise' ? 0 : s.tin?.frames ?? 0, next = tl.shots[i + 1], tail = 0
        return <Sequence key={s.id} from={s.from - lead} durationInFrames={s.dur + lead + tail}><ShotView s={s} base={base} accent={tl.accent} W={W} H={H} lead={lead} next={next} /></Sequence>
      })}
      {tl.title && L0 && !(tl.heads ?? []).length ? <Sequence from={0} durationInFrames={Math.min(75, tl.tags[0]?.to ?? 75)}><Tag t={{ from: 0, to: 75, time: '', place: '', text: tl.title }} L={L0} accent={tl.accent} W={W} /></Sequence> : null}
      {((tl.heads ?? []).length ? [] : tl.tags).map((t, i) => {
        const s = tl.shots.find((x) => x.from >= t.from) ?? tl.shots[0]
        const from = i === 0 && tl.title ? 75 : t.from
        return t.to - from > 30 ? <Sequence key={i} from={from} durationInFrames={Math.min(96, t.to - from)}><Tag t={{ ...t, from }} L={s.layout} accent={tl.accent} W={W} /></Sequence> : null
      })}
      {(tl.heads ?? []).flatMap((h, i) => {
        // 按镜头切段：card 镜头里大字居中，其它镜头放顶部；片尾字出现前收掉
        const end = Math.min(h.to, tl.end?.from ?? h.to)
        const segs: { from: number; to: number; s: Shot; card: boolean }[] = []
        for (const s of tl.shots.filter((x) => x.from < end && x.from + x.dur > h.from)) {
          const card = s.look === 'card', a = Math.max(h.from, s.from), b = Math.min(end, s.from + s.dur)
          const last = segs[segs.length - 1]
          if (last && last.card === card) last.to = b; else segs.push({ from: a, to: b, s, card })
        }
        return segs.filter((g) => g.to - g.from > 6).map((g, k) => <Sequence key={`h${i}.${k}`} from={g.from} durationInFrames={g.to - g.from}><Head text={h.text} L={g.s.layout} dur={g.to - g.from} accent={tl.accent} card={g.card} W={W} H={H} /></Sequence>)
      })}
      {tl.captions.map((c, i) => {
        const s = [...tl.shots].reverse().find((x) => x.from <= c.from) ?? tl.shots[0]
        return <Sequence key={`c${i}`} from={c.from} durationInFrames={Math.max(1, c.to - c.from)}><Caption text={c.text} L={s.layout} dur={c.to - c.from} /></Sequence>
      })}
      {tl.end && L0 ? <Sequence from={tl.end.from} durationInFrames={tl.frames - tl.end.from}><EndCard e={tl.end} L={tl.shots[tl.shots.length - 1].layout} credit={tl.credit} W={W} accent={tl.accent} /></Sequence> : null}
      {tl.audio ? <Audio src={base + tl.audio} /> : null}
    </AbsoluteFill>
  )
}

const EndCard: React.FC<{ e: NonNullable<DemoTimeline['end']>; L: Lay; credit: string; W: number; accent: string }> = ({ e, L, credit, W }) => {
  const f = useCurrentFrame()
  const p = tw(f, 0, 22, snappy), size = Math.max(56, W * 0.06)
  return (
    <>
    <AbsoluteFill style={{ backdropFilter: `blur(${16 * tw(f, 0, 18)}px)`, background: `rgba(10,12,16,${0.3 * tw(f, 0, 18)})` }} />
    <div style={{ position: 'absolute', left: L.subs.x, top: L.mode === 'stack' ? L.dev.y + L.dev.h * 0.4 : L.subs.y, width: L.subs.w, textAlign: L.subs.align as any, fontFamily: FONT, color: '#fff', opacity: p, transform: `translateY(${(1 - p) * 30}px)`, textShadow: '0 2px 14px rgba(0,0,0,.5)' }}>
      <div style={{ fontSize: size, fontWeight: 800 }}>{e.title}</div>
      {e.sub ? <div style={{ fontSize: size * 0.5, fontWeight: 600, marginTop: size * 0.2, opacity: 0.9 }}>{e.sub}</div> : null}
      {credit ? <div style={{ fontSize: Math.max(18, W * 0.016), lineHeight: 1.45, marginTop: size * 0.35, opacity: 0.6, whiteSpace: 'pre-line' }}>{credit}</div> : null}
    </div>
    </>
  )
}
