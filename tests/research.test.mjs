import test from 'node:test'
import assert from 'node:assert/strict'
import { indexRows, validate } from '../src/model.mjs'
import { analyze, relationship, filterRows, match, normalizeSearchText } from '../src/research.mjs'
import { textRows, exportList } from '../src/imports.mjs'
import Papa from 'papaparse'
const rows = textRows(`编号,姓名,世代,上代编号,排行,配偶
1,张明,1,,,林氏
2,张安,2,1,嗣子,
3,张宁,2,1,次子,
4,张远,3,2,长子,
5,张远,3,3,之子,
6,长女,3,2,长女,
7,长女,3,3,长女,
8,张敏,2,,,`)
rows[4].review = '待核原页'
const index = indexRows(validate({ title: '测试谱', rows }).rows)
const stats = analyze(rows)
test('亲缘按编号追溯两侧路径，标出嗣承边与待核对记录', () => {
  const r = relationship(index, '4', '5')
  assert.equal(r.common.id, '1')
  assert.deepEqual(
    r.path.map((p) => p.id),
    ['4', '2', '1', '3', '5'],
  )
  assert.equal(r.kind, '旁系')
  assert.equal(r.up, 2)
  assert.equal(r.down, 2)
  assert.ok(r.adopted && r.review)
  assert.equal(relationship(index, '2', '3').kind, '同一上代')
  assert.equal(relationship(index, '4', '6').adopted, false)
})
test('区分直系方向、同一记录和暂未连通的两支', () => {
  const down = relationship(index, '1', '4')
  assert.equal(down.kind, '直系')
  assert.equal(down.down, 2)
  assert.equal(down.up, 0)
  assert.deepEqual(relationship(index, '4', '1').path, down.path.slice().reverse())
  assert.equal(relationship(index, '4', '4').kind, '同一条记录')
  assert.equal(relationship(index, '8', '3'), null)
  assert.equal(relationship(index, '8', 'missing'), null)
})
test('支系与世代统计，称谓单列，组合筛选保留同名者', () => {
  assert.deepEqual(stats.generations, [
    [1, 1],
    [2, 3],
    [3, 4],
  ])
  assert.equal(stats.partners, 1)
  assert.equal(index.size.get('1'), 7)
  const list = (filters) => filterRows(rows, index, stats, { q: '', ...filters }).map((p) => p.id)
  assert.deepEqual(list({ check: 'same' }), ['4', '5'])
  assert.deepEqual(list({ check: 'unknown' }), ['6', '7'])
  assert.deepEqual(list({ branch: '1', gen: 3, check: 'review' }), ['5'])
  assert.deepEqual(list({ branch: '8', check: 'root' }), ['8'])
  assert.deepEqual(list({ q: '林氏' }), ['1'])
  assert.deepEqual(analyze([]).generations, [])
})
test('繁简与异体字规范化检索，编号大小写不敏感，并统计在世或私密记录', () => {
  assert.equal(normalizeSearchText('陳遠山'), '陈远山')
  assert.equal(normalizeSearchText('張長安'), '张长安')
  assert.equal(normalizeSearchText('遷徙譜載孫廣東'), '迁徙谱载孙广东')
  const sampleRow = {
    id: 'Ab12',
    name: '陳遠山',
    gen: 1,
    sex: '男',
    parent: '',
    rank: '',
    bio: '',
    review: '',
    partners: [{ name: '葉氏', kind: '配', bio: '' }],
    story: { alias: '明華', birthplace: '廣東', portrait: '', events: [] },
    living: true,
  }
  assert.equal(match(sampleRow, '陈远山'), true)
  assert.equal(match(sampleRow, '叶氏'), true)
  assert.equal(match(sampleRow, '明华'), true)
  assert.equal(match(sampleRow, '广东'), true)
  assert.equal(match(sampleRow, 'ab12'), true)
  assert.equal(match(sampleRow, '王五'), false)
  const localStats = analyze([sampleRow])
  assert.equal(localStats.checks.find((c) => c.id === 'protected').count, 1)
})
test('筛选名录导出可用电子表格打开，保留引号、逗号和换行并转义公式', () => {
  const csv = exportList([{ ...rows[0], name: '=1+2', bio: '第一行,"甲"\n第二行' }])
  assert.ok(csv.startsWith('\ufeff'))
  const { data } = Papa.parse(csv, { header: true })
  assert.equal(data.length, 1)
  assert.equal(data[0].姓名, "'=1+2")
  assert.equal(data[0].生平, '第一行,"甲"\n第二行')
  assert.equal(data[0].配偶, '林氏')
})
