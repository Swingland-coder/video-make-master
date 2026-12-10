import test from 'node:test'
import assert from 'node:assert/strict'
import { pageMark, norm, parseArgs, canvasOf, which } from '../lib/util.mjs'

test('pageMark 识别页码、章节序号与编号', () => {
  for (const s of ['01/05', '3 / 9', '第3章', '第二部分', 'PART 2', 'Chapter 1', 'No.2', '①', '02 要点']) {
    assert.ok(pageMark(s), `「${s}」应被判为页码/编号`)
  }
})

test('pageMark 不误报正常文案', () => {
  for (const s of ['3/4 的人', '24/7', '增长 30%', '2026 年', '第一班车', '六点发车', 'A/B 测试']) {
    assert.equal(pageMark(s), null, `「${s}」不应被判为页码/编号`)
  }
})

test('norm 去空白与标点后比对', () => {
  assert.equal(norm('你好，世界！'), '你好世界')
  assert.equal(norm('Hello, World!'), 'helloworld')
  assert.equal(norm('首班车时间提前至6:00'), '首班车时间提前至600')
})

test('parseArgs 区分位置参数与选项', () => {
  assert.deepEqual(parseArgs(['init', 'a.pdf', 'dir', '--images', 'media', '--force']), {
    pos: ['init', 'a.pdf', 'dir'],
    opt: { images: 'media', force: true },
  })
  assert.deepEqual(parseArgs([]), { pos: [], opt: {} })
})

test('canvasOf 给出画布像素，非法画幅报错', () => {
  assert.deepEqual(canvasOf('16:9'), [1920, 1080])
  assert.deepEqual(canvasOf('9:16'), [1080, 1920])
  assert.deepEqual(canvasOf(undefined, '16:9'), [1920, 1080])
  assert.throws(() => canvasOf('21:9'), /aspect 只能是/)
})

test('which 找不到不存在的命令', () => {
  assert.equal(which('vw-definitely-not-a-real-binary-xyz'), false)
})
