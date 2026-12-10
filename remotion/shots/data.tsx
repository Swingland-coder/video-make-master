// 数据与结构类镜头：number-hero / unit-grid / compare-split / step-stack
import React from 'react'
import { AbsoluteFill } from 'remotion'
import { ShotProps, T, Photo, tw, E, mix, srand, W, H } from '../kit'

export function splitNum(v: string) {
  const m = /-?\d[\d,]*(\.\d+)?/.exec(String(v))
  if (!m) return null
  const n = Number(m[0].replace(/,/g, '')); const dec = m[1] ? m[1].length - 1 : 0
  return { pre: String(v).slice(0, m.index), post: String(v).slice(m.index + m[0].length), n, dec, comma: m[0].includes(',') }
}
const fmt = (x: number, dec: number, comma: boolean) => comma ? x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : x.toFixed(dec)

/** 标签先在 → 数字计数（power3.out）→ 落定 punch → 参照物浮出。 */
export const NumberHero: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const sp = splitNum(args.value)
  const a = Math.max(8, anchor - Math.round(0.2 * fps)), len = Math.round(1.2 * fps)
  const c = tw(f, a, len, E.out3), land = a + len
  const punch = f < land ? 0 : f < land + 3 ? (f - land) / 3 : 1 - tw(f, land + 3, 6, E.out2)
  const shown = sp ? `${sp.pre}${fmt(sp.n * c, sp.dec, sp.comma)}${sp.post}` : args.value
  const hasImg = !!args.image
  const cx = hasImg ? 640 : W / 2
  const size = Math.min(280, Math.floor((hasImg ? 1000 : 1500) / Math.max(2, Array.from(String(args.value)).length * 0.62)))
  return (
    <AbsoluteFill>
      {hasImg && <div style={{ position: 'absolute', left: 1180, top: 190, width: 620, height: 620, opacity: tw(f, 2, 14) }}>
        <Photo img={args.image} box={{ x: 0, y: 0, w: 620, h: 620 }} radius={18} k={1.05} t={tw(f, 0, 300, E.inOut2)} />
      </div>}
      <div style={{ position: 'absolute', left: cx - 800, width: 1600, top: 230, textAlign: 'center' }}>
        <T size={44} color={skin.muted} weight={600} style={{ opacity: tw(f, 0, 10), letterSpacing: 2 }}>{args.label}</T>
        <div style={{ marginTop: 20, transform: `scale(${1 + 0.08 * punch})`, transformOrigin: '50% 80%' }}>
          <T size={size} color={skin.accent} weight={900} style={{ fontVariantNumeric: 'tabular-nums', textShadow: skin.glow(c), lineHeight: 1.05 }}>{shown}</T>
        </div>
        {args.reference && <T size={40} color={skin.ink} weight={500} style={{ marginTop: 26, opacity: tw(f, land + 4, 12), transform: `translateY(${(1 - tw(f, land + 4, 12)) * 8}px)` }}>{args.reference}</T>}
      </div>
    </AbsoluteFill>
  )
}

/** 环形铺开 → 按比例染色 → 数字同窗计数。 */
export const UnitGrid: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const pct = Math.max(0, Math.min(100, Math.round(Number(String(args.value).replace(/[^\d.]/g, '')))))
  const C = 56, G = 12, X0 = 220, Y0 = 150
  const a = Math.max(Math.round(1.4 * fps), anchor)
  const step = Math.max(0.6, Math.min(1.2, 40 / Math.max(1, pct)))
  const cnt = Math.round(pct * tw(f, a, pct * step + 1, (t) => t))
  return (
    <AbsoluteFill>
      {Array.from({ length: 100 }, (_, i) => {
        const c = i % 10, r = Math.floor(i / 10)
        const ring = Math.round(Math.hypot(c - 4.5, r - 4.5))
        const p = tw(f, 4 + ring * 4 + srand(i) * 3, 9, E.out2)
        const on = tw(f, a + i * step, 7, E.out2) * (i < pct ? 1 : 0)
        return <div key={i} style={{ position: 'absolute', left: X0 + c * (C + G), top: Y0 + r * (C + G), width: C, height: C, borderRadius: 10, opacity: p, transform: `scale(${mix(0.8, 1, p)})`,
          background: on > 0 ? skin.accent : skin.line, boxShadow: on > 0.9 ? skin.glow(0.35) : undefined }} />
      })}
      <div style={{ position: 'absolute', left: 1080, top: 300, opacity: tw(f, a - 10, 14) }}>
        <T size={260} color={skin.accent} weight={900} style={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{cnt}<span style={{ fontSize: 110 }}>%</span></T>
        <T size={50} color={skin.ink} weight={700} style={{ marginTop: 24, maxWidth: 680 }}>{args.label}</T>
        {args.note && <T size={34} color={skin.muted} weight={500} style={{ marginTop: 16, maxWidth: 680, opacity: tw(f, a + pct * step + 8, 12) }}>{args.note}</T>}
      </div>
    </AbsoluteFill>
  )
}

type Pair = { label: string; value?: string; note?: string }
/** 同口径对照：先左，锚点处右侧亮起、左侧降权。 */
export const CompareSplit: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const L: Pair = args.left, R: Pair = args.right
  const a = Math.max(Math.round(1.2 * fps), anchor)
  const pl = tw(f, 4, 14, E.out3), pr = tw(f, a, 14, E.out3), ln = tw(f, 2, 20, E.inOut2), dimL = tw(f, a + 6, 12, E.out2)
  const Card: React.FC<{ d: Pair; p: number; on: boolean; x: number; fade: number }> = ({ d, p, on, x, fade }) => (
    <div style={{ position: 'absolute', left: x, top: 260, width: 720, height: 500, borderRadius: 26, padding: 56, boxSizing: 'border-box',
      background: on ? skin.panel : 'transparent', border: `2px solid ${on ? skin.accent : skin.line}`, boxShadow: on ? skin.glow(p * 0.7) : undefined,
      opacity: p * mix(1, 0.45, fade), transform: `translateY(${(1 - p) * 34}px)` }}>
      <T size={44} color={on ? skin.accent : skin.muted} weight={700}>{d.label}</T>
      {d.value && <T size={120} color={skin.ink} weight={900} style={{ marginTop: 36 }}>{d.value}</T>}
      {d.note && <T size={38} color={skin.muted} weight={500} style={{ marginTop: d.value ? 20 : 48, lineHeight: 1.4 }}>{d.note}</T>}
    </div>
  )
  return (
    <AbsoluteFill>
      {args.title && <T size={50} color={skin.ink} weight={800} style={{ position: 'absolute', top: 130, left: 0, right: 0, textAlign: 'center', opacity: tw(f, 0, 10) }}>{args.title}</T>}
      <Card d={L} p={pl} on={false} x={180} fade={dimL} />
      <div style={{ position: 'absolute', left: W / 2 - 1, top: 260, width: 2, height: 500 * ln, background: skin.line }} />
      <div style={{ position: 'absolute', left: W / 2 - 40, top: 470, width: 80, textAlign: 'center', opacity: pr }}><T size={56} color={skin.accent} weight={900}>→</T></div>
      <Card d={R} p={pr} on x={1020} fade={0} />
    </AbsoluteFill>
  )
}

type Item = { title: string; desc?: string }
/** 横条错峰堆入，落定时编号块 punch，当前条高亮。 */
export const StepStack: React.FC<ShotProps> = ({ args, f, marks, skin, fps }) => {
  const items: Item[] = args.items
  const n = items.length, bh = n > 3 ? 132 : 160, gap = 26
  const top = 120 + (760 - (n * bh + (n - 1) * gap)) / 2 + (args.title ? 40 : 0)
  const cur = marks.reduce((c, m, i) => (f >= m ? i : c), -1)
  return (
    <AbsoluteFill>
      {args.title && <T size={40} color={skin.accent} weight={700} style={{ position: 'absolute', left: 300, top: top - 100, letterSpacing: 4, opacity: tw(f, 0, 10) }}>{args.title}</T>}
      {items.map((it, i) => {
        const m = marks[i] ?? 6 + i * Math.round(0.11 * fps)
        const e = tw(f, 4 + i * 4, 14, E.out3), lit = tw(f, m, Math.round(0.24 * fps), E.out3)
        const p = e
        const land = m + Math.round(0.24 * fps)
        const pk = f < land ? 0 : 1 - tw(f, land, 4, E.out2)
        const on = i === cur
        return <div key={i} style={{ position: 'absolute', left: 300, top: top + i * (bh + gap), width: 1320, height: bh, display: 'flex', alignItems: 'center', gap: 40,
          opacity: e * (0.22 + 0.78 * lit) * (on || lit < 1 ? 1 : 0.55), transform: `translateX(${(1 - e) * 60 + (1 - lit) * 16}px)`, borderRadius: 20, background: on ? skin.panel : 'transparent', border: `1.5px solid ${on ? skin.accent : skin.line}`, padding: '0 40px', boxSizing: 'border-box' }}>
          <div style={{ width: 22, height: 22, borderRadius: 11, background: on ? skin.accent : skin.line, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `scale(${1 + 0.12 * pk})`, boxShadow: on ? skin.glow(1) : undefined, flexShrink: 0 }}>
          </div>
          <div>
            <T size={56} color={skin.ink} weight={800}>{it.title}</T>
            {it.desc && <T size={34} color={skin.muted} weight={500} style={{ marginTop: 8 }}>{it.desc}</T>}
          </div>
        </div>
      })}
    </AbsoluteFill>
  )
}
