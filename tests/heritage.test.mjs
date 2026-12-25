import test from 'node:test'
import assert from 'node:assert/strict'
import { birthYear, inferFirstGen, poemChars, summarize } from '../src/heritage.mjs'
import { validate, indexRows } from '../src/model.mjs'
import { analyze, filterRows } from '../src/research.mjs'
import { textRows, sample, exportList } from '../src/imports.mjs'
import Papa from 'papaparse'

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

test('结构化生卒、历法与墓葬校验、年份优先提取及表格往返', () => {
  const rows = textRows(
    '编号,姓名,世代,出生日期,卒年,历法,墓葬\nB1,林岳,1,1928-06-18,2005,公历,祖山南坡\nB2,林川,2,光绪二十年,,农历,',
  )
  rows[1].bio = '生于1894年'
  validate({ title: '生卒测试', rows })
  assert.equal(birthYear(rows[0]), 1928)
  assert.equal(birthYear(rows[1]), 1894)
  assert.equal(rows[0].vital.calendar, '公历')
  assert.equal(rows[0].vital.burial, '祖山南坡')

  const csv = exportList(rows)
  const parsed = Papa.parse(csv, { header: true }).data
  assert.equal(parsed[0].出生日期, '1928-06-18')
  assert.equal(parsed[0].卒年, '2005')
  assert.equal(parsed[0].历法, '公历')
  assert.equal(parsed[0].墓葬, '祖山南坡')

  for (const bad of [
    { calendar: '火星历' },
    { birthDate: 'x'.repeat(61) },
    { burial: 'y'.repeat(201) },
    [],
  ]) {
    assert.throws(() => validate({ title: '非法生卒', rows: [{ ...rows[0], vital: bad }] }), /生卒/)
  }
})

test('inferFirstGen 根据全谱高频姓氏与辈字反推字辈诗首字世代', () => {
  const poem = '克广传子怀洪德万世金'
  const sampleRows = [
    { name: '王克明', gen: 13 },
    { name: '王克诚', gen: 13 },
    { name: '王广海', gen: 14 },
    { name: '王传训', gen: 15 },
    { name: '王子琴', gen: 16 },
    { name: '王怀俊', gen: 17 },
    { name: '名讳不详', gen: 7 },
  ]
  assert.equal(inferFirstGen(poem, sampleRows), 13)
  assert.equal(inferFirstGen(poem, sampleRows.slice(0, 2)), null)
  assert.equal(inferFirstGen('', sampleRows), null)
})
