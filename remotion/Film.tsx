// 成片合成：背景 → 逐拍镜头（相机层 + 交接转场）→ 字幕 → 配音。所有时间由编译器写入 timeline，组件只读。
import React from 'react'
import { AbsoluteFill, Audio, Sequence, useCurrentFrame, useVideoConfig, staticFile, delayRender, continueRender } from 'remotion'
import { SKINS, Skin, ShotProps, T, tw, E, mix, FONT, W, H } from './kit'
import { Backdrop } from './backdrop'
import { TitleImpact, Statement, StrikeReplace, QuotePull, OutroReprise } from './shots/text'
import { PhotoHero, PhotoFocus, SplitPhotoPoints, GalleryDolly } from './shots/photo'
import { NumberHero, UnitGrid, CompareSplit, StepStack } from './shots/data'
import { LayerStack, LoopCycle, Converge, NetworkGrow } from './shots/structure'
import { Triad3D, TimelineRun } from './shots/sequence'

export const SHOTS: Record<string, React.FC<ShotProps>> = {
  'title-impact': TitleImpact, statement: Statement, 'strike-replace': StrikeReplace, 'quote-pull': QuotePull, 'outro-reprise': OutroReprise,
  'photo-hero': PhotoHero, 'photo-focus': PhotoFocus, 'split-photo-points': SplitPhotoPoints, 'gallery-dolly': GalleryDolly,
  'number-hero': NumberHero, 'unit-grid': UnitGrid, 'compare-split': CompareSplit, 'step-stack': StepStack,
  'layer-stack': LayerStack, 'loop-cycle': LoopCycle, converge: Converge, 'network-grow': NetworkGrow,
  'triad-3d': Triad3D, 'timeline-run': TimelineRun,
}

// 字体：Noto Sans SC 可变字重，渲染前等待加载
if (typeof document !== 'undefined' && !(window as any).__vwFont) {
  (window as any).__vwFont = true
  const h = delayRender('font')
  const ff = new FontFace('VW Sans', `url(${staticFile('fonts/NotoSansSC.ttf')})`, { weight: '100 900' })
  ff.load().then((x) => { document.fonts.add(x); continueRender(h) }).catch(() => continueRender(h))
}

export type Beat = {
  id: string; shot: string; args: any; from: number; dur: number; anchor: number; marks: number[]; speechEnd: number
  camera: string; tin: { type: string; frames: number }; tout: { type: string; frames: number }
}
export type Timeline = { fps: number; width: number; height: number; frames: number; skin: string; audio?: string; beats: Beat[]; subtitles: { from: number; to: number; text: string }[] }

const withBase = (v: any, base: string): any => {
  if (Array.isArray(v)) return v.map((x) => withBase(x, base))
  if (v && typeof v === 'object') {
    const o: any = {}
    for (const [k, x] of Object.entries(v)) o[k] = k === 'src' && typeof x === 'string' && !/^https?:|^data:/.test(x) ? base + x : withBase(x, base)
    return o
  }
  return v
}

/** 相机层：一拍一个慢运动（cinematography G1：1.00→1.05 级别，写成速率）。 */
const camera = (kind: string, f: number, dur: number) => {
  const t = E.inOut2(Math.min(1, f / Math.max(1, dur)))
  switch (kind) {
    case 'push': return `scale(${mix(1, 1.05, t)})`
    case 'pull': return `scale(${mix(1.06, 1, t)})`
    case 'drift': return `translateX(${mix(18, -18, t)}px) scale(1.02)`
    case 'rise': return `translateY(${mix(14, -14, t)}px) scale(1.02)`
    default: return 'none'
  }
}

/** 交接：返回入场/离场样式。p 0→1。 */
const enterStyle = (type: string, p: number): React.CSSProperties => {
  const q = E.out3(p)
  switch (type) {
    case 'cut': return {}
    case 'push': return { transform: `translateX(${(1 - q) * 360}px)`, opacity: Math.min(1, p * 2.2), filter: `blur(${(1 - q) * 10}px)` }
    case 'rise': return { transform: `translateY(${(1 - q) * 140}px)`, opacity: Math.min(1, p * 2) }
    case 'zoom': return { transform: `scale(${mix(0.86, 1, q)})`, opacity: Math.min(1, p * 2), filter: `blur(${(1 - q) * 12}px)` }
    case 'iris': return { clipPath: `circle(${q * 120}% at 50% 50%)` }
    case 'wipe': return { clipPath: `inset(0 ${(1 - E.inOut3(p)) * 100}% 0 0)` }
    case 'whip': return { transform: `translateX(${(1 - E.out4(p)) * 1400}px)`, filter: `blur(${(1 - p) * 28}px)` }
    case 'flash': return { opacity: p < 0.5 ? 0 : 1 }
    default: return { opacity: E.inOut2(p) } // fade
  }
}
const exitStyle = (type: string, p: number): React.CSSProperties => {
  const q = E.inOut2(p)
  switch (type) {
    case 'cut': return {}
    case 'push': return { transform: `translateX(${-q * 300}px) scale(${mix(1, 0.94, q)})`, opacity: 1 - q, filter: `blur(${q * 6}px)` }
    case 'rise': return { transform: `translateY(${-q * 100}px) scale(${mix(1, 0.94, q)})`, opacity: 1 - q }
    case 'zoom': return { transform: `scale(${mix(1, 1.18, q)})`, opacity: 1 - q, filter: `blur(${q * 10}px)` }
    case 'iris': case 'wipe': return { transform: `scale(${mix(1, 0.94, q)})`, filter: `brightness(${mix(1, 0.4, q)})` }
    case 'whip': return { transform: `translateX(${-E.in2(p) * 1400}px)`, filter: `blur(${p * 28}px)` }
    case 'flash': return { opacity: p < 0.5 ? 1 : 0 }
    default: return { opacity: 1 - q, transform: `scale(${mix(1, 0.97, q)})` } // fade：退场同时降权
  }
}

const BeatView: React.FC<{ b: Beat; skin: Skin; fps: number }> = ({ b, skin, fps }) => {
  const f = useCurrentFrame()
  const Shot = SHOTS[b.shot]
  if (!Shot) return <AbsoluteFill style={{ background: 'red' }}><T size={60} color="#fff">未知镜头 {b.shot}</T></AbsoluteFill>
  const pin = b.tin.frames > 0 && f < b.tin.frames ? enterStyle(b.tin.type, f / b.tin.frames) : {}
  const outStart = b.dur - b.tout.frames
  const pout = b.tout.frames > 0 && f >= outStart ? exitStyle(b.tout.type, (f - outStart) / b.tout.frames) : {}
  const tr = [pin.transform, pout.transform].filter(Boolean).join(' ') || undefined
  const flt = [pin.filter, pout.filter].filter(Boolean).join(' ') || undefined
  const op = (pin.opacity ?? 1) * (pout.opacity ?? 1)
  return (
    <AbsoluteFill style={{ ...pin, ...pout, transform: tr, filter: flt, opacity: op, clipPath: pin.clipPath }}>
      <AbsoluteFill style={{ transform: camera(b.camera, f, b.dur), transformOrigin: '50% 45%' }}>
        <Shot args={b.args} f={f} dur={b.dur} anchor={b.anchor} marks={b.marks} fps={fps} skin={skin} speechEnd={b.speechEnd} />
      </AbsoluteFill>
    </AbsoluteFill>
  )
}

const Flash: React.FC<{ beats: Beat[]; skin: Skin }> = ({ beats, skin }) => {
  const f = useCurrentFrame()
  let a = 0
  for (const b of beats) if (b.tin.type === 'flash' && f >= b.from && f < b.from + b.tin.frames) a = 1 - Math.abs((f - b.from) / b.tin.frames - 0.5) * 2
  return a > 0 ? <AbsoluteFill style={{ background: skin.dark ? '#fff' : skin.accent, opacity: a * 0.85 }} /> : null
}

const Subtitles: React.FC<{ subs: Timeline['subtitles']; skin: Skin }> = ({ subs, skin }) => {
  const f = useCurrentFrame()
  const s = subs.find((x) => f >= x.from && f < x.to)
  if (!s) return null
  const p = tw(f, s.from, 4, E.out2)
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 952, display: 'flex', justifyContent: 'center', opacity: p }}>
      <div style={{ fontFamily: FONT, fontSize: 44, fontWeight: 600, color: '#fff', padding: '8px 28px', borderRadius: 10, background: 'rgba(0,0,0,0.42)', letterSpacing: 1,
        textShadow: '0 2px 6px rgba(0,0,0,.6)' }}>{s.text}</div>
    </div>
  )
}

export const Film: React.FC<{ timeline: Timeline; base: string }> = ({ timeline, base }) => {
  const { fps } = useVideoConfig()
  const skin = SKINS[timeline.skin] ?? SKINS.night
  return (
    <AbsoluteFill style={{ background: skin.bg, fontFamily: FONT }}>
      <Backdrop skin={skin} />
      {timeline.beats.map((b) => (
        <Sequence key={b.id} from={b.from} durationInFrames={b.dur} name={`${b.id}:${b.shot}`}>
          <BeatView b={{ ...b, args: withBase(b.args, base) }} skin={skin} fps={fps} />
        </Sequence>
      ))}
      <Flash beats={timeline.beats} skin={skin} />
      <Subtitles subs={timeline.subtitles} skin={skin} />
      {timeline.audio && <Audio src={base + timeline.audio} />}
    </AbsoluteFill>
  )
}
