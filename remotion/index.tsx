import React from 'react'
import { registerRoot, Composition } from 'remotion'
import { Film } from './Film'
import { Cut } from './Cut'
import { Talk } from './Talk'
import { Demo } from './Demo'
import { Reframe } from './Frame'

const meta = ({ props }: { props: any }) => ({
  durationInFrames: Math.max(1, props.timeline.frames),
  fps: props.timeline.fps, width: props.timeline.width, height: props.timeline.height,
})

const Root: React.FC = () => (
  <Composition id="film" component={Both as any} durationInFrames={30} fps={30} width={1920} height={1080}
    defaultProps={{ timeline: { fps: 30, width: 1920, height: 1080, frames: 30, skin: 'night', beats: [], subtitles: [] }, base: '' }}
    calculateMetadata={meta as any} />
)
const Inner: React.FC<any> = (p) => (p.timeline?.comp === 'cut' ? <Cut {...p} /> : p.timeline?.comp === 'talk' ? <Talk {...p} /> : p.timeline?.comp === 'demo' ? <Demo {...p} /> : <Film {...p} />)

// 讲解 / 剪辑 / 评述剪辑按 1920×1080 设计；其他画幅套外框（字幕、章节移到外框，内层不再画）
const Both: React.FC<any> = (p) => {
  const tl = p.timeline
  if (tl?.comp === 'demo' || (tl?.width === 1920 && tl?.height === 1080) || !tl) return <Inner {...p} />
  return <Reframe tl={tl}><Inner {...p} timeline={{ ...tl, width: 1920, height: 1080, captions: [], subtitles: [], framed: true }} /></Reframe>
}

registerRoot(Root)
