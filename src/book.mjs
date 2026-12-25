const variants = Object.fromEntries(
  [...'⺠⻜⻙⻰⻔⻁⻨⻝⻚⻢⻛⻘⻩⻥⻬⺒⻓⻋'].map((c, i) => [c, '民飞韦龙门虎麦食页马风青黄鱼齐巳长车'[i]]),
)
export const clean = (str) =>
  str
    .normalize('NFKC')
    .replace(/\s|\0/g, '')
    .replace(/[⺀-⻿]/g, (c) => variants[c] || c)
const nums = '〇一二三四五六七八九'
export function cn(n) {
  return n > 99
    ? String(n)
    : n < 10
      ? nums[n]
      : (n >= 20 ? nums[Math.floor(n / 10)] : '') + '十' + nums[n % 10].replace('〇', '')
}
export function int(s) {
  return Number(
    s
      .replace(/世/g, '')
      .replace(/^十/, '一十')
      .replace(/十$/, '十〇')
      .replace('十', '')
      .replace(/[〇一二三四五六七八九]/g, (c) => nums.indexOf(c)),
  )
}
export function itemsOf(page, layer) {
  return layer.items
    .filter((a) => a.str?.trim())
    .map(({ str, transform: t }) => [str, t[4], page.view[3] - t[5], Math.hypot(t[0], t[1])])
}
// Match each heading to its own vertical column. Use the printed folio, not
// the file page, for "上" references. Body text may continue on a new page.
export function parseBook(pages) {
  let rows = [],
    person,
    current,
    generation = 0,
    surname = '',
    changes = []
  for (const [i, page] of pages.entries()) {
    const items = page.items.map(([s, x, y, f]) => [clean(s), x, Math.round(y), Math.round(f)])
    const title = items.find(([s, x, y, f]) => y === 85 && f === 18 && /氏宗谱$/.test(s))
    if (
      !title ||
      !items.some(([s, x, y, f]) => y === 206 && f === 14 && /派下[一二三四五六七八九十]+世$/.test(s))
    )
      continue
    surname = title[0].split('氏')[0]
    const folio = int(items.find(([s, x, y, f]) => x === title[1] && y > 680 && f === 14)?.[0] || '')
    const heads = []
    for (const [s, x, y, f] of items) {
      if (f === 8 && y === 119 && /^上\d+/.test(s)) heads.push({ x, page: Number(s.slice(1)), text: [] })
      if ((f === 12 || f === 10) && y < 110 && heads.length) heads.at(-1).text.push(s)
    }
    for (const [s, x, y, f] of items) {
      if (f === 16 && /世$/.test(s)) {
        generation = int(s)
        changes.push([i + 1, generation])
        continue
      }
      if (f === 22 && y === 135) {
        const head = heads.find((h) => Math.abs(x - h.x - 9) < 6)
        const rank = head?.text.at(-1) || '',
          father = head?.text.slice(0, -1).join('') || ''
        person = {
          id: 'p' + (rows.length + 1),
          name: /^名讳|^王氏$|^[长次三四五六七八九]?女$/.test(s) ? s : surname + s,
          raw: s,
          gen: generation,
          sex: rank.endsWith('女') ? '女' : '男',
          rank,
          father,
          ref: head?.page,
          folio,
          page: i + 1,
          parent: '',
          partners: [],
          bio: '',
          review: '',
        }
        rows.push(person)
        current = person
      } else if (f === 22 && y === 183 && person) {
        current = { name: s, kind: '配', bio: '', page: i + 1 }
        person.partners.push(current)
      } else if (f === 22 && y === 159 && current && current !== person) current.kind = s
      else if (f === 14 && x !== title[1] && s && current) {
        if (y === 175 && /^配[继原]$/.test(s) && current !== person) current.kind = s[1] + '配'
        else current.bio += (current.bio ? ' ' : '') + s
      }
    }
  }
  for (const r of rows) {
    if (!r.ref) continue
    let options = rows.filter((p) => p.gen === r.gen - 1 && p.raw === r.father && p.folio === r.ref)
    if (r.rank === '嗣孙') {
      r.review = '嗣孙跨代，回指谱页 ' + r.ref + '，请对照正文核实'
      continue
    }
    if (options.length > 1) {
      const exact = options.filter((p) => [p, ...p.partners].some((a) => a.bio.split(' ').includes(r.raw)))
      if (exact.length === 1) {
        options = exact
        r.review = '同页同名，已按子女记载匹配，请复核'
      }
    }
    if (options.length === 1) r.parent = options[0].id
    else
      r.review = '父名 ' + r.father + ' · 谱页 ' + r.ref + '，' + (options.length ? '同页同名' : '回指未匹配')
  }
  return { title: surname + '氏宗谱', rows, changes }
}
