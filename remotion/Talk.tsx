// 评述剪辑合成：原片镜头（保持原貌）+ 章节卡 + 旁白字幕 + 关系图形（引语、数字、层级、链条、对比、清单）。
import React from 'react'
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, useCurrentFrame, interpolate } from 'remotion'
import { FONT, E, tw, mix } from './kit'

type Box = { x: number; y: number; w: number; h: number }
type Seg = { from: number; dur: number; src: string; rate: number; kind?: string; look: string; layout: string; side?: string | null; shift: number; person: Box | null; rect?: Box; hold?: string | null; holdAt?: number; chapterIn?: boolean }
type G = { type: string; text?: string; who?: string; items?: string[]; label?: string; title?: string; from?: string; to?: string; note?: string; left?: { label: string; text: string }; right?: { label: string; text: string }; hi?: number }
type Beat = { from: number; dur: number; id: string; graphic: G | null; marks: number[]; layout: string; side: string | null; panel: Box | null; speechAt: number }
export type TalkTimeline = { comp: 'talk'; fps: number; width: number; height: number; frames: number; accent: string; title: string; sub: string; speaker?: string
  frame: { bar: number; dy: number; scale: number }; intro: { from: number; dur: number } | null; end: { from: number; dur: number; text: string; credit: string }
  segs: Seg[]; beats: Beat[]; chapters: { from: number; to: number; index: number; title: string; claim: string }[]; captions: { from: number; to: number; text: string }[]; audio?: string | null }


/** 原片一段：保持原片的光和色，只做缓慢推进。片头片尾压暗是为了托住标题字。 */
const SegView: React.FC<{ s: Seg; fr: TalkTimeline['frame']; fps: number; base: string; accent: string }> = ({ s, fr, fps, base }) => {
  const f = useCurrentFrame()
  const split = s.layout === 'split'
  const sc = (1 + 0.02 * interpolate(f, [0, s.dur], [0, 1], { extrapolateRight: 'clamp' })) * fr.scale
  const p = s.person
  const ox = p ? p.x + p.w / 2 : 960, oy = p ? p.y + p.h * 0.35 : 540
  const shift = s.layout === 'side' ? s.shift * tw(f, 0, 14, E.out3) : 0
  const showHold = s.hold && f >= (s.holdAt ?? 1e9)
  const media = (style: React.CSSProperties) => showHold
    ? <Img src={base + s.hold} style={{ width: 1920, height: 1080, objectFit: 'cover', ...style }} />
    : <OffthreadVideo src={base + s.src} playbackRate={s.rate} muted style={{ width: 1920, height: 1080, ...style }} />
  const layer = (style: React.CSSProperties) => (
    <AbsoluteFill style={{ transform: `translate(${shift}px, ${fr.dy}px) scale(${sc})`, transformOrigin: `${ox}px ${oy - fr.dy}px` }}>{media(style)}</AbsoluteFill>
  )
  const body = s.look === 'intro' ? layer({ filter: 'brightness(0.3) saturate(0.6) blur(2px)' }) : layer({})
  const enter = s.chapterIn ? 0.25 + 0.75 * tw(f, 0, 10, E.out3) : 1  // 章节内硬切；章节首段从暗处亮起
  if (split && s.rect) {
    // 分屏：只取遮幅之间的画面（原字幕带已被 dy 推到遮幅下，不会露出），等比缩进 rect
    const R = s.rect, H0 = 1080 - 2 * fr.bar, k2 = R.w / 1920
    return (
      <AbsoluteFill style={{ background: '#050608', opacity: enter }}>
        <div style={{ position: 'absolute', left: R.x, top: R.y, width: R.w, height: R.h, overflow: 'hidden', borderRadius: 14, boxShadow: '0 20px 60px rgba(0,0,0,.6)' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: H0, transform: `scale(${k2})`, transformOrigin: '0 0', overflow: 'hidden' }}>
            <div style={{ position: 'absolute', left: 0, top: -fr.bar, width: 1920, height: 1080 }}>{body}</div>
          </div>
        </div>
      </AbsoluteFill>
    )
  }
  if (s.layout === 'side') {
    // 人物平移后，原片一侧会露出边缘。从人物外侧到原片边缘做渐变，到边缘时正好等于底色，看不出接缝；图形就放在这片底色上。
    const right = s.shift < 0
    const edge = right ? 1920 + s.shift : s.shift
    const pr = p ? (right ? p.x + p.w + s.shift + 30 : p.x + s.shift - 30) : (right ? edge - 600 : edge + 600)
    const a0 = right ? Math.max(pr, edge - 620) : Math.min(pr, edge + 620), a1 = right ? edge - 30 : edge + 30
    const g = `linear-gradient(90deg, ${right
      ? `rgba(5,6,8,0) ${a0}px, rgba(5,6,8,.75) ${(a0 + a1) / 2}px, #050608 ${a1}px`
      : `#050608 ${a1}px, rgba(5,6,8,.75) ${(a0 + a1) / 2}px, rgba(5,6,8,0) ${a0}px`})`
    return <AbsoluteFill style={{ background: '#050608', opacity: enter }}>{body}<AbsoluteFill style={{ background: g, opacity: tw(f, 0, 14) }} /></AbsoluteFill>
  }
  return <AbsoluteFill style={{ background: '#050608', opacity: enter }}>{body}</AbsoluteFill>
}

/** 遮幅 + 顶部章节标签 + 底部旁白字幕。 */
const Bars: React.FC<{ tl: TalkTimeline }> = ({ tl }) => {
  const f = useCurrentFrame()
  const B = tl.frame.bar
  const ch = tl.chapters.find((c) => f >= c.from && f < c.to)
  const cap = tl.captions.find((c) => f >= c.from && f < c.to)
  const inMain = !!ch && !(tl as any).framed  // 外框里已经显示章节标题
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: B, background: '#000' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: B, background: '#000' }} />
      {inMain && ch && (() => {
        const a = tw(f, ch.from + 46, 12)
        return (
          <div style={{ position: 'absolute', left: 80, top: 0, height: B, display: 'flex', alignItems: 'center', gap: 22, fontFamily: FONT, opacity: a }}>
            <span style={{ width: 4, height: 30, borderRadius: 2, background: tl.accent }} />
            <span style={{ fontSize: 32, fontWeight: 700, color: '#fff' }}>{ch.title}</span>
          </div>
        )
      })()}
      {inMain && <div style={{ position: 'absolute', right: 80, top: 0, height: B, display: 'flex', alignItems: 'center', fontFamily: FONT, fontSize: 24, color: 'rgba(255,255,255,.45)', letterSpacing: 3 }}>{tl.title}</div>}
      {cap && (
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: B, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT, fontSize: 44, fontWeight: 600, color: '#fff', letterSpacing: 1,
          opacity: tw(f, cap.from, 4) }}>{cap.text}</div>
      )}
    </AbsoluteFill>
  )
}

/** 章节开场：标题 + 论点（不显示章节序号），1.5 秒后淡出（标题留在上遮幅）。 */
const ChapterCard: React.FC<{ c: TalkTimeline['chapters'][0]; accent: string; total: number }> = ({ c, accent, total }) => {
  const f = useCurrentFrame()
  const a = tw(f, 2, 12, E.out4) * (1 - tw(f, 44, 10))
  if (a <= 0.001) return null
  return (
    <AbsoluteFill style={{ background: `rgba(3,4,6,${0.62 * a})`, alignItems: 'center', justifyContent: 'center', fontFamily: FONT }}>
      <div style={{ opacity: a, transform: `translateY(${(1 - a) * 24}px)`, textAlign: 'center' }}>
        <div style={{ width: 72, height: 5, borderRadius: 3, background: accent, margin: '0 auto' }} />
        <div style={{ fontSize: 96, fontWeight: 900, color: '#fff', marginTop: 26, letterSpacing: -1 }}>{c.title}</div>
        {c.claim && <div style={{ fontSize: 40, fontWeight: 500, color: 'rgba(255,255,255,.78)', marginTop: 18 }}>{c.claim}</div>}
      </div>
    </AbsoluteFill>
  )
}

/** 关系图形：画在面板里（讲者镜头的暗侧，或分屏右栏），条目按旁白里的 marks 依次出现。 */
const Graphic: React.FC<{ b: Beat; accent: string }> = ({ b, accent }) => {
  const f = useCurrentFrame()
  const g = b.graphic!, P = b.panel ?? { x: 1230, y: 200, w: 610, h: 680 }
  const at = (i: number) => tw(f, b.marks[i] ?? b.marks[b.marks.length - 1] ?? 10, 12, E.out3)
  const out = 1 - tw(f, b.dur - 8, 8)
  const box: React.CSSProperties = { position: 'absolute', left: P.x, top: P.y, width: P.w, height: P.h, display: 'flex', flexDirection: 'column', justifyContent: 'center', fontFamily: FONT, color: '#fff', opacity: out }
  const head = (g.title || g.label) && g.type !== 'number' ? <div style={{ fontSize: 30, fontWeight: 700, color: accent, letterSpacing: 3, marginBottom: 26, opacity: tw(f, 4, 10) }}>{g.title ?? g.label}</div> : null
  const fs = P.w < 700 ? 0.82 : 1
  if (g.type === 'quote') {
    const a = at(0)
    return (
      <div style={box}>
        <div style={{ fontSize: 120 * fs, lineHeight: 0.6, color: accent, fontWeight: 900, opacity: a, height: 56 }}>“</div>
        <div style={{ fontSize: Math.round((Array.from(g.text ?? '').length > 18 ? 54 : 66) * fs), fontWeight: 800, lineHeight: 1.32, opacity: a, transform: `translateY(${(1 - a) * 18}px)`, textShadow: '0 4px 24px rgba(0,0,0,.6)' }}>{g.text}</div>
        <div style={{ marginTop: 26, fontSize: 28, color: 'rgba(255,255,255,.6)', opacity: tw(f, (b.marks[0] ?? 10) + 14, 10) }}>— {g.who ?? '原话'}</div>
      </div>
    )
  }
  if (g.type === 'number') {
    const a = at(0), c = at(1)
    return (
      <div style={box}>
        {g.label && <div style={{ fontSize: 32, fontWeight: 700, color: 'rgba(255,255,255,.75)', marginBottom: 16, opacity: a }}>{g.label}</div>}
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 26, flexWrap: 'wrap' }}>
          {g.from && <span style={{ fontSize: 72 * fs, fontWeight: 700, color: 'rgba(255,255,255,.55)', opacity: a }}>{g.from}</span>}
          {g.from && <span style={{ fontSize: 56, color: accent, opacity: c }}>→</span>}
          <span style={{ fontSize: 128 * fs, fontWeight: 900, color: '#fff', opacity: g.from ? c : a, transform: `scale(${mix(1.15, 1, g.from ? c : a)})`, transformOrigin: 'left center', display: 'inline-block' }}>{g.to}</span>
        </div>
        {g.note && <div style={{ marginTop: 18, alignSelf: 'flex-start', fontSize: 40, fontWeight: 800, color: '#0b0d12', background: accent, padding: '6px 20px', borderRadius: 10, opacity: tw(f, (b.marks[1] ?? b.marks[0] ?? 10) + 12, 10) }}>{g.note}</div>}
      </div>
    )
  }
  if (g.type === 'compare') {
    const sides = [g.left!, g.right!]
    return (
      <div style={box}>{head}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          {sides.map((s, i) => { const a = at(i); const hot = i === (g.hi ?? 1)
            return (
              <div key={i} style={{ opacity: a, transform: `translateX(${(1 - a) * 30}px)`, padding: '20px 26px', borderRadius: 14, background: hot ? 'rgba(255,255,255,.08)' : 'transparent', borderLeft: `6px solid ${hot ? accent : 'rgba(255,255,255,.3)'}` }}>
                <div style={{ fontSize: 28, color: hot ? accent : 'rgba(255,255,255,.6)', fontWeight: 700, letterSpacing: 2 }}>{s.label}</div>
                <div style={{ fontSize: 52 * fs, fontWeight: 800, marginTop: 6, color: hot ? '#fff' : 'rgba(255,255,255,.7)' }}>{s.text}</div>
              </div>) })}
        </div>
      </div>
    )
  }
  const items = g.items ?? []
  if (g.type === 'stack') {
    // 层级：自下而上堆叠，最底层第一个出现
    return (
      <div style={box}>{head}
        <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 12 }}>
          {items.map((it, i) => { const a = at(i); const hot = g.hi === i
            return (
              <div key={i} style={{ opacity: a, transform: `translateY(${(1 - a) * -26}px)`, height: 84, borderRadius: 12, display: 'flex', alignItems: 'center', padding: '0 28px',
                background: hot ? accent : `rgba(255,255,255,${0.1 + 0.05 * i})`, color: hot ? '#0b0d12' : '#fff', fontSize: 42 * fs, fontWeight: 800, border: '1px solid rgba(255,255,255,.16)' }}>
                {it}
              </div>) })}
        </div>
      </div>
    )
  }
  if (g.type === 'chain') {
    return (
      <div style={box}>{head}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {items.map((it, i) => { const a = at(i); const hot = g.hi === i
            return (
              <div key={i} style={{ opacity: a }}>
                {i > 0 && <div style={{ height: 38, marginLeft: 22, borderLeft: `3px solid ${accent}`, opacity: a }} />}
                <div style={{ display: 'flex', alignItems: 'center', gap: 20, transform: `translateX(${(1 - a) * 24}px)` }}>
                  <div style={{ width: 46, height: 46, borderRadius: 23, background: hot ? accent : 'transparent', border: `3px solid ${accent}` }} />
                  <div style={{ fontSize: 46 * fs, fontWeight: 800, color: hot ? accent : '#fff' }}>{it}</div>
                </div>
              </div>) })}
        </div>
      </div>
    )
  }
  // list
  return (
    <div style={box}>{head}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        {items.map((it, i) => { const a = at(i); const hot = g.hi === i
          return (
            <div key={i} style={{ opacity: a * (g.hi != null && !hot ? 0.55 : 1), transform: `translateX(${(1 - a) * 30}px)`, display: 'flex', alignItems: 'baseline', gap: 22 }}>
              <span style={{ width: 14, height: 14, borderRadius: 7, background: accent, flexShrink: 0, transform: 'translateY(-6px)' }} />
              <span style={{ fontSize: 50 * fs, fontWeight: 800 }}>{it}</span>
            </div>) })}
      </div>
    </div>
  )
}

const Title: React.FC<{ tl: TalkTimeline; end?: boolean }> = ({ tl, end }) => {
  const f = useCurrentFrame()
  const a = tw(f, 6, 16, E.out4)
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', fontFamily: FONT, textAlign: 'center', opacity: end ? a : a * (1 - tw(f, 86, 14)) }}>
      <div style={{ fontSize: end ? 70 : 104, fontWeight: 900, color: '#fff', letterSpacing: -1, transform: `scale(${mix(1.06, 1, a)})` }}>{end ? tl.end.text || tl.title : tl.title}</div>
      <div style={{ width: mix(0, 140, a), height: 5, background: tl.accent, margin: '30px auto' }} />
      {end
        ? <div style={{ fontSize: 26, lineHeight: 1.5, color: 'rgba(255,255,255,.62)', whiteSpace: 'pre-line' }}>{tl.end.credit}</div>
        : <div style={{ fontSize: 36, color: 'rgba(255,255,255,.72)' }}>{tl.sub}</div>}
    </AbsoluteFill>
  )
}

export const Talk: React.FC<{ timeline: TalkTimeline; base: string }> = ({ timeline: tl, base }) => (
  <AbsoluteFill style={{ background: '#050608' }}>
    {tl.segs.map((s, i) => <Sequence key={i} from={s.from} durationInFrames={s.dur}><SegView s={s} fr={tl.frame} fps={tl.fps} base={base} accent={tl.accent} /></Sequence>)}
    {tl.beats.filter((b) => b.graphic).map((b, i) => <Sequence key={`g${i}`} from={b.from} durationInFrames={b.dur}><Graphic b={b} accent={tl.accent} /></Sequence>)}
    {tl.chapters.map((c, i) => <Sequence key={`c${i}`} from={c.from} durationInFrames={60}><ChapterCard c={c} accent={tl.accent} total={tl.chapters.length} /></Sequence>)}
    <Bars tl={tl} />
    {tl.intro && <Sequence from={tl.intro.from} durationInFrames={tl.intro.dur}><Title tl={tl} /></Sequence>}
    <Sequence from={tl.end.from} durationInFrames={tl.end.dur}><Title tl={tl} end /></Sequence>
    {tl.audio && <Audio src={base + tl.audio} />}
  </AbsoluteFill>
)
