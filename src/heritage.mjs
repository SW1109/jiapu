export const emptyIntro = {
  subtitle: '',
  summary: '',
  motto: '',
  poem: '',
  firstGen: null,
  generationNote: '',
  timeline: [],
  chapters: [],
  branchIds: [],
  branchNote: '',
  rules: '',
  rulesPage: null,
}

export function validateIntro(intro) {
  if (!intro || typeof intro !== 'object' || Array.isArray(intro)) throw Error('族谱简介格式错误')
  const short = (s, max) => typeof s === 'string' && s.length <= max
  for (const [field, max] of Object.entries({
    subtitle: 100,
    summary: 3000,
    motto: 100,
    poem: 200,
    generationNote: 300,
    rules: 1800,
    branchNote: 300,
  })) {
    if (intro[field] !== undefined && !short(intro[field], max)) throw Error('简介内容格式错误或字数超出限制')
  }
  if (
    intro.firstGen != null &&
    (!Number.isInteger(intro.firstGen) || intro.firstGen < 1 || intro.firstGen > 200)
  )
    throw Error('请检查字辈起始世代')
  if (
    intro.branchIds !== undefined &&
    (!Array.isArray(intro.branchIds) ||
      intro.branchIds.length > 500 ||
      intro.branchIds.some((id) => !short(id, 200) || !id))
  )
    throw Error('请检查房支编号')
  if (
    intro.rulesPage != null &&
    (!Number.isInteger(intro.rulesPage) || intro.rulesPage < 1 || intro.rulesPage > 100000)
  )
    throw Error('请检查家训页码')
  for (const key of ['timeline', 'chapters']) {
    const list = intro[key] === undefined ? [] : intro[key]
    if (!Array.isArray(list) || list.length > 500) throw Error('请检查沿革与目录格式')
    let last = 0
    for (const v of list) {
      if (!v || !short(v.title, 120) || !v.title.trim()) throw Error('请填写章节或沿革标题')
      if (key === 'timeline' && (!short(v.date, 30) || !short(v.note, 500)))
        throw Error('请检查沿革年代和说明')
      if (key === 'chapters' || v.page != null) {
        if (!Number.isInteger(v.page) || v.page < 1 || v.page > 100000) throw Error('原谱页码无效')
        if (key === 'chapters' && v.page <= last) throw Error('请按原谱页码从小到大填写目录，每页一个标题')
        last = v.page
      }
    }
  }
}

export function poemChars(poem = '') {
  return Array.from(poem.replace(/[\s\p{P}]/gu, ''))
}

// 统计全谱最高频姓氏及各世有效姓名首字（辈字），反推字辈诗首字对应的世代
export function inferFirstGen(poem, rows) {
  const chars = poemChars(poem)
  if (!chars.length || !Array.isArray(rows) || !rows.length) return null
  const surnameCounts = new Map()
  for (const r of rows) {
    if (!r?.name) continue
    const ch = Array.from(r.name.trim())[0]
    if (ch && !/^[名不未长次三四五六七八九十之]/.test(ch)) {
      surnameCounts.set(ch, (surnameCounts.get(ch) || 0) + 1)
    }
  }
  const surname = [...surnameCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  if (!surname) return null

  const valid = []
  for (const r of rows) {
    if (!r?.name || !Number.isInteger(r.gen)) continue
    const trimmed = r.name.trim()
    const rest = trimmed.startsWith(surname) ? trimmed.slice(surname.length) : ''
    if (rest.length >= 2 && !/^(名讳|不详|未详|长|次|三|四|五|六|七|八|九|之)/.test(rest)) {
      valid.push({ gen: r.gen, ch: Array.from(rest)[0] })
    }
  }
  if (valid.length < 3) return null

  let bestStart = null
  let bestScore = 0
  let secondScore = 0
  for (let start = 1; start <= 60; start++) {
    let score = 0
    for (const { gen, ch } of valid) {
      const idx = gen - start
      if (idx >= 0 && idx < chars.length && chars[idx] === ch) score++
    }
    if (score > bestScore) {
      secondScore = bestScore
      bestScore = score
      bestStart = start
    } else if (score > secondScore) {
      secondScore = score
    }
  }
  if (bestScore >= 3 && (bestScore >= secondScore * 1.5 || bestScore - secondScore >= 3)) {
    return bestStart
  }
  return null
}

// Only accept explicit four-digit birth years. Prefer structured vital.birthDate before falling back to bio text.
function parseYearDigits(str) {
  const year = Number(
    str.replace(/[零○]/g, '〇').replace(/[〇一二三四五六七八九]/g, (c) => '〇一二三四五六七八九'.indexOf(c)),
  )
  return year >= 1000 && year <= new Date().getFullYear() ? year : null
}
export function birthYear(p) {
  const rawVital = p.vital?.birthDate?.replace(/\s/g, '')
  if (rawVital) {
    const vm = rawVital.match(/^([一二三四五六七八九〇零○0-9]{4})(?:年|[-/.]|$)/u)
    if (vm) {
      const y = parseYearDigits(vm[1])
      if (y) return y
    }
  }
  const text = (p.bio || '').replace(/\s/g, '')
  const m = text.match(/(?:^|[^子女妻夫父母])生[于於]([一二三四五六七八九〇零○0-9]{4})年/u)
  if (!m) return null
  return parseYearDigits(m[1])
}
export const sexKey = (p) => (p.sex === '男' || p.sex === '女' ? p.sex : '未详')
export function summarize(rows) {
  const years = new Map(),
    generations = new Map(),
    sex = { 男: 0, 女: 0, 未详: 0 }
  let dated = 0,
    linked = 0,
    withBio = 0,
    withPartner = 0,
    withPage = 0
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1)
  for (const p of rows) {
    const y = birthYear(p)
    add(generations, p.gen)
    if (y) {
      dated++
      add(years, Math.floor(y / 10) * 10)
    }
    sex[sexKey(p)]++
    if (p.parent) linked++
    if (p.bio.trim()) withBio++
    if (p.partners.length) withPartner++
    if (p.page) withPage++
  }
  const pairs = (map) => [...map].sort(([x], [y]) => x - y)
  return {
    generations: pairs(generations),
    decades: pairs(years),
    sex,
    dated,
    linked,
    withBio,
    withPartner,
    withPage,
  }
}
