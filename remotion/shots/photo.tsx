// 素材类镜头：photo-hero / photo-focus / split-photo-points / gallery-dolly
import React from 'react'
import { AbsoluteFill, Img } from 'remotion'
import { ShotProps, ImgArg, Skin, T, Photo, Fill, tw, E, mix, fitRect, W, H } from '../kit'

type Box = { x: number; y: number; w: number; h: number }

/** 把图片中的某个区域（0-1 box）按容器比例放大填满容器；没有区域时 cover。 */
export const RegionCrop: React.FC<{ img: ImgArg; region?: number[]; box: Box; f: number; radius?: number; skin: Skin; drift?: number }> = ({ img, region, box, f, radius = 0, skin, drift = 0.04 }) => {
  let [rx, ry, rw, rh] = region ?? [0, 0, 1, 1]
  // 区域扩成容器比例，并留 18% 余量
  const ar = box.w / box.h
  let pw = rw * img.width * 1.36, ph = rh * img.height * 1.36
  if (pw / ph < ar) pw = ph * ar; else ph = pw / ar
  pw = Math.min(pw, img.width); ph = Math.min(ph, img.height)
  if (pw / ph < ar) ph = pw / ar; else pw = ph * ar
  const cx = (rx + rw / 2) * img.width, cy = (ry + rh / 2) * img.height
  const x0 = Math.max(0, Math.min(img.width - pw, cx - pw / 2)), y0 = Math.max(0, Math.min(img.height - ph, cy - ph / 2))
  const s = box.w / pw * (1 + drift * Math.min(1, f / 300))
  const left = box.w / 2 - (x0 + pw / 2) * s, top = box.h / 2 - (y0 + ph / 2) * s
  return (
    <div style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, overflow: 'hidden', borderRadius: radius, boxShadow: '0 30px 80px rgba(0,0,0,.45)', border: `1px solid ${skin.line}` }}>
      <Img src={img.src} style={{ position: 'absolute', left, top, width: img.width * s, height: img.height * s }} />
    </div>
  )
}

export const PhotoHero: React.FC<ShotProps> = ({ args, f, dur, anchor, skin, fps }) => {
  const t = f / Math.max(1, dur)
  const p = tw(f, Math.max(10, anchor), 14, E.out3)
  return (
    <AbsoluteFill>
      <Photo img={args.image} k={1.07} t={E.inOut2(t)} />
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 560, background: 'linear-gradient(0deg, rgba(5,7,12,0.9) 0%, rgba(5,7,12,0) 100%)' }} />
      {args.label && <div style={{ position: 'absolute', left: 140, top: 640, opacity: p, transform: `translateX(${(1 - p) * -30}px)`, display: 'flex', alignItems: 'center', gap: 22 }}>
        <div style={{ width: 10, height: 74, background: skin.accent, boxShadow: skin.glow(p) }} />
        <div>
          <T size={72} color="#fff" weight={850}>{args.label}</T>
          {args.sub && <T size={38} color="rgba(255,255,255,.78)" weight={500} style={{ marginTop: 6, opacity: tw(f, Math.max(10, anchor) + 8, 12) }}>{args.sub}</T>}
        </div>
      </div>}
    </AbsoluteFill>
  )
}

/** 压暗 → 描框 → 放大镜弹到空白侧并用连线指回。 */
export const PhotoFocus: React.FC<ShotProps> = ({ args, f, anchor, skin, fps }) => {
  const img: ImgArg = args.image
  const reg: number[] = args.region
  const box = { x: 160, y: 100, w: 1600, h: 780 }
  const r = fitRect(img, box, 'contain')
  const a = Math.max(Math.round(0.45 * fps), anchor)
  const dim = tw(f, a - 6, 12, E.out2), ring = tw(f, a, 10, E.out3), mag = tw(f, a + 6, Math.round(0.3 * fps), E.back)
  const rx = r.x + reg[0] * r.w, ry = r.y + reg[1] * r.h, rw = reg[2] * r.w, rh = reg[3] * r.h
  const rcx = rx + rw / 2, rcy = ry + rh / 2
  const sc = r.w / img.width
  // 宽区域（标语、标题条）用横向放大条，放在区域上下较空的一侧；其余用圆形放大镜放在左右空白侧
  const wide = rw / Math.max(1, rh) > 2.2
  let LW: number, LH: number, Z: number, mx: number, my: number, right = rcx < W / 2
  if (wide) {
    LW = Math.min(1500, Math.max(900, rw * 1.25)); Z = Math.min(3, Math.max(1.3, LW / (rw * 1.08))); LH = Math.min(380, rh * Z * 1.5)
    mx = (W - LW) / 2
    my = rcy > 500 ? Math.max(110, ry - 60 - LH) : Math.min(880 - LH, ry + rh + 60)
  } else {
    LW = LH = 400; Z = Math.min(3.2, Math.max(1.8, (LW * 0.82) / Math.max(rw, rh)))
    mx = right ? Math.min(W - 140 - LW, Math.max(rcx + rw / 2 + 120, W * 0.58)) : Math.max(140, Math.min(rcx - rw / 2 - 120 - LW, W * 0.42 - LW))
    my = Math.max(110, Math.min(880 - LH, rcy - LH / 2))
  }
  const D = LW
  // 大区域（标语、整块屏幕）不再放大镜复制一遍，而是相机推向区域，区域外压暗
  if (wide || rw > box.w * 0.45) {
    const k = Math.min(2.2, Math.max(1.15, Math.min((W * 0.82) / rw, (620) / rh)))
    const p = tw(f, a - 10, Math.round(0.9 * fps), E.inOut3)
    const kk = mix(1, k, p)
    const ty0 = 430 // 推近后区域中心落点（字幕带以上偏上）
    const tx = (W / 2 - rcx) * p, tyv = (ty0 - rcy) * p
    const ly = ty0 + (rh * k) / 2 + 90
    return (
      <AbsoluteFill>
        <AbsoluteFill style={{ transform: `translate(${tx}px,${tyv}px) scale(${kk})`, transformOrigin: `${rcx}px ${rcy}px` }}>
          <Photo img={img} box={box} mode="contain" bed={false} />
          <svg width={W} height={H} style={{ position: 'absolute', inset: 0, overflow: 'visible' }}>
            <defs><mask id="hole2"><rect x={-W} y={-H} width={W * 3} height={H * 3} fill="white" /><rect x={rx - 8} y={ry - 8} width={rw + 16} height={rh + 16} rx={10} fill="black" /></mask></defs>
            <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="rgba(4,6,12,1)" opacity={0.6 * dim} mask="url(#hole2)" />
            <rect x={rx - 8} y={ry - 8} width={rw + 16} height={rh + 16} rx={10} fill="none" stroke={skin.accent} strokeWidth={4 / kk} opacity={ring} />
          </svg>
        </AbsoluteFill>
        {args.label && <div style={{ position: 'absolute', left: 0, right: 0, top: Math.min(800, ly), textAlign: 'center', opacity: tw(f, a + 14, 12), transform: `translateY(${(1 - tw(f, a + 14, 12)) * 12}px)` }}>
          <T size={56} color="#fff" weight={850} style={{ textShadow: '0 3px 18px rgba(0,0,0,.8)' }}>{args.label}</T>
          {args.note && <T size={34} color="rgba(255,255,255,.78)" weight={500} style={{ marginTop: 8 }}>{args.note}</T>}
        </div>}
      </AbsoluteFill>
    )
  }
  return (
    <AbsoluteFill>
      <Photo img={img} box={box} mode="contain" bed={false} />
      <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
        <defs><mask id="hole"><rect width={W} height={H} fill="white" /><rect x={rx - 8} y={ry - 8} width={rw + 16} height={rh + 16} rx={14} fill="black" /></mask></defs>
        <rect width={W} height={H} fill={skin.dark ? 'rgba(4,6,12,1)' : 'rgba(20,20,20,1)'} opacity={0.62 * dim} mask="url(#hole)" />
        <rect x={rx - 8} y={ry - 8} width={rw + 16} height={rh + 16} rx={14} fill="none" stroke={skin.accent} strokeWidth={4} opacity={ring} strokeDasharray={2 * (rw + rh + 32)} strokeDashoffset={(1 - ring) * 2 * (rw + rh + 32)} />
        {wide
          ? <line x1={rcx} y1={my > ry ? ry + rh + 8 : ry - 8} x2={rcx} y2={my > ry ? my : my + LH} stroke={skin.accent} strokeWidth={3} opacity={mag} />
          : <line x1={right ? rx + rw + 8 : rx - 8} y1={rcy} x2={right ? mx + LW * 0.15 : mx + LW * 0.85} y2={my + LH / 2} stroke={skin.accent} strokeWidth={3} opacity={mag} />}
      </svg>
      <div style={{ position: 'absolute', left: mx, top: my, width: LW, height: LH, borderRadius: wide ? 22 : '50%', overflow: 'hidden', transform: `scale(${mag})`, opacity: Math.min(1, mag * 1.5),
        border: `6px solid ${skin.accent}`, boxShadow: `0 20px 70px rgba(0,0,0,.6), ${skin.glow(0.5)}`, background: '#000' }}>
        <Img src={img.src} style={{ position: 'absolute', width: img.width * sc * Z, height: img.height * sc * Z, left: LW / 2 - (rcx - r.x) * Z, top: LH / 2 - (rcy - r.y) * Z }} />
      </div>
      {args.label && <div style={{ position: 'absolute', left: wide ? 0 : mx, width: wide ? W : D, top: wide ? (my > ry ? my + LH + 22 : my - 120) : my + LH + 26, textAlign: 'center', opacity: tw(f, a + 14, 10) }}>
        <T size={44} color="#fff" weight={800} style={{ textShadow: '0 3px 18px rgba(0,0,0,.8)' }}>{args.label}</T>
        {args.note && <T size={30} color="rgba(255,255,255,.75)" weight={500} style={{ marginTop: 6 }}>{args.note}</T>}
      </div>}
    </AbsoluteFill>
  )
}

/** 60/40 主从分屏，要点按 marks 逐条升起，当前条高亮。 */
export const SplitPhotoPoints: React.FC<ShotProps> = ({ args, f, dur, marks, skin, fps }) => {
  const pts: string[] = args.points
  const t = f / Math.max(1, dur)
  const cur = marks.reduce((c, m, i) => (f >= m ? i : c), -1)
  return (
    <AbsoluteFill>
      <div style={{ position: 'absolute', left: 0, top: 0, width: 1110, height: H, overflow: 'hidden' }}>
        <Photo img={args.image} box={{ x: 0, y: 0, w: 1110, h: H }} k={1.06} t={E.inOut2(t)} />
        <div style={{ position: 'absolute', inset: 0, background: `linear-gradient(90deg, rgba(0,0,0,0) 60%, ${skin.bg} 100%)` }} />
      </div>
      <div style={{ position: 'absolute', left: 1180, top: 200, width: 640 }}>
        {args.title && <T size={34} color={skin.accent} weight={700} style={{ letterSpacing: 4, marginBottom: 36, opacity: tw(f, 2, 10) }}>{args.title}</T>}
        {pts.map((p, i) => {
          const m = marks[i] ?? (8 + i * 20), g = tw(f, 6 + i * 4, 12, E.out3), lit = tw(f, m, 12, E.out4)
          const q = g
          const on = i === cur
          return <div key={i} style={{ display: 'flex', gap: 22, alignItems: 'flex-start', marginBottom: 40, opacity: g * (lit < 1 ? 0.22 + 0.78 * lit : on ? 1 : 0.45), transform: `translateY(${(1 - g) * 30 + (1 - lit) * 10}px)` }}>
            <div style={{ width: 8, height: 62, marginTop: 4, background: on ? skin.accent : skin.line, boxShadow: on ? skin.glow(1) : undefined }} />
            <T size={52} color={skin.ink} weight={on ? 800 : 600}>{p}</T>
          </div>
        })}
      </div>
    </AbsoluteFill>
  )
}

/** 展墙横移：相机在墙上依次停靠 marks 对应的图片，中心图放大、两侧压暗。 */
export const GalleryDolly: React.FC<ShotProps> = ({ args, f, dur, marks, skin, fps }) => {
  const imgs: ImgArg[] = args.images
  const n = imgs.length, CW = 940, CH = 560, GAP = 120
  const stops = imgs.map((_, i) => marks[i] ?? Math.round((dur * i) / n))
  // 相机位置：在每个停靠点之间用 inOut3 过渡（过渡长 0.9s，停靠点前开始）
  const L = Math.round(0.9 * fps)
  let pos = 0
  for (let i = 1; i < n; i++) pos += tw(f, stops[i] - L * 0.6, L, E.inOut3)
  const center = W / 2
  return (
    <AbsoluteFill style={{ perspective: 1800 }}>
      {imgs.map((img, i) => {
        const d = i - pos, ad = Math.abs(d)
        const x = center + d * (CW + GAP) - CW / 2
        const s = mix(1, 0.78, Math.min(1, ad)), ry = Math.max(-1, Math.min(1, d)) * -18
        const p = tw(f, i * 4, 14, E.out3)
        return <div key={i} style={{ position: 'absolute', left: x, top: 190, width: CW, height: CH, transform: `rotateY(${ry}deg) scale(${s})`, opacity: p * mix(1, 0.5, Math.min(1, ad)) }}>
          <Photo img={img} box={{ x: 0, y: 0, w: CW, h: CH }} radius={16} />
          <div style={{ position: 'absolute', inset: 0, borderRadius: 16, border: `2px solid ${ad < 0.5 ? skin.accent : skin.line}`, boxShadow: ad < 0.5 ? skin.glow(1 - ad * 2) : undefined }} />
          {args.labels?.[i] && <T size={40} color={skin.ink} weight={700} style={{ position: 'absolute', top: CH + 30, left: 0, right: 0, textAlign: 'center', opacity: 1 - Math.min(1, ad * 1.6) }}>{args.labels[i]}</T>}
        </div>
      })}
    </AbsoluteFill>
  )
}
