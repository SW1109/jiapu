import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../src/model.mjs'
import { diffBooks, restoreSingleRecord } from '../src/diff.mjs'

const baseBook = () => ({
  title: '族谱甲',
  rows: [
    { id: 'p1', name: '张一', gen: 1, sex: '男', parent: '', rank: '始祖', bio: '旧生平', partners: [], review: '' },
    { id: 'p2', name: '张二', gen: 2, sex: '男', parent: 'p1', rank: '长子', bio: '旧二', partners: [], review: '' },
    { id: 'p3', name: '张三', gen: 2, sex: '女', parent: 'p1', rank: '长女', bio: '待删', partners: [], review: '' },
  ],
  relations: [{ from: 'p2', to: 'p1', type: 'father', note: '谱载', pending: false }],
})

test('diffBooks 识别改动字段、删除与新增人物及元数据变化', () => {
  const target = baseBook()
  const current = baseBook()
  current.title = '族谱乙'
  current.rows[0].bio = '新生平'
  current.rows[1].bio = '新二'
  current.rows.splice(2, 1) // 删除 p3
  current.rows.push({
    id: 'p4',
    name: '张四',
    gen: 2,
    sex: '男',
    parent: 'p1',
    rank: '次子',
    bio: '',
    partners: [],
    review: '',
  })

  const diff = diffBooks(current, target)
  assert.deepEqual(
    diff.changed.map((c) => c.id),
    ['p1', 'p2'],
  )
  assert.equal(diff.changed[0].fields[0].label, '生平')
  assert.deepEqual(
    diff.removedInCurrent.map((r) => r.id),
    ['p3'],
  )
  assert.deepEqual(
    diff.addedInCurrent.map((r) => r.id),
    ['p4'],
  )
  assert.ok(diff.metaChanged.includes('谱名'))
})

test('restoreSingleRecord 仅恢复指定人物且保留其他修改，并阻止删除仍有子女的节点', () => {
  const target = baseBook()
  const current = baseBook()
  current.rows[0].bio = 'p1 最新改动'
  current.rows[1].bio = 'p2 最新改动'
  current.rows.splice(2, 1) // 删除 p3

  // 仅恢复 p1，p2 的最新改动仍须保留
  const afterP1 = restoreSingleRecord(current, target, 'p1')
  validate(afterP1)
  assert.equal(afterP1.rows.find((r) => r.id === 'p1').bio, '旧生平')
  assert.equal(afterP1.rows.find((r) => r.id === 'p2').bio, 'p2 最新改动')

  // 仅找回 p3
  const afterP3 = restoreSingleRecord(afterP1, target, 'p3')
  validate(afterP3)
  assert.ok(afterP3.rows.some((r) => r.id === 'p3'))
  assert.equal(afterP3.rows.find((r) => r.id === 'p2').bio, 'p2 最新改动')

  // 若目标仅在 current 存在且仍有子女，拒绝移除
  const withoutP1 = structuredClone(target)
  withoutP1.rows = withoutP1.rows.filter((r) => r.id !== 'p1')
  assert.throws(() => restoreSingleRecord(target, withoutP1, 'p1'), /子女/)
})
