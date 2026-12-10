// 自带相机的多站镜头：triad-3d / timeline-run
import React from 'react'
import { AbsoluteFill } from 'remotion'
import { ShotProps, ImgArg, T, Photo, tw, E, mix, W, H } from '../kit'

type Item = { title: string; desc?: string; image?: ImgArg }

/** 相机按 marks 逐站移动：返回连续站位 pos（0..n-1），站间 inOut3。 */
const stationPos = (f: number, marks: number[], n: number, fps: number, L = 0.85) => {
  let pos = 0
  for (let i = 1; i < n; i++) pos += tw(f, (marks[i] ?? 0) - Math.round(L * fps * 0.6), Math.round(L * fps), E.inOut3)
  return pos
}

/** 三张卡在三维空间错位，相机逐站对齐，末尾拉回全景。 */
export const Triad3D: React.FC<ShotProps> = ({ args, f, dur, marks, skin, fps, speechEnd }) => {
  const items: Item[] = args.items
  const n = items.length
  const pos = stationPos(f, marks, n, fps)
  const pullAt = Math.min(dur - Math.round(1.4 * fps), Math.max((marks[n - 1] ?? 0) + Math.round(1.6 * fps), speechEnd - Math.round(0.9 * fps)))
  const pull = tw(f, pullAt, Math.round(0.9 * fps), E.inOut3)
  const enter = tw(f, 0, Math.round(0.7 * fps), E.out3)
  const SP = 1240, CW = 1040, CH = 640
  const camX = pos * SP, camZ = mix(0, -1500, pull) + mix(-500, 0, enter)
  const camShift = mix(camX, ((n - 1) * SP) / 2, pull)
  return (
    <AbsoluteFill style={{ perspective: 1600, perspectiveOrigin: '50% 45%' }}>
      {args.title && <T size={36} color={skin.accent} weight={700} style={{ position: 'absolute', left: 140, top: 90, letterSpacing: 4, opacity: tw(f, 2, 10), zIndex: 2 }}>{args.title}</T>}
      <div style={{ position: 'absolute', left: W / 2, top: H / 2 - 40, transformStyle: 'preserve-3d', transform: `translateZ(${camZ}px) translateX(${-camShift}px)` }}>
        {items.map((it, i) => {
          const d = Math.abs(i - pos), on = d < 0.5 && pull < 0.5
          const z = (i % 2 ? -160 : 0) * (1 - pull), ry = (i - pos) * -14 * (1 - pull)
          const k = 1 - Math.min(1, d) * (1 - pull)
          return <div key={i} style={{ position: 'absolute', left: i * SP - CW / 2, top: -CH / 2, width: CW, height: CH, borderRadius: 26, overflow: 'hidden',
            transform: `translateZ(${z}px) rotateY(${ry}deg)`, background: skin.panel, border: `2px solid ${on ? skin.accent : skin.line}`, boxShadow: on ? skin.glow(1) : '0 30px 80px rgba(0,0,0,.4)', opacity: mix(0.45, 1, k) }}>
            {it.image && <><Photo img={it.image} box={{ x: 0, y: 0, w: CW, h: CH }} /><div style={{ position: 'absolute', inset: 0, background: `linear-gradient(0deg, ${skin.dim}0.92) 25%, ${skin.dim}0.15) 80%)` }} /></>}
            <div style={{ position: 'absolute', left: 80, right: 80, top: it.image ? undefined : 110, bottom: it.image ? 60 : undefined }}>
              <div style={{ width: 120, height: 6, borderRadius: 3, background: skin.accent, margin: '30px 0 34px', transform: `scaleX(${on ? 1 : 0.4})`, transformOrigin: '0 50%' }} />
              <T size={84} color={skin.ink} weight={850}>{it.title}</T>
              {it.desc && <T size={44} color={skin.muted} weight={500} style={{ marginTop: 18 }}>{it.desc}</T>}
            </div>
          </div>
        })}
      </div>
    </AbsoluteFill>
  )
}

type Pt = { label: string; title: string; desc?: string; image?: ImgArg }
/** 时间线描出，相机沿线横移逐站停靠，当前节点放大发光。 */
export const TimelineRun: React.FC<ShotProps> = ({ args, f, dur, marks, skin, fps }) => {
  const pts: Pt[] = args.points
  const n = pts.length, SP = 760, Y = 560
  const pos = stationPos(f, marks, n, fps, 0.9)
  const draw = tw(f, 0, Math.round(0.8 * fps), E.inOut2)
  const shift = W / 2 - pos * SP
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: shift, top: 0, width: n * SP, height: H }}>
        <div style={{ position: 'absolute', left: -SP, top: Y, height: 4, width: (n + 1) * SP * draw, background: skin.line }} />
        {pts.map((p, i) => {
          const d = Math.abs(i - pos), on = d < 0.5
          const k = 1 - Math.min(1, d)
          const x = i * SP
          const q = tw(f, (marks[i] ?? 0) - 8, 14, E.out3)
          return <div key={i}>
            <div style={{ position: 'absolute', left: x - 22, top: Y - 20, width: 44, height: 44, borderRadius: 22, background: on ? skin.accent : skin.bg, border: `4px solid ${skin.accent}`, boxShadow: on ? skin.glow(1) : undefined, transform: `scale(${mix(0.8, 1.2, k)})` }} />
            <div style={{ position: 'absolute', left: x - 330, width: 660, top: Y - 330, textAlign: 'center', opacity: mix(0.35, 1, k) * Math.max(q, 0.35) }}>
              <T size={mix(70, 128, k)} color={on ? skin.accent : skin.muted} weight={900} style={{ fontVariantNumeric: 'tabular-nums', lineHeight: 1 }}>{p.label}</T>
            </div>
            <div style={{ position: 'absolute', left: x - 330, width: 660, top: Y + 70, textAlign: 'center', opacity: mix(0.3, 1, k) * Math.max(q, 0.3), transform: `translateY(${(1 - q) * 20}px)` }}>
              <T size={52} color={skin.ink} weight={800}>{p.title}</T>
              {p.desc && <T size={32} color={skin.muted} weight={500} style={{ marginTop: 10 }}>{p.desc}</T>}
            </div>
          </div>
        })}
      </div>
    </AbsoluteFill>
  )
}
