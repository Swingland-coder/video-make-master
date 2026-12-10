// video-make-master 公共原语：缓动、皮肤、文字、图片、相机、强调。镜头组件只用这里的原语与皮肤令牌。
import React from 'react'
import { AbsoluteFill, Img, interpolate, Easing } from 'remotion'

export const W = 1920, H = 1080
export const FONT = '"VW Sans","PingFang SC","Hiragino Sans GB","Noto Sans CJK SC",sans-serif'

// 缓动（速度来自加减速，不用线性）
export const E = {
  out2: Easing.bezier(0.33, 1, 0.68, 1),
  out3: Easing.bezier(0.22, 1, 0.36, 1),
  out4: Easing.bezier(0.16, 1, 0.3, 1),
  inOut2: Easing.bezier(0.45, 0, 0.55, 1),
  inOut3: Easing.bezier(0.65, 0, 0.35, 1),
  in2: Easing.bezier(0.32, 0, 0.67, 0),
  back: Easing.bezier(0.34, 1.56, 0.64, 1),
}
export const clamp01 = (x: number) => Math.max(0, Math.min(1, x))
/** 帧 f 在 [a, a+len) 区间内的缓动进度。 */
export const tw = (f: number, a: number, len: number, ease = E.out3) =>
  interpolate(f, [a, a + Math.max(1, len)], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease })
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const srand = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

export type Skin = {
  name: string; bg: string; ink: string; muted: string; accent: string; hot: string; panel: string; line: string
  glow: (k: number) => string; dim: string; dark: boolean
}
export const SKINS: Record<string, Skin> = {
  night: {
    name: 'night', bg: '#07080d', ink: '#F3F5FA', muted: '#8C95AB', accent: '#4C8DFF', hot: '#FFB547',
    panel: 'rgba(20,26,44,0.78)', line: 'rgba(140,170,255,0.28)', dim: 'rgba(4,6,12,', dark: true,
    glow: (k) => `0 0 18px rgba(76,141,255,${(0.55 * k).toFixed(3)}), 0 0 60px rgba(76,141,255,${(0.35 * k).toFixed(3)})`,
  },
  paper: {
    name: 'paper', bg: '#F4F1EA', ink: '#111418', muted: '#6B6F76', accent: '#FF5A1F', hot: '#1F6FFF',
    panel: 'rgba(255,255,255,0.92)', line: 'rgba(17,20,24,0.14)', dim: 'rgba(244,241,234,', dark: false,
    glow: (k) => `0 10px 40px rgba(17,20,24,${(0.12 * k).toFixed(3)})`,
  },
}

export type ImgArg = { src: string; width: number; height: number; kind?: string; regions?: { id: string; label: string; box: number[] }[] }
export type ShotProps = {
  args: any; f: number; dur: number; anchor: number; marks: number[]; fps: number; skin: Skin; speechEnd: number
}

/** 文字：字号即层级。只在三档字号之间选择（主角 ≥96 / 中 44–64 / 小 26–34）。 */
export const T: React.FC<{ size: number; color?: string; weight?: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ size, color, weight = 700, style, children }) => (
  <div style={{ fontFamily: FONT, fontSize: size, fontWeight: weight, color, lineHeight: 1.18, letterSpacing: size >= 90 ? -2 : 0, ...style }}>{children}</div>
)

/** 文字中把 accent 子串换色。 */
export const Accent: React.FC<{ text: string; accent?: string; color: string; k?: number; scale?: number }> = ({ text, accent, color, k = 1, scale = 1 }) => {
  if (!accent || !text.includes(accent)) return <>{text}</>
  const i = text.indexOf(accent)
  return <>{text.slice(0, i)}<span style={{ color, display: 'inline-block', transform: `scale(${mix(scale, 1, k)})`, transformOrigin: '0% 70%' }}>{accent}</span>{text.slice(i + accent.length)}</>
}

/** 逐字升起。 */
export const Rise: React.FC<{ text: string; f: number; at: number; per?: number; len?: number; dy?: number }> = ({ text, f, at, per = 1.4, len = 12, dy = 0.32 }) => (
  <>{Array.from(text).map((ch, i) => {
    const p = tw(f, at + i * per, len, E.out4)
    return <span key={i} style={{ display: 'inline-block', opacity: p, transform: `translateY(${((1 - p) * dy).toFixed(3)}em)`, whiteSpace: 'pre' }}>{ch}</span>
  })}</>
)

/** 图片几何：cover 铺满或 contain 居中。返回绘制矩形。 */
export function fitRect(img: ImgArg, box: { x: number; y: number; w: number; h: number }, mode: 'cover' | 'contain') {
  const s = mode === 'cover' ? Math.max(box.w / img.width, box.h / img.height) : Math.min(box.w / img.width, box.h / img.height)
  const w = img.width * s, h = img.height * s
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }
}
/** 是否应 contain：截图/图表、或宽高比与容器差异过大（竖图、小图）。 */
export const wantsContain = (img: ImgArg, bw = W, bh = H) => img.kind === 'chart' || img.kind === 'screenshot' || Math.abs(Math.log((img.width / img.height) / (bw / bh))) > 0.38

/** 照片框：可推近到区域中心（k 为推近倍数，t 为进度），contain 时铺模糊同源底床。 */
export const Photo: React.FC<{ img: ImgArg; box?: { x: number; y: number; w: number; h: number }; k?: number; t?: number; region?: number[]; radius?: number; mode?: 'cover' | 'contain'; bed?: boolean; filter?: string }> = ({ img, box = { x: 0, y: 0, w: W, h: H }, k = 1, t = 0, region, radius = 0, mode, bed = true, filter }) => {
  const m = mode ?? (wantsContain(img, box.w, box.h) ? 'contain' : 'cover')
  const r = fitRect(img, { x: 0, y: 0, w: box.w, h: box.h }, m)
  const kk = mix(1, k, t)
  // transform = scale(kk) translate(tx,ty)，原点为框中心：屏幕点 = c + kk·(p + t − c)
  let tx = 0, ty = 0
  const cxb = box.w / 2, cyb = box.h / 2
  if (region) {
    const cx = r.x + (region[0] + region[2] / 2) * r.w, cy = r.y + (region[1] + region[3] / 2) * r.h
    tx = (cxb - cx) * 0.75 * t; ty = (cyb - cy) * 0.75 * t
    if (m === 'cover') { // 推近时不露出图片边缘
      tx = Math.min(cxb - cxb / kk - r.x, Math.max(cxb + (box.w - cxb) / kk - r.x - r.w, tx))
      ty = Math.min(cyb - cyb / kk - r.y, Math.max(cyb + (box.h - cyb) / kk - r.y - r.h, ty))
    }
  }
  return (
    <div style={{ position: 'absolute', left: box.x, top: box.y, width: box.w, height: box.h, overflow: 'hidden', borderRadius: radius }}>
      {m === 'contain' && bed && <Img src={img.src} style={{ position: 'absolute', inset: -60, width: box.w + 120, height: box.h + 120, objectFit: 'cover', filter: 'blur(42px) brightness(0.42) saturate(1.2)' }} />}
      <div style={{ position: 'absolute', inset: 0, transform: `scale(${kk}) translate(${tx}px,${ty}px)`, transformOrigin: '50% 50%' }}>
        <Img src={img.src} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, filter, boxShadow: m === 'contain' ? '0 30px 90px rgba(0,0,0,.5)' : undefined, borderRadius: m === 'contain' ? 10 : 0 }} />
      </div>
    </div>
  )
}

/** 四角 L 框（impact-open-title）。p 为收拢进度。 */
export const Corners: React.FC<{ x: number; y: number; w: number; h: number; p: number; color: string; len?: number; th?: number }> = ({ x, y, w, h, p, color, len = 46, th = 4 }) => {
  const d = (1 - p) * 18
  const c = (l: number, t: number, sx: number, sy: number, key: string) => (
    <div key={key} style={{ position: 'absolute', left: l + sx * d, top: t + sy * d, width: len, height: len, opacity: p,
      borderLeft: sx < 0 ? `${th}px solid ${color}` : 0, borderRight: sx > 0 ? `${th}px solid ${color}` : 0,
      borderTop: sy < 0 ? `${th}px solid ${color}` : 0, borderBottom: sy > 0 ? `${th}px solid ${color}` : 0 }} />
  )
  return <>{c(x, y, -1, -1, 'a')}{c(x + w - len, y, 1, -1, 'b')}{c(x, y + h - len, -1, 1, 'c')}{c(x + w - len, y + h - len, 1, 1, 'd')}</>
}

export const Fill: React.FC<{ color: string; opacity?: number }> = ({ color, opacity = 1 }) => <AbsoluteFill style={{ background: color, opacity }} />

/** 估算单行宽度（CJK 1em，拉丁/数字 0.58em）。 */
export const textW = (s: string, size: number) => Array.from(s).reduce((a, ch) => a + (/[\u2E80-\uFFFF]/.test(ch) ? 1 : ch === ' ' ? 0.3 : 0.58), 0) * size
/** 均衡折行：先定行数，再在目标长度附近的标点处断开；不留 ≤2 字的孤行。 */
export function wrap(s: string, n: number): string[] {
  const chs = Array.from(s)
  if (chs.length <= n) return [s]
  const lines = Math.ceil(chs.length / n), target = Math.ceil(chs.length / lines)
  const out: string[] = []
  let a = 0
  for (let l = 0; l < lines - 1; l++) {
    let b = Math.min(chs.length, a + target)
    for (let k = Math.min(chs.length, a + target + 2); k >= a + Math.ceil(target * 0.6); k--) if (/[，。、；：！？,]/.test(chs[k - 1] ?? '')) { b = k; break }
    out.push(chs.slice(a, b).join('')); a = b
  }
  out.push(chs.slice(a).join(''))
  return out.filter(Boolean)
}
/** 安全区：字幕带在 y≥900，内容不进入。 */
export const SAFE = { x: 140, y: 96, w: W - 280, h: 790 }
