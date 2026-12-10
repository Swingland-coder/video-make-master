// 非 16:9 画幅的外框：讲解 / 剪辑 / 评述剪辑三种模式的画面按 1920×1080 设计，
// 其他画幅（竖屏 9:16、1:1、4:5、3:4）时把 16:9 画面按宽度放进画布，上方放标题和当前章节，下方放大字幕。
import React from 'react'
import { AbsoluteFill, useCurrentFrame } from 'remotion'
import { FONT, tw } from './kit'

type Cap = { from: number; to: number; text: string }

export const Reframe: React.FC<{ tl: any; children: React.ReactNode }> = ({ tl, children }) => {
  const f = useCurrentFrame()
  const W = tl.width, H = tl.height
  const k = W / 1920, sh = 1080 * k
  // 画面略高于正中：下方要放两行字幕
  const top = Math.round((H - sh) / 2 - H * 0.04)
  const caps: Cap[] = tl.captions ?? tl.subtitles ?? []
  const cap = caps.find((c) => f >= c.from && f < c.to)
  const heads: { from: number; to: number; title: string }[] = tl.chapters ?? (tl.groups ?? []).filter((g: any) => g.kind === 'point') ?? []
  const head = heads.find((c) => f >= c.from && f < c.to)
  const size = Math.max(52, Math.round(W * 0.052))
  const accent = tl.accent ?? '#f2b544'
  const bg = tl.comp === 'cut' || tl.comp === 'talk' ? '#050608' : '#0b0d12'
  return (
    <AbsoluteFill style={{ background: bg }}>
      <div style={{ position: 'absolute', left: 0, top, width: 1920, height: 1080, transform: `scale(${k})`, transformOrigin: '0 0', overflow: 'hidden' }}>{children}</div>
      <div style={{ position: 'absolute', left: W * 0.07, right: W * 0.07, bottom: H - top + size * 0.7, fontFamily: FONT, color: '#fff' }}>
        {tl.title ? <div style={{ fontSize: size * 0.62, fontWeight: 600, color: 'rgba(255,255,255,.6)' }}>{tl.title}</div> : null}
        {head ? (
          <div key={head.from} style={{ fontSize: size * 1.05, fontWeight: 800, lineHeight: 1.25, marginTop: size * 0.2, opacity: tw(f, head.from, 12), display: 'flex', alignItems: 'center', gap: size * 0.3 }}>
            <span style={{ width: size * 0.12, height: size * 0.9, borderRadius: 4, background: accent, flex: 'none' }} />{head.title}
          </div>
        ) : null}
      </div>
      {cap ? (
        <div style={{ position: 'absolute', left: Math.round(W * 0.07), width: Math.round(W * 0.86), top: top + sh + size * 0.9, display: 'flex', justifyContent: 'center', textAlign: 'center', fontFamily: FONT, fontSize: size, fontWeight: 700, lineHeight: 1.4, color: '#fff', opacity: tw(f, cap.from, 4) }}>
          {cap.text}
        </div>
      ) : null}
    </AbsoluteFill>
  )
}
