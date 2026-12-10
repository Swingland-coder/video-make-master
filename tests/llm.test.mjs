import test from 'node:test'
import assert from 'node:assert/strict'
import { extractJSON } from '../lib/llm.mjs'

test('extractJSON 解析围栏代码块', () => {
  assert.deepEqual(extractJSON('```json\n{"a":1}\n```'), { a: 1 })
  assert.deepEqual(extractJSON('```\n[1,2,3]\n```'), [1, 2, 3])
})

test('extractJSON 容忍前后噪声', () => {
  assert.deepEqual(extractJSON('好的，结果如下：{"a":[1,2]} 以上。'), { a: [1, 2] })
})

test('extractJSON 不被字符串里的括号骗到', () => {
  assert.deepEqual(extractJSON('{"a":"}","b":"{"}'), { a: '}', b: '{' })
  assert.deepEqual(extractJSON('{"a":"引号\\"在里面"}'), { a: '引号"在里面' })
})

test('extractJSON 拒绝不完整或没有 JSON 的输出', () => {
  assert.throws(() => extractJSON('{"a":1'), /JSON 不完整/)
  assert.throws(() => extractJSON('完全没有 JSON'), /输出中没有 JSON/)
})
