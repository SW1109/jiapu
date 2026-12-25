import test from 'node:test'
import assert from 'node:assert/strict'
import { validate } from '../src/model.mjs'
import { exportGedcom, parseGedcom } from '../src/gedcom.mjs'

test('GEDCOM 7 导出与导入往返，保留中文、生卒、墓葬、字号、多行生平、@ 转义及配偶附记', () => {
  const book = {
    title: '陈氏测试谱',
    rows: [
      {
        id: 'A1',
        name: '陈远山',
        gen: 1,
        sex: '男',
        parent: '',
        rank: '始祖',
        bio: '第一行生平\n@联系注记',
        partners: [{ name: '赵氏', kind: '配', bio: '贤淑' }],
        review: '',
        story: { alias: '明远', birthplace: '浙江杭州', portrait: '', events: [] },
        vital: { birthDate: '1900-01-01', deathDate: '1980', calendar: '公历', burial: '祖山南坡' },
      },
      {
        id: 'A2',
        name: '陈云',
        gen: 2,
        sex: '女',
        parent: 'A1',
        rank: '长女',
        bio: '次代记载',
        partners: [],
        review: '',
      },
      {
        id: 'A3',
        name: '陈云',
        gen: 2,
        sex: '男',
        parent: 'A1',
        rank: '长子',
        bio: '同名另一人',
        partners: [],
        review: '',
      },
    ],
  }
  const ged = exportGedcom(book)
  assert.match(ged, /^0 HEAD\n1 GEDC\n2 VERS 7\.0/)
  assert.match(ged, /@@联系注记/)
  assert.match(ged, /0 TRLR\n$/)

  const parsed = parseGedcom(ged, '默认标题')
  validate(parsed.book)
  assert.equal(parsed.book.title, '陈氏测试谱')
  // 3 位主人物 + 1 位未关联配偶附记（赵氏）
  assert.equal(parsed.book.rows.length, 4)

  const a1 = parsed.book.rows.find((r) => r.id === 'A1')
  assert.equal(a1.name, '陈远山')
  assert.equal(a1.story.alias, '明远')
  assert.equal(a1.story.birthplace, '浙江杭州')
  assert.equal(a1.vital.birthDate, '1900-01-01')
  assert.equal(a1.vital.deathDate, '1980')
  assert.equal(a1.vital.burial, '祖山南坡')
  assert.equal(a1.vital.calendar, '公历')
  assert.equal(a1.rank, '始祖')
  assert.match(a1.bio, /@联系注记/)

  const twins = parsed.book.rows.filter((r) => r.name === '陈云')
  assert.equal(twins.length, 2)
  assert.notEqual(twins[0].id, twins[1].id)
  assert.ok(parsed.warnings.some((w) => w.includes('同名')))
})

test('GEDCOM 遇到上代环路或未知标签时安全容错并输出 warnings', () => {
  const cyclic = `0 HEAD
1 GEDC
2 VERS 7.0
0 @I1@ INDI
1 NAME 甲
1 SEX M
1 _CUSTOM 忽略值
0 @I2@ INDI
1 NAME 乙
1 SEX M
0 @F1@ FAM
1 HUSB @I1@
1 CHIL @I2@
0 @F2@ FAM
1 HUSB @I2@
1 CHIL @I1@
0 TRLR`
  const { book, warnings } = parseGedcom(cyclic, '环路谱')
  validate(book)
  assert.ok(warnings.some((w) => w.includes('_CUSTOM')))
  assert.ok(warnings.some((w) => w.includes('循环') || w.includes('环路')))
  assert.ok(book.rows.some((r) => r.review))
})
