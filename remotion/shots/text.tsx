// 文字类镜头：title-impact / statement / strike-replace / quote-pull / outro-reprise
import React from 'react'
import { AbsoluteFill } from 'remotion'
import { ShotProps, T, Accent, Rise, Photo, Corners, Fill, tw, E, mix, wrap, textW, W, H, FONT } from '../kit'
import { RegionCrop } from './photo'

const fitSize = (s: string, maxW: number, big: number, min = 72) => Math.max(min, Math.min(big, Math.floor(maxW / Math.max(1, textW(s, 1)))))

export const TitleImpact: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const title: string = args.title
  const size = fitSize(title, 1500, 150)
  const lead = 6, p = tw(f, lead, 8, E.out4), pc = tw(f, lead, 11, E.out2)
  const ka = Math.max(lead + 11, anchor), pk = tw(f, ka, 5, E.out3)
  const tw_ = textW(title, size), bx = (W - tw_) / 2 - 70, by = 360 - size * 0.6
  return (
    <AbsoluteFill>
      {args.image && <><Photo img={args.image} filter="blur(10px) saturate(1.2)" k={1.08} t={tw(f, 0, 200, E.inOut2)} /><Fill color={skin.bg} opacity={0.66} /></>}
      {args.kicker && <div style={{ position: 'absolute', left: 0, right: 0, top: by - 76, textAlign: 'center', opacity: tw(f, lead + 4, 10) }}>
        <T size={34} color={skin.accent} weight={600} style={{ letterSpacing: 6 }}>{args.kicker}</T></div>}
      <div style={{ position: 'absolute', left: 0, right: 0, top: by + 22, textAlign: 'center', opacity: p, transform: `scale(${mix(1.08, 1, p)})` }}>
        <T size={size} color={skin.ink} weight={850} style={{ textShadow: skin.dark ? '0 6px 40px rgba(0,0,0,.6)' : undefined }}>
          <Accent text={title} accent={args.accent} color={pk > 0 ? skin.accent : skin.ink} k={pk} scale={1.15} />
        </T>
      </div>
      <Corners x={bx} y={by} w={tw_ + 140} h={size * 1.2 + 44} p={pc} color={skin.accent} />
      {args.sub && <div style={{ position: 'absolute', left: 0, right: 0, top: by + size * 1.2 + 90, textAlign: 'center', opacity: tw(f, lead + 22, 10), transform: `translateY(${(1 - tw(f, lead + 22, 10)) * 10}px)` }}>
        <T size={40} color={skin.muted} weight={500}>{args.sub}</T></div>}
    </AbsoluteFill>
  )
}

export const Statement: React.FC<ShotProps> = ({ args, f, anchor, skin }) => {
  const lines = wrap(args.text, 9)
  const size = fitSize(lines.reduce((a, b) => (a.length > b.length ? a : b)), 1500, 140)
  const pa = tw(f, Math.max(18, anchor), 9, E.inOut2)
  let k = 0
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ textAlign: 'center', marginTop: -60 }}>
        {lines.map((ln, li) => {
          const at = 4 + k * 1.6; k += Array.from(ln).length
          const ac = args.accent && ln.includes(args.accent) ? args.accent : ''
          const i = ac ? ln.indexOf(ac) : -1
          return <T key={li} size={size} color={skin.ink} weight={850} style={{ marginBottom: 10 }}>
            {i < 0 ? <Rise text={ln} f={f} at={at} /> : <>
              <Rise text={ln.slice(0, i)} f={f} at={at} />
              <span style={{ position: 'relative', display: 'inline-block', padding: '0 0.12em' }}>
                <span style={{ position: 'absolute', inset: '0.06em 0', background: skin.accent, transform: `scaleX(${pa})`, transformOrigin: '0 50%', borderRadius: 8 }} />
                <span style={{ position: 'relative', color: pa > 0.5 ? '#fff' : skin.ink }}><Rise text={ac} f={f} at={at + i * 1.6} /></span>
              </span>
              <Rise text={ln.slice(i + ac.length)} f={f} at={at + (i + ac.length) * 1.6} /></>}
          </T>
        })}
        {args.sub && <T size={40} color={skin.muted} weight={500} style={{ marginTop: 40, opacity: tw(f, Math.max(18, anchor) + 12, 12) }}>{args.sub}</T>}
      </div>
    </AbsoluteFill>
  )
}

export const StrikeReplace: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const a = Math.max(Math.round(0.6 * fps), anchor)
  const s = tw(f, a, Math.round(0.15 * fps), E.out3)
  const sw = tw(f, a + Math.round(0.25 * fps), Math.round(0.25 * fps), E.out2)
  const size = 128
  const fw = textW(args.from, size)
  return (
    <AbsoluteFill style={{ alignItems: 'center' }}>
      {args.lead && <div style={{ position: 'absolute', top: 250, opacity: tw(f, 2, 10) }}><T size={44} color={skin.muted} weight={600}>{args.lead}</T></div>}
      <div style={{ position: 'absolute', top: 370, height: size * 1.3, width: 1700, textAlign: 'center' }}>
        <div style={{ position: 'absolute', left: 0, right: 0, opacity: (1 - sw) * tw(f, 4, 10) }}>
          <span style={{ position: 'relative', display: 'inline-block' }}>
            <T size={size} color={skin.muted} weight={800}>{args.from}</T>
            <span style={{ position: 'absolute', left: -12, width: fw + 24, top: '52%', height: Math.round(size * 0.08), background: '#E0452C', borderRadius: 3, transform: `scaleX(${s})`, transformOrigin: '0 50%' }} />
          </span>
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, opacity: sw, transform: `translateY(${(1 - sw) * 14}px)` }}>
          <T size={size + 8} color={skin.accent} weight={850} style={{ textShadow: skin.glow(sw * 0.6) }}>{args.to}</T>
        </div>
      </div>
      {args.note && <div style={{ position: 'absolute', top: 600, opacity: tw(f, a + fps, 12) }}><T size={40} color={skin.ink} weight={500}>{args.note}</T></div>}
    </AbsoluteFill>
  )
}

export const QuotePull: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const hasImg = !!args.image
  const lines = wrap(args.text, hasImg ? 12 : 15)
  const size = lines.length > 3 ? 60 : 72
  const left = hasImg ? 860 : 260, width = hasImg ? 900 : 1400
  const q = tw(f, 2, 12, E.out4)
  const ha = Math.max(14 + lines.length * 5, anchor)
  return (
    <AbsoluteFill>
      {hasImg && <RegionCrop img={args.image} region={args.region} box={{ x: 140, y: 150, w: 620, h: 700 }} f={f} radius={18} skin={skin} />}
      <div style={{ position: 'absolute', left: left - 30 - (1 - q) * 60, top: 150, opacity: q }}><T size={220} color={skin.accent} weight={900} style={{ lineHeight: 1 }}>“</T></div>
      <div style={{ position: 'absolute', left, top: 300, width }}>
        {lines.map((ln, i) => {
          const p = tw(f, 8 + i * Math.round(0.15 * fps), 12, E.out3)
          const hl: string = args.highlight && ln.includes(args.highlight) ? args.highlight : ''
          const j = hl ? ln.indexOf(hl) : -1
          const ph = tw(f, ha, Math.round(0.6 * fps), E.inOut2)
          return <T key={i} size={size} color={skin.ink} weight={750} style={{ opacity: p, transform: `translateY(${(1 - p) * 30}px)`, marginBottom: 14 }}>
            {j < 0 ? ln : <>{ln.slice(0, j)}<span style={{ position: 'relative' }}>
              <span style={{ position: 'absolute', left: -6, right: -6, top: '52%', bottom: '-4%', background: skin.hot, opacity: 0.55, transform: `scaleX(${ph})`, transformOrigin: '0 50%', borderRadius: '12px 5px 10px 4px' }} />
              <span style={{ position: 'relative' }}>{hl}</span></span>{ln.slice(j + hl.length)}</>}
          </T>
        })}
        <T size={34} color={skin.muted} weight={500} style={{ marginTop: 30, opacity: tw(f, 14 + lines.length * 5, 12) }}>—— {args.speaker}</T>
      </div>
    </AbsoluteFill>
  )
}

export const OutroReprise: React.FC<ShotProps> = ({ args, f, anchor, skin }) => {
  const lines = wrap(args.text, 10)
  const size = fitSize(lines.reduce((a, b) => (a.length > b.length ? a : b)), 1400, 120)
  const p = tw(f, 6, 16, E.out3), u = tw(f, Math.max(20, anchor), 18, E.inOut2)
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center' }}>
      {args.image && <><Photo img={args.image} filter="blur(6px)" /><Fill color={skin.bg} opacity={0.78} /></>}
      <div style={{ textAlign: 'center', marginTop: -80, opacity: p, transform: `translateY(${(1 - p) * 24}px)` }}>
        {lines.map((l, i) => <T key={i} size={size} color={skin.ink} weight={850}>{l}</T>)}
        <div style={{ margin: '34px auto 0', width: 360, height: 6, borderRadius: 3, background: skin.accent, transform: `scaleX(${u})`, boxShadow: skin.glow(u) }} />
        {args.sub && <T size={40} color={skin.muted} weight={500} style={{ marginTop: 34, opacity: u }}>{args.sub}</T>}
      </div>
    </AbsoluteFill>
  )
}
