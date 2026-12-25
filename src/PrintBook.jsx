import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Printer } from 'lucide-react'
import { cn } from './book.mjs'
import { chronicle } from './archive.mjs'
import { poemChars } from './heritage.mjs'
import { indexRows } from './model.mjs'
import { sanitizeBookForReadOnly } from './privacy.mjs'
import './print.css'

export default function PrintBook({ book, index, readOnly, close }) {
  const [branchId, setBranchId] = useState('')
  const [fromGen, setFromGen] = useState('')
  const [toGen, setToGen] = useState('')
  const [includeIntro, setIncludeIntro] = useState(true)
  const [includeLineage, setIncludeLineage] = useState(true)
  const [includeChronicle, setIncludeChronicle] = useState(true)
  const [maskPrivate, setMaskPrivate] = useState(true)
  const [orientation, setOrientation] = useState('portrait')
  const validBranchId = branchId && index.roots.some((r) => r.id === branchId) ? branchId : ''
  useEffect(() => {
    if (branchId && !validBranchId) setBranchId('')
  }, [branchId, validBranchId])

  const availableGens = useMemo(() => {
    const scope = validBranchId ? book.rows.filter((r) => index.branch.get(r.id) === validBranchId) : book.rows
    return [...new Set(scope.map((r) => r.gen))].sort((a, b) => a - b)
  }, [book.rows, index, validBranchId])

  useEffect(() => {
    if (fromGen && !availableGens.includes(Number(fromGen))) setFromGen('')
    if (toGen && !availableGens.includes(Number(toGen))) setToGen('')
  }, [availableGens, fromGen, toGen])

  const loRaw = fromGen ? Number(fromGen) : null
  const hiRaw = toGen ? Number(toGen) : null
  const lo = loRaw != null && hiRaw != null ? Math.min(loRaw, hiRaw) : loRaw
  const hi = loRaw != null && hiRaw != null ? Math.max(loRaw, hiRaw) : hiRaw

  const printData = useMemo(() => {
    const source =
      !readOnly && maskPrivate
        ? sanitizeBookForReadOnly({
            ...book,
            privacy: { hideLivingDetails: true, hideReviewNotes: true, hideSourcePdf: false },
          })
        : book
    const idx = indexRows(source.rows, source.relations)
    const rows = source.rows.filter(
      (r) =>
        (!validBranchId || idx.branch.get(r.id) === validBranchId) &&
        (lo == null || r.gen >= lo) &&
        (hi == null || r.gen <= hi),
    )
    const byGen = new Map()
    for (const r of rows) {
      if (!byGen.has(r.gen)) byGen.set(r.gen, [])
      byGen.get(r.gen).push(r)
    }
    const generations = [...byGen.entries()].sort(([a], [b]) => a - b)
    const events = chronicle(source)
    return { source, idx, rows, generations, events }
  }, [book, readOnly, maskPrivate, validBranchId, lo, hi])

  const genRangeText =
    lo != null && hi != null
      ? ` · 第${cn(lo)}世至第${cn(hi)}世`
      : lo != null
        ? ` · 自第${cn(lo)}世起`
        : hi != null
          ? ` · 至第${cn(hi)}世止`
          : ''

  const branchRoot = validBranchId ? index.ids.get(validBranchId) : null
  const poem = poemChars(printData.source.intro?.poem || '')
  const today = new Date().toLocaleDateString('zh-CN')

  return (
    <div className="printView" data-orient={orientation}>
      <style>{`@media print { @page { size: A4 ${orientation}; margin: 14mm 12mm; } }`}</style>
      <div className="printBar noPrint">
        <button onClick={close}>
          <ArrowLeft />
          返回
        </button>
        <select aria-label="打印范围" value={validBranchId} onChange={(e) => setBranchId(e.target.value)}>
          <option value="">整本族谱</option>
          {index.roots.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} 支系（{index.size.get(p.id)} 人）
            </option>
          ))}
        </select>
        {availableGens.length > 1 && (
          <>
            <select aria-label="起始世代" value={fromGen} onChange={(e) => setFromGen(e.target.value)}>
              <option value="">自首世起</option>
              {availableGens.map((g) => (
                <option key={g} value={g}>
                  第{cn(g)}世
                </option>
              ))}
            </select>
            <select aria-label="结束世代" value={toGen} onChange={(e) => setToGen(e.target.value)}>
              <option value="">至末世止</option>
              {availableGens.map((g) => (
                <option key={g} value={g}>
                  第{cn(g)}世
                </option>
              ))}
            </select>
          </>
        )}
        <select aria-label="纸张方向" value={orientation} onChange={(e) => setOrientation(e.target.value)}>
          <option value="portrait">纵向 A4</option>
          <option value="landscape">横向 A4</option>
        </select>
        <label className="printOpt">
          <input type="checkbox" checked={includeIntro} onChange={(e) => setIncludeIntro(e.target.checked)} />
          卷首字辈
        </label>
        <label className="printOpt">
          <input
            type="checkbox"
            checked={includeLineage}
            onChange={(e) => setIncludeLineage(e.target.checked)}
          />
          逐世世系表
        </label>
        <label className="printOpt">
          <input
            type="checkbox"
            checked={includeChronicle}
            onChange={(e) => setIncludeChronicle(e.target.checked)}
          />
          大事记
        </label>
        {!readOnly && (
          <label className="printOpt">
            <input type="checkbox" checked={maskPrivate} onChange={(e) => setMaskPrivate(e.target.checked)} />
            脱敏在世与私密
          </label>
        )}
        <button className="primary push" onClick={() => window.print()}>
          <Printer />
          打印 / 存为 PDF
        </button>
      </div>

      <article className="printSheet">
        <header className="printCover">
          <h1>{printData.source.title}</h1>
          {printData.source.intro?.subtitle && <p className="printSub">{printData.source.intro.subtitle}</p>}
          {printData.source.intro?.motto && <p className="printMotto">{printData.source.intro.motto}</p>}
          <p className="printMeta">
            范围：{branchRoot ? `${branchRoot.name} 支系` : '全谱'}
            {genRangeText} · 共 {printData.rows.length} 条记录 · {printData.generations.length} 个世代 · 印制日期：{today}
            {(readOnly || maskPrivate) && ' · 已启用隐私脱敏'}
          </p>
        </header>

        {includeIntro &&
          (printData.source.intro?.summary || printData.source.intro?.rules || poem.length > 0) && (
            <section className="printSection">
              <h2>卷首与字辈</h2>
              {printData.source.intro?.summary && (
                <div className="printBlock">
                  <h3>族谱简介</h3>
                  <p className="printPre">{printData.source.intro.summary}</p>
                </div>
              )}
              {poem.length > 0 && (
                <div className="printBlock">
                  <h3>
                    字辈诗
                    {printData.source.intro?.firstGen
                      ? `（自第${cn(printData.source.intro.firstGen)}世起）`
                      : ''}
                  </h3>
                  <p className="printPoem">{poem.join('　')}</p>
                  {printData.source.intro?.generationNote && (
                    <p className="printNote">{printData.source.intro.generationNote}</p>
                  )}
                </div>
              )}
              {printData.source.intro?.rules && (
                <div className="printBlock">
                  <h3>家规家训</h3>
                  <p className="printPre">{printData.source.intro.rules}</p>
                </div>
              )}
            </section>
          )}

        {includeLineage && (
          <section className="printSection">
            <h2>逐世世系表</h2>
            {!printData.generations.length && <p className="printNote">当前范围暂无世系记录。</p>}
            {printData.generations.map(([gen, members]) => (
              <div className="printGenGroup" key={gen}>
                <h3 className="printGenTitle">
                  第{cn(gen)}世（本世 {members.length} 人）
                </h3>
                <div className="printGrid">
                  {members.map((p) => {
                    const parent = printData.idx.ids.get(p.parent)
                    const vitalText = [
                      p.vital?.birthDate && `生：${p.vital.birthDate}`,
                      p.vital?.deathDate && `卒：${p.vital.deathDate}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')
                    return (
                      <div className="printEntry" key={p.id}>
                        <div className="printEntryHead">
                          <strong>{p.name}</strong>
                          <span>
                            {p.sex}
                            {p.rank ? ` · ${p.rank}` : ''} · 编号 {p.id}
                          </span>
                          {p.page && <span className="printPage">原页 {p.page}</span>}
                        </div>
                        <div className="printEntryMeta">
                          上代：{parent ? `${parent.name}（${parent.id}）` : '未关联'}
                          {p.story?.alias ? ` · 字号：${p.story.alias}` : ''}
                          {p.story?.birthplace ? ` · 籍贯：${p.story.birthplace}` : ''}
                        </div>
                        {(vitalText || p.vital?.burial) && (
                          <div className="printEntryMeta">
                            {vitalText}
                            {vitalText && p.vital?.calendar && p.vital.calendar !== '未详'
                              ? `（${p.vital.calendar}）`
                              : ''}
                            {p.vital?.burial ? `${vitalText ? ' · ' : ''}墓葬：${p.vital.burial}` : ''}
                          </div>
                        )}
                        {p.bio && <p className="printEntryBio">{p.bio}</p>}
                        {p.partners.length > 0 && (
                          <div className="printPartners">
                            {p.partners.map((a, i) => (
                              <div key={i}>
                                <b>
                                  {a.kind} {a.name}
                                </b>
                                {a.bio ? `：${a.bio}` : ''}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </section>
        )}

        {includeChronicle && printData.events.length > 0 && (
          <section className="printSection">
            <h2>家族大事记</h2>
            <table className="printTable">
              <thead>
                <tr>
                  <th>年代</th>
                  <th>类别</th>
                  <th>事项与说明</th>
                  <th>原页</th>
                </tr>
              </thead>
              <tbody>
                {printData.events.map((e, i) => (
                  <tr key={i}>
                    <td>{e.date || '未详'}</td>
                    <td>{e.category}</td>
                    <td>
                      <strong>{e.title}</strong>
                      {e.note ? ` — ${e.note}` : ''}
                    </td>
                    <td>{e.pages?.length ? e.pages.join('、') : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </article>
    </div>
  )
}
