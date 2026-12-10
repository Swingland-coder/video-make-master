// 剪辑模式合成：原片片段（变速/推进/聚光/定格）+ 遮幅信息带（要点计数、标题、原声字幕）+ 要点标题卡 + 片尾。
import React from 'react'
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, useCurrentFrame, interpolate } from 'remotion'
import { FONT, E, tw, mix } from './kit'

type Seg = { kind: 'video' | 'still'; from: number; dur: number; src: string; offset?: number; rate?: number; text?: string; box?: number[] | null; group: number
  fx?: { push: number; spot: { box: number[]; at: number; label?: string } | null } }
type Group = { id: string; kind: string; index: number; title: string; tag: string; sub: string; from: number; to: number; subjectX?: number }
export type Chrome = { index?: boolean; progress?: boolean }
export type CutTimeline = { chrome?: Chrome; fps: number; width: number; height: number; frames: number; accent: string; title: string; count: number
  frame: { bar: number; dy: number; scale: number }; segs: Seg[]; groups: Group[]
  captions: { from: number; to: number; text: string }[]; labels: { from: number; to: number; text: string }[]
  end: { from: number; dur: number; title: string; sub: string; credit: string } | null; audio?: string }

const boxPx = (b: number[], fr: CutTimeline['frame']) => ({ x: b[0] * 1920, y: b[1] * 1080 * fr.scale + fr.dy, w: b[2] * 1920, h: b[3] * 1080 * fr.scale })

/** 画面层：一段原片或一张定格。 */
const SegView: React.FC<{ s: Seg; fr: CutTimeline['frame']; fps: number; accent: string; base: string; enter: boolean }> = ({ s, fr, fps, accent, base, enter }) => {
  const f = useCurrentFrame()
  const spot = s.fx?.spot, box = spot?.box ?? s.box
  const bp = box ? boxPx(box, fr) : null
  // 推进：整段缓慢放大；有主体框时朝主体放大
  const push = s.kind === 'still' ? 0.07 : (s.fx?.push ?? 0) + (spot ? 0.08 : 0)
  const k = push ? (s.kind === 'still' ? tw(f, 0, s.dur, E.out3) : interpolate(f, [0, s.dur], [0, 1], { extrapolateRight: 'clamp' })) : 0
  const sc = (1 + push * k) * fr.scale
  const ox = bp ? bp.x + bp.w / 2 : 960, oy = bp ? bp.y + bp.h / 2 : 540
  // 段首转场（要点之间）：甩入模糊
  const w = enter ? tw(f, 0, 9, E.out4) : 1
  const tx = enter ? (1 - w) * 260 : 0, blur = enter ? (1 - w) * 22 : 0
  const still = s.kind === 'still'
  const media = still
    ? <Img src={base + s.src} style={{ width: 1920, height: 1080, objectFit: 'cover' }} />
    : <OffthreadVideo src={base + s.src} trimBefore={Math.round((s.offset ?? 0) * fps)} playbackRate={s.rate ?? 1} muted style={{ width: 1920, height: 1080 }} />
  const sp = spot ? tw(f, spot.at, 10, E.out3) : still && bp ? tw(f, 3, 10, E.out3) : 0
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `translate(${tx}px, ${fr.dy}px) scale(${sc})`, transformOrigin: `${ox}px ${oy - fr.dy}px`, filter: `${blur ? `blur(${blur}px)` : ''} ${still ? `saturate(${mix(1, 0.55, tw(f, 0, 8))}) contrast(1.06)` : ''}` }}>
        {media}
      </AbsoluteFill>
      {bp && sp > 0 && (
        <div style={{ position: 'absolute', left: bp.x - 16, top: bp.y - 16, width: bp.w + 32, height: bp.h + 32, borderRadius: 22,
          boxShadow: `0 0 0 3000px rgba(4,6,10,${(0.55 * sp).toFixed(3)})`, outline: `3px solid ${accent}`, outlineOffset: 0, opacity: 1,
          transform: `scale(${mix(1.12, 1, sp)})` }} />
      )}
      {bp && sp > 0 && spot?.label && (
        <div style={{ position: 'absolute', left: bp.x - 16, top: Math.max(150, bp.y - 76), fontFamily: FONT, fontSize: 36, fontWeight: 700, color: '#0b0d12', background: accent,
          padding: '6px 18px', borderRadius: 10, opacity: sp, transform: `translateY(${(1 - sp) * 12}px)` }}>{spot.label}</div>
      )}
      {still && <AbsoluteFill style={{ background: '#fff', opacity: interpolate(f, [0, 2, 7], [0, 0.75, 0], { extrapolateRight: 'clamp' }) }} />}
      {still && s.text && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 640, textAlign: 'center', fontFamily: FONT, fontSize: 120, fontWeight: 900, color: '#fff', letterSpacing: -2,
          textShadow: '0 6px 30px rgba(0,0,0,.6)', opacity: tw(f, 4, 10), transform: `scale(${mix(1.25, 1, tw(f, 4, 12, E.out4))})` }}>{s.text}</div>
      )}
    </AbsoluteFill>
  )
}

/** 要点开场：画面压暗，大号序号 + 标题从中间出现，1.4 秒后收进上遮幅。 */
const PointCard: React.FC<{ g: Group; count: number; accent: string; bar: number; chrome?: Chrome }> = ({ g, count, accent, bar, chrome }) => {
  const f = useCurrentFrame()
  const L = 42
  if (f > L + 12) return null
  const inK = tw(f, 0, 12, E.out4), outK = tw(f, L, 12, E.inOut3)
  const dim = 0.62 * inK * (1 - outK)
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: `rgba(4,6,10,${dim.toFixed(3)})` }} />
      <div style={{ position: 'absolute', left: 160, top: mix(330, 300, inK), opacity: inK * (1 - outK), transform: `translateY(${-outK * 160}px)` }}>
        <div style={{ fontFamily: FONT, fontSize: 36, fontWeight: 700, color: accent, letterSpacing: 6 }}>
          {g.tag || ''}
        </div>
        <div style={{ height: 6, width: mix(0, 140, tw(f, 4, 14, E.out4)), background: accent, margin: '22px 0 26px' }} />
        <div style={{ fontFamily: FONT, fontSize: 120, fontWeight: 900, color: '#fff', letterSpacing: -2, lineHeight: 1.1, clipPath: `inset(0 ${(1 - tw(f, 3, 16, E.out4)) * 100}% 0 0)` }}>{g.title}</div>
        {g.sub && <div style={{ fontFamily: FONT, fontSize: 44, fontWeight: 500, color: 'rgba(255,255,255,.82)', marginTop: 24, opacity: tw(f, 10, 12) }}>{g.sub}</div>}
      </div>
    </AbsoluteFill>
  )
}

/** 开场：片名压在第一段画面上。 */
const Intro: React.FC<{ g: Group; title: string; accent: string }> = ({ g, title, accent }) => {
  const f = useCurrentFrame(), D = g.to - g.from
  const side = Math.abs((g.subjectX ?? 0.5) - 0.5) > 0.08
  // 偏到一侧时只有半屏宽：在标点处折成两行
  const lines = side ? (g.title || title).split(/(?<=[，,、：])/).filter(Boolean) : [g.title || title]
  const k = tw(f, 4, 16, E.out4), out = tw(f, D - 12, 12, E.inOut2)
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: (g.subjectX ?? 0.5) < 0.42 ? 'flex-end' : (g.subjectX ?? 0.5) > 0.58 ? 'flex-start' : 'center', padding: '0 160px', opacity: 1 - out }}>
      <AbsoluteFill style={{ background: `rgba(4,6,10,${(0.4 * k).toFixed(3)})` }} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: side ? 'flex-start' : 'center' }}>
      {g.tag && <div style={{ fontFamily: FONT, fontSize: 36, fontWeight: 700, color: accent, letterSpacing: 8, opacity: k, marginBottom: 20, textShadow: '0 2px 10px rgba(0,0,0,.6)' }}>{g.tag}</div>}
      <div style={{ fontFamily: FONT, fontSize: 120, fontWeight: 900, color: '#fff', letterSpacing: -2, opacity: k, transform: `scale(${mix(1.12, 1, k)})`, textShadow: '0 8px 40px rgba(0,0,0,.5)', lineHeight: 1.12, textAlign: side ? 'left' : 'center' }}>{lines.map((l, i) => <div key={i}>{l}</div>)}</div>
      {g.sub && <div style={{ fontFamily: FONT, fontSize: 44, fontWeight: 500, color: 'rgba(255,255,255,.85)', marginTop: 28, opacity: tw(f, 14, 12) }}>{g.sub}</div>}
      </div>
    </AbsoluteFill>
  )
}

/** 遮幅与信息：上遮幅左侧要点计数与标题、右侧进度；下遮幅放原声字幕。 */
const Bars: React.FC<{ tl: CutTimeline }> = ({ tl }) => {
  const f = useCurrentFrame()
  const B = tl.frame.bar, A = tl.accent
  const g = tl.groups.find((x) => f >= x.from && f < x.to)
  const cap = tl.captions.find((c) => f >= c.from && f < c.to)
  const lab = tl.labels.find((c) => f >= c.from && f < c.to)
  const show = g && g.kind === 'point' && f >= g.from + 48 && !(tl as any).framed
  const k = show ? tw(f, g!.from + 48, 12, E.out3) : 0
  const pts = tl.groups.filter((x) => x.kind === 'point')
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: B, background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, top: 1080 - B, width: 1920, height: B, background: '#000' }} />
      {show && (
        <div style={{ position: 'absolute', left: 120, top: 0, height: B, display: 'flex', alignItems: 'center', gap: 24, opacity: k, transform: `translateY(${(1 - k) * 16}px)` }}>
          <div style={{ width: 4, height: 32, borderRadius: 2, background: A }} />
          <div style={{ fontFamily: FONT, fontSize: 36, fontWeight: 700, color: '#fff' }}>{g!.title}</div>
        </div>
      )}
      {g && g.kind === 'point' && tl.chrome?.progress === true && (  // 进度条等同页码，默认不显示

        <div style={{ position: 'absolute', right: 120, top: 0, height: B, display: 'flex', alignItems: 'center', gap: 10 }}>
          {pts.map((p) => {
            const on = p.index < g.index ? 1 : p.index > g.index ? 0 : clamp01((f - p.from) / Math.max(1, p.to - p.from))
            return <div key={p.id} style={{ width: 56, height: 6, borderRadius: 3, background: 'rgba(255,255,255,.22)', overflow: 'hidden' }}>
              <div style={{ width: `${on * 100}%`, height: '100%', background: p.index === g.index ? A : 'rgba(255,255,255,.7)' }} /></div>
          })}
        </div>
      )}
      {cap && (
        <div style={{ position: 'absolute', left: 0, right: 0, top: 1080 - B, height: B, display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontFamily: FONT, fontSize: 44, fontWeight: 600, color: '#fff', opacity: tw(f, cap.from, 4) * (1 - tw(f, cap.to - 4, 4)), letterSpacing: 1 }}>
          <span style={{ color: A, marginRight: 14 }}>“</span>{cap.text}<span style={{ color: A, marginLeft: 14 }}>”</span>
        </div>
      )}
      {lab && (
        <div style={{ position: 'absolute', left: 120, top: 1080 - B - 96, fontFamily: FONT, fontSize: 36, fontWeight: 700, color: '#0b0d12', background: A, padding: '8px 20px', borderRadius: 8,
          opacity: tw(f, lab.from + 6, 8) * (1 - tw(f, lab.to - 6, 6)), transform: `translateX(${(1 - tw(f, lab.from + 6, 10, E.out4)) * -40}px)` }}>{lab.text}</div>
      )}
    </AbsoluteFill>
  )
}
const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

const End: React.FC<{ e: NonNullable<CutTimeline['end']>; accent: string }> = ({ e, accent }) => {
  const f = useCurrentFrame()
  const k = tw(f, 0, 16, E.out4)
  return (
    <AbsoluteFill style={{ background: '#05070b', justifyContent: 'center', alignItems: 'center', opacity: interpolate(f, [0, 8, e.dur - 14, e.dur], [0, 1, 1, 0], { extrapolateRight: 'clamp' }) }}>
      <div style={{ height: 6, width: mix(0, 160, k), background: accent, marginBottom: 36 }} />
      <div style={{ fontFamily: FONT, fontSize: 72, fontWeight: 900, color: '#fff', opacity: k, transform: `translateY(${(1 - k) * 30}px)` }}>{e.title}</div>
      {e.sub && <div style={{ fontFamily: FONT, fontSize: 44, fontWeight: 500, color: 'rgba(255,255,255,.75)', marginTop: 24, opacity: tw(f, 8, 12) }}>{e.sub}</div>}
      {e.credit && <div style={{ position: 'absolute', bottom: 64, left: 0, right: 0, textAlign: 'center', fontFamily: FONT, fontSize: 24, lineHeight: 1.5, color: 'rgba(255,255,255,.5)', whiteSpace: 'pre-line' }}>{e.credit}</div>}
    </AbsoluteFill>
  )
}

export const Cut: React.FC<{ timeline: CutTimeline; base: string }> = ({ timeline: tl, base }) => {
  // 段首是不是一个新组（要点切换）
  const firstOf = new Set<number>(); let prev = -1
  tl.segs.forEach((s, i) => { if (s.group !== prev) firstOf.add(i); prev = s.group })
  return (
    <AbsoluteFill style={{ background: '#000', fontFamily: FONT }}>
      {tl.segs.map((s, i) => (
        <Sequence key={i} from={s.from} durationInFrames={s.dur} name={`${s.kind}:${s.group}`}>
          <SegView s={s} fr={tl.frame} fps={tl.fps} accent={tl.accent} base={base} enter={firstOf.has(i) && i > 0} />
        </Sequence>
      ))}
      {tl.groups.map((g) => g.kind === 'point'
        ? <Sequence key={g.id} from={g.from} durationInFrames={Math.min(60, g.to - g.from)}><PointCard g={g} count={tl.count} accent={tl.accent} bar={tl.frame.bar} chrome={tl.chrome} /></Sequence>
        : g.kind === 'intro' && (g.title || tl.title) ? <Sequence key={g.id} from={g.from} durationInFrames={g.to - g.from}><Intro g={g} title={tl.title} accent={tl.accent} /></Sequence> : null)}
      <Bars tl={tl} />
      {tl.end && <Sequence from={tl.end.from} durationInFrames={tl.end.dur}><End e={tl.end} accent={tl.accent} /></Sequence>}
      {tl.audio && <Audio src={base + tl.audio} />}
    </AbsoluteFill>
  )
}
