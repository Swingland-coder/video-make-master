// 背景：night 皮肤是「细点网格 + 斜向扫光 + 暗角」，paper 皮肤是「纸面 + 淡墨点」。
// 全部用 CSS 渐变叠出来，不逐点绘制；扫光是一条沿对角线移动的渐变带，位置和亮度各自独立计算。
import React from 'react'
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion'
import { Skin } from './kit'

/** 点阵：一张径向渐变小图平铺成网格（半径 r 像素，间距 gap 像素）。 */
const dotGrid = (color: string, r: number) =>
  `radial-gradient(circle at 50% 50%, ${color} 0 ${r}px, transparent ${r + 0.9}px)`

/** 四周淡出：让网格只留在画面中部，边缘不抢主体。 */
const FADE = 'radial-gradient(ellipse 72% 68% at 50% 48%, #000 42%, transparent 100%)'

/** 噪点贴图：96px 见方的内联 SVG，用来压掉大面积渐变的色带。 */
const NOISE = `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'>
     <filter id='n' x='0' y='0' width='100%' height='100%'>
       <feTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' seed='11' stitchTiles='stitch'/>
       <feColorMatrix values='0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0 0.5  0 0 0 0.85 0'/>
     </filter>
     <rect width='96' height='96' filter='url(#n)'/>
   </svg>`,
)}")`

const GAP = 72          // 网格间距（1920 画布）
const PERIOD = 11       // 扫光一遍的秒数

export const Backdrop: React.FC<{ skin: Skin }> = ({ skin }) => {
  const frame = useCurrentFrame()
  const { fps } = useVideoConfig()
  const p = ((frame / fps) % PERIOD) / PERIOD
  // 扫光带的位置（百分比）与亮度：两端淡入淡出，中段最亮
  const x = -70 + p * 240
  const a = Math.pow(Math.sin(Math.PI * p), 0.55)
  const dark = skin.dark
  return (
    <AbsoluteFill style={{ background: skin.bg }}>
      <AbsoluteFill style={{
        backgroundImage: dotGrid(dark ? 'rgba(196,216,255,0.62)' : 'rgba(74,66,52,0.42)', dark ? 2.1 : 1.7),
        backgroundSize: `${GAP}px ${GAP}px`,
        backgroundPosition: `${GAP / 2}px ${GAP / 2}px`,
        WebkitMaskImage: FADE,
        maskImage: FADE,
        opacity: dark ? 0.55 : 0.4,
      }} />
      <AbsoluteFill style={{
        background: `linear-gradient(112deg, transparent ${x - 20}%, ${dark ? 'rgba(122,164,255,0.17)' : 'rgba(255,255,255,0.6)'} ${x}%, transparent ${x + 20}%)`,
        opacity: a,
      }} />
      <AbsoluteFill style={{
        background: dark
          ? 'radial-gradient(ellipse 80% 74% at 50% 46%, rgba(0,0,0,0) 42%, rgba(0,0,0,0.6) 100%)'
          : 'radial-gradient(ellipse 82% 76% at 50% 46%, rgba(0,0,0,0) 46%, rgba(70,58,36,0.15) 100%)',
      }} />
      <AbsoluteFill style={{ backgroundImage: NOISE, backgroundSize: '96px 96px', opacity: dark ? 0.05 : 0.04, mixBlendMode: 'overlay' }} />
    </AbsoluteFill>
  )
}
