import test from 'node:test'
import assert from 'node:assert/strict'
import { birthYear, poemChars, summarize } from '../src/heritage.mjs'
import { validate, indexRows } from '../src/model.mjs'
import { analyze, filterRows } from '../src/research.mjs'
import { textRows, sample } from '../src/imports.mjs'

test('旧谱兼容，目录升序，校验字辈、房支、沿革和来源页', () => {
  const book = { title: '测试谱', rows: textRows(sample) }
  validate(book)
  const intro = {
    subtitle: '卷一',
    firstGen: 1,
    poem: '甲乙，丙丁。',
    chapters: [{ title: '第一章', page: 1 }],
    branchIds: ['A1'],
    timeline: [{ date: '明初', title: '迁居', note: '据载', page: 5 }],
  }
  validate({ ...book, intro })
  assert.equal(poemChars('甲乙， 丙丁。\n𠀀').join(''), '甲乙丙丁𠀀')
  for (const wrong of [
    { firstGen: 0 },
    { chapters: null },
    {
      chapters: [
        { title: '序', page: 2 },
        { title: '源流', page: 1 },
      ],
    },
    { timeline: [{ title: '空缺' }] },
    { branchIds: [null] },
    { summary: [] },
    { rulesPage: -1 },
  ])
    assert.throws(() => validate({ ...book, intro: { ...intro, ...wrong } }))
})

test('出生年代仅取生平明确的中阿文年份，忽略年号、配偶和行文中的其他年份', () => {
  for (const [bio, year] of [
    ['字如一 生于一九 八〇 年', 1980],
    ['生於二零零五年', 2005],
    ['生于 1994 年', 1994],
    ['生于二○一二年', 2012],
    ['享年七十二岁', null],
    ['生于光绪二十年', null],
    ['长子生于一九零四年', null],
    ['2004年迁居', null],
    ['生于9999年', null],
  ]) {
    assert.equal(birthYear({ bio }), year)
  }
  const rows = textRows(sample)
  rows[0].bio = '生于一九二二年'
  rows[0].partners = [{ name: '周氏', kind: '配', bio: '生于一九二〇年' }]
  rows[1].sex = '未详'
  const counts = summarize(rows)
  assert.deepEqual(counts.decades, [[1920, 1]])
  assert.deepEqual(counts.sex, { 男: 1, 女: 0, 未详: 1 })
  assert.equal(counts.withPartner, 1)
  assert.equal(counts.linked, 1)
  const query = (f) => filterRows(rows, indexRows(rows), analyze(rows), { q: '', ...f }).map((p) => p.id)
  assert.deepEqual(query({ decade: 1920, branch: 'A1', sex: '男' }), ['A1'])
  assert.deepEqual(query({ sex: '未详' }), ['A2'])
  assert.deepEqual(query({ decade: 1920, sex: '未详' }), [])
})
