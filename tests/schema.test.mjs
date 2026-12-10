import test from 'node:test'
import assert from 'node:assert/strict'
import { checkScript, SHOTS } from '../lib/schema.mjs'

const source = '新规落地分三步：先在两个城区试点，再扩到全市，最后接入医保结算。首班车时间提前至6:00。'

const good = {
  title: '测试片',
  beats: [
    { id: 'b01', intent: 'hook', shot: 'title-impact', say: '新规落地以后，早高峰的班次会发生什么变化？', args: { title: '新规落地' } },
    {
      id: 'b02', intent: 'steps', shot: 'step-stack', relation: 'continue',
      say: '新规落地分三步：先在两个城区试点，再扩到全市，最后接入医保结算。',
      marks: ['两个城区试点', '扩到全市', '接入医保结算'],
      args: { title: '落地路线', items: [{ title: '两城区试点' }, { title: '扩展到全市' }, { title: '接入医保结算' }] },
      sourceRefs: ['先在两个城区试点'],
    },
    {
      id: 'b03', intent: 'number', shot: 'number-hero',
      say: '首班车时间提前至早上六点，通勤族可以少等很久。',
      anchor: '六点',
      args: { value: '6:00', label: '首班车' },
      sourceRefs: ['首班车时间提前至6:00'],
    },
    { id: 'b04', intent: 'outro', shot: 'outro-reprise', say: '三步走完，新规才会真正改变你的通勤时间。', args: { text: '通勤时间会变' } },
  ],
}

test('合规台本零错误零提醒', () => {
  const r = checkScript(structuredClone(good), {}, source)
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.warnings, [])
  assert.equal(r.beats.length, 4)
  assert.ok(r.estSeconds > 0)
})

test('拦截未知镜头、页码、找不到的锚点与出处', () => {
  const bad = {
    beats: [
      { id: 'b01', intent: 'hook', shot: 'not-a-shot', say: '这是一个完全不合法的镜头，用来测试校验器。', args: {} },
      {
        id: 'b02', intent: 'claim', shot: 'statement',
        say: '这一拍的锚点词并不在口播里面出现。',
        anchor: '不存在',
        args: { text: '01/05 进度' },
        sourceRefs: ['这句话原文里没有'],
      },
      { id: 'b03', intent: 'outro', shot: 'outro-reprise', say: '结尾这一拍同样用于凑够三拍的数量。', args: { text: '结尾' } },
    ],
  }
  const r = checkScript(bad, {}, source)
  const has = (re) => r.errors.some((e) => re.test(e))
  assert.ok(has(/未知镜头/), '未知镜头')
  assert.ok(has(/页码/), '画面文字里的页码')
  assert.ok(has(/anchor/), '锚点不在口播里')
  assert.ok(has(/sourceRef/), '出处不在原文里')
})

test('拦截连续三次同一镜头与过量强转场', () => {
  const beat = (id, shot, transition) => ({
    id, intent: 'claim', shot, transition, say: '这一拍的口播足够长，用来通过字数检查。',
    args: shot === 'statement' ? { text: '一句论点' } : { text: '一句结论' },
  })
  const r = checkScript({ beats: [
    beat('b01', 'statement', 'whip'), beat('b02', 'statement', 'flash'), beat('b03', 'statement', 'whip'),
    { id: 'b04', intent: 'outro', shot: 'outro-reprise', say: '结尾这一拍同样用于凑够四拍的数量。', args: { text: '结尾' } },
  ] }, {}, source)
  assert.ok(r.errors.some((e) => /连续使用 3 次/.test(e)))
  assert.ok(r.errors.some((e) => /强转场/.test(e)))
  assert.ok(r.errors.some((e) => /statement 用了/.test(e)))
})

test('镜头目录自洽：marks 指向真实参数', () => {
  const ids = Object.keys(SHOTS)
  assert.ok(ids.length >= 15, `镜头数 ${ids.length}`)
  for (const [id, s] of Object.entries(SHOTS)) {
    assert.ok(s.desc && s.intents?.length && s.args, `${id} 缺少 desc/intents/args`)
    if (s.marks) assert.ok(s.args[s.marks], `${id}.marks 指向不存在的参数 ${s.marks}`)
  }
})
