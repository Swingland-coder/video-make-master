// 关系与结构类镜头：layer-stack / loop-cycle / converge / network-grow
import React from 'react'
import { AbsoluteFill } from 'remotion'
import { ShotProps, T, tw, E, mix, W, H, FONT } from '../kit'

type Item = { title: string; desc?: string }

/** 3–5 层倾斜平面自下而上叠起，按 marks 逐层点亮。 */
export const LayerStack: React.FC<ShotProps> = ({ args, f, marks, skin, fps }) => {
  const layers: Item[] = args.layers
  const n = layers.length, LH = 150, GAP = n > 4 ? 140 : 165
  const cur = marks.reduce((c, m, i) => (f >= m ? i : c), -1)
  const focus = typeof args.focus === 'number' ? args.focus : -1
  const fk = focus >= 0 ? tw(f, (marks[n - 1] ?? 60) + Math.round(0.8 * fps), 16, E.out2) : 0
  const baseY = 540 + ((n - 1) * GAP) / 2
  return (
    <AbsoluteFill>
      {args.title && <T size={40} color={skin.accent} weight={700} style={{ position: 'absolute', left: 150, top: 120, letterSpacing: 4, opacity: tw(f, 0, 10) }}>{args.title}</T>}
      <div style={{ position: 'absolute', inset: 0, perspective: 2000 }}>
        {layers.map((l, i) => {
          const m = marks[i] ?? 6 + i * 10
          const e = tw(f, 3 + i * 4, 16, E.out4), lit = tw(f, m, 12, E.out3)
          const p = e * (0.3 + 0.7 * lit)
          const on = i === cur && fk < 0.5, foc = i === focus ? fk : 0
          const y = baseY - i * GAP
          return <div key={i} style={{ position: 'absolute', left: 420, top: y - LH / 2, width: 980, height: LH, transform: `translateY(${(1 - e) * 80 - lit * 10}px) rotateX(48deg) rotateZ(-6deg)`, opacity: p,
            borderRadius: 18, background: on || foc > 0 ? skin.panel : 'rgba(255,255,255,0.04)', border: `2px solid ${on || foc > 0 ? skin.accent : skin.line}`, boxShadow: on || foc > 0 ? skin.glow(Math.max(on ? 1 : 0, foc)) : undefined }} />
        })}
      </div>
      {layers.map((l, i) => {
        const m = marks[i] ?? 6 + i * 10, p = Math.max(0.3 * tw(f, 6 + i * 4, 12), tw(f, m + 2, 12, E.out3))
        const on = i === cur || i === focus && fk > 0.5
        const y = baseY - i * GAP
        return <div key={'t' + i} style={{ position: 'absolute', left: 1440, top: y - 50, opacity: p * (on ? 1 : 0.5), transform: `translateX(${(1 - p) * 30}px)` }}>
          <T size={on ? 72 : 58} color={on ? skin.ink : skin.muted} weight={850}>{l.title}</T>
          {l.desc && <T size={34} color={skin.muted} weight={500} style={{ marginTop: 4 }}>{l.desc}</T>}
        </div>
      })}
    </AbsoluteFill>
  )
}

/** 节点环：箭头依次描出，光点沿环流动，中心发光。 */
export const LoopCycle: React.FC<ShotProps> = ({ args, f, marks, skin, fps, dur }) => {
  const nodes: string[] = args.nodes
  const n = nodes.length, cx = W / 2, cy = 500, R = 300
  const pos = (i: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + R * Math.cos(a), cy + R * Math.sin(a)] }
  const cIn = tw(f, 2, 14, E.out4)
  const done = (marks[n - 1] ?? 40) + 14
  const flow = f > done ? ((f - done) / (2.4 * fps)) % 1 : -1
  const fa = -Math.PI / 2 + flow * 2 * Math.PI
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        <defs><marker id="ah" markerWidth="12" markerHeight="12" refX="8" refY="6" orient="auto"><path d="M0,0 L12,6 L0,12 z" fill={skin.accent} /></marker></defs>
        {nodes.map((_, i) => {
          const m = marks[i] ?? 6 + i * 12
          const p = tw(f, m + 6, 14, E.inOut2)
          const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / n + 0.32, a1 = -Math.PI / 2 + ((i + 1) * 2 * Math.PI) / n - 0.32
          const am = a0 + (a1 - a0) * p
          if (p <= 0) return null
          const d = `M ${cx + R * Math.cos(a0)} ${cy + R * Math.sin(a0)} A ${R} ${R} 0 0 1 ${cx + R * Math.cos(am)} ${cy + R * Math.sin(am)}`
          return <path key={i} d={d} fill="none" stroke={skin.accent} strokeWidth={5} markerEnd={p > 0.9 ? 'url(#ah)' : undefined} opacity={0.85} />
        })}
        {flow >= 0 && <circle cx={cx + R * Math.cos(fa)} cy={cy + R * Math.sin(fa)} r={14} fill={skin.hot} style={{ filter: `drop-shadow(0 0 16px ${skin.hot})` }} />}
      </svg>
      <div style={{ position: 'absolute', left: cx - 170, top: cy - 170, width: 340, height: 340, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: skin.panel, border: `3px solid ${skin.accent}`, boxShadow: skin.glow(flow >= 0 ? 0.7 + 0.3 * Math.sin(f / 6) : cIn * 0.5), opacity: cIn, transform: `scale(${mix(0.7, 1, cIn)})` }}>
        <T size={args.center.length > 5 ? 54 : 72} color={skin.ink} weight={900} style={{ textAlign: 'center' }}>{args.center}</T>
      </div>
      {nodes.map((t, i) => {
        const [x, y] = pos(i), m = marks[i] ?? 6 + i * 12, g = tw(f, 4 + i * 4, 12, E.out3), lit = tw(f, m, 12, E.back)
        const p = Math.max(g * 0.88, lit)
        return <div key={i} style={{ position: 'absolute', left: x - 130, top: y - 50, width: 260, height: 100, borderRadius: 50, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: skin.bg, border: `2.5px solid ${lit > 0.5 ? skin.accent : skin.line}`, opacity: g * (0.35 + 0.65 * Math.min(1, lit)), transform: `scale(${p})` }}>
          <T size={42} color={skin.ink} weight={800}>{t}</T>
        </div>
      })}
      {args.note && <T size={38} color={skin.muted} weight={500} style={{ position: 'absolute', left: 0, right: 0, top: 860, textAlign: 'center', opacity: tw(f, done, 14) }}>{args.note}</T>}
    </AbsoluteFill>
  )
}

/** 来源沿曲线汇入目标，数据包流动，吞并脉冲。 */
export const Converge: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const src: string[] = args.sources
  const n = src.length, X0 = 380, TX = 1380, TY = 480
  const ys = src.map((_, i) => 200 + (i * 560) / Math.max(1, n - 1))
  const a = Math.max(Math.round(1.2 * fps), anchor)
  const conv = tw(f, a, Math.round(1.4 * fps), E.inOut2)
  const pulse = f < a + 1.4 * fps ? 0 : 1 - tw(f, a + 1.4 * fps, 10, E.out2)
  const tp = tw(f, Math.round(0.8 * fps), 12, E.out3)
  const bez = (y: number, t: number) => {
    const p0 = [X0 + 150, y], p1 = [X0 + 520, y], p2 = [TX - 480, TY], p3 = [TX - 170, TY]
    const u = 1 - t
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k])
  }
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        {ys.map((y, i) => {
          const d = tw(f, Math.round(0.5 * fps) + i * 4, 15, E.out2)
          const path = `M ${X0 + 150} ${y} C ${X0 + 520} ${y} ${TX - 480} ${TY} ${TX - 170} ${TY}`
          return <path key={i} d={path} fill="none" stroke={skin.line} strokeWidth={3} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - d} />
        })}
        {f > 0.9 * fps && ys.map((y, i) => {
          const c = ((f - 0.9 * fps) / (1.1 * fps) + i * 0.13) % 1
          const [x, yy] = bez(y, c)
          return <circle key={i} cx={x} cy={yy} r={8} fill={skin.accent} opacity={(1 - Math.abs(c - 0.5) * 1.2) * (1 - conv)} />
        })}
      </svg>
      {src.map((s, i) => {
        const p = tw(f, 8 + i * 3, 10, E.out3)
        const [x, y] = conv > 0 ? bez(ys[i], conv) : [X0, ys[i]]
        const sc = conv < 0.75 ? mix(1, 0.4, conv / 0.75) : mix(0.4, 0, (conv - 0.75) / 0.25)
        return <div key={i} style={{ position: 'absolute', left: (conv > 0 ? x : X0) - 180, top: y - 52, width: 360, height: 104, borderRadius: 52, display: 'flex', alignItems: 'center', justifyContent: 'center',
          background: skin.panel, border: `2px solid ${skin.line}`, opacity: p, transform: `scale(${sc})` }}>
          <T size={48} color={skin.ink} weight={750}>{s}</T>
        </div>
      })}
      <div style={{ position: 'absolute', left: TX - 200, top: TY - 95, width: 480, height: 190, borderRadius: 95, display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: skin.accent, opacity: tp, transform: `scale(${mix(0.7, 1, tp) * (1 + 0.12 * pulse)})`, boxShadow: skin.glow(0.5 + pulse) }}>
        <T size={args.target.length > 5 ? 60 : 76} color="#fff" weight={900}>{args.target}</T>
      </div>
      {args.note && <T size={38} color={skin.muted} weight={500} style={{ position: 'absolute', left: TX - 330, width: 720, top: TY + 120, textAlign: 'center', opacity: tw(f, a + 1.6 * fps, 12) }}>{args.note}</T>}
    </AbsoluteFill>
  )
}

type Node = { label: string; kind?: 'human' | 'agent' | string }
/** 中心任务节点向外长出人/Agent 节点，连线生长，光点沿边往返。 */
export const NetworkGrow: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const nodes: Node[] = args.nodes
  const n = nodes.length, cx = W / 2, cy = 470
  const pos = nodes.map((_, i) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n + 0.3; const r = i % 2 ? 330 : 400; return [cx + r * 1.45 * Math.cos(a), cy + r * Math.sin(a)] })
  const c = tw(f, 2, 12, E.back)
  const a = Math.round(0.5 * fps)
  const pulse = f < anchor ? 0 : 1 - tw(f, anchor, 14, E.out2)
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        {pos.map(([x, y], i) => {
          const p = tw(f, a + i * 6, 14, E.out2)
          return <line key={i} x1={cx} y1={cy} x2={mix(cx, x, p)} y2={mix(cy, y, p)} stroke={skin.line} strokeWidth={3} />
        })}
        {pos.map(([x, y], i) => {
          const s = a + i * 6 + 20
          if (f < s) return null
          const t = ((f - s) / (1.6 * fps) + i * 0.17) % 1, u = t < 0.5 ? t * 2 : 2 - t * 2
          return <circle key={'p' + i} cx={mix(cx, x, u)} cy={mix(cy, y, u)} r={7} fill={nodes[i].kind === 'agent' ? skin.accent : skin.hot} />
        })}
              </svg>
      <div style={{ position: 'absolute', left: cx - 140, top: cy - 140, width: 280, height: 280, borderRadius: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', transform: `rotate(45deg) scale(${c * (1 + 0.12 * pulse)})`,
        background: skin.accent, boxShadow: skin.glow(1) }}>
        <T size={58} color="#fff" weight={900} style={{ transform: 'rotate(-45deg)', textAlign: 'center' }}>{args.center}</T>
      </div>
      {nodes.map((nd, i) => {
        const [x, y] = pos[i], p = tw(f, a + i * 6 + 8, 12, E.back)
        const ag = nd.kind === 'agent'
        return <div key={i} style={{ position: 'absolute', left: x - 150, top: y - 54, width: 300, height: 108, borderRadius: ag ? 16 : 54, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12,
          background: skin.panel, border: `2.5px solid ${ag ? skin.accent : skin.hot}`, opacity: Math.min(1, p * 1.5), transform: `scale(${p})` }}>
          <div style={{ width: 16, height: 16, borderRadius: ag ? 3 : 8, background: ag ? skin.accent : skin.hot }} />
          <T size={46} color={skin.ink} weight={750}>{nd.label}</T>
        </div>
      })}
      {args.note && <T size={38} color={skin.muted} weight={500} style={{ position: 'absolute', left: 0, right: 0, top: 880 - 10, textAlign: 'center', opacity: tw(f, Math.max(a + n * 6 + 24, anchor), 12) }}>{args.note}</T>}
    </AbsoluteFill>
  )
}
