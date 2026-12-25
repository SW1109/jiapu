import React, { useState, useRef, useEffect } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  Upload,
  FileDown,
  History,
  ClipboardCheck,
  BookOpen,
  Printer,
  Trash2,
} from 'lucide-react'
import { base64, sample, readFile, textRows } from './imports.mjs'
import { validate } from './model.mjs'
import { cn } from './book.mjs'
import { defaultPrivacy } from './privacy.mjs'
import { SuggestionReview } from './Suggestions.jsx'
import { exportGedcom } from './gedcom.mjs'
import { diffBooks, restoreSingleRecord } from './diff.mjs'
export function download(name, body) {
  const href = URL.createObjectURL(new Blob([body], { type: 'application/octet-stream' })),
    a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 5000)
}
export function Manage({
  book,
  state,
  save,
  request,
  busy,
  review,
  index,
  openPerson,
  printBook,
  extractIntro,
  extracting,
  onPendingChange,
}) {
  const [status, msg] = useState(''),
    [error, fail] = useState(''),
    [proposal, preview] = useState(),
    [text, paste] = useState(''),
    [title, rename] = useState(book.title),
    [privacy, setPrivacy] = useState(() => ({ ...defaultPrivacy, ...book.privacy })),
    [history, list] = useState([]),
    [diffView, setDiffView] = useState(null),
    [offset, move] = useState(0)
  const file = useRef()
  const reviewCount = book.rows.filter((p) => p.review).length
  const livingCount = book.rows.filter((p) => p.living === true).length
  const privateCount = book.rows.filter((p) => p.private === true).length
  const noteCount = book.rows.filter((p) => !!p.privateNote).length
  const savedPrivacy = { ...defaultPrivacy, ...book.privacy }
  const privacyDirty =
    privacy.hideLivingDetails !== savedPrivacy.hideLivingDetails ||
    privacy.hideReviewNotes !== savedPrivacy.hideReviewNotes ||
    privacy.hideSourcePdf !== savedPrivacy.hideSourcePdf
  useEffect(() => {
    rename(book.title)
  }, [book.title])
  useEffect(() => {
    setPrivacy({ ...defaultPrivacy, ...book.privacy })
  }, [book.privacy])
  useEffect(() => {
    request('/api/history')
      .then(list)
      .catch((e) => fail(e.message))
  }, [state])
  const temp = proposal?.book
  async function parse(f) {
    if (!f) return
    msg('正在读取文件…')
    fail('')
    preview()
    move(0)
    paste('')
    try {
      const value = await readFile(f, title, msg, index.ids)
      preview(value)
      if (value.text != null) paste(value.text)
    } catch (e) {
      fail(e.message)
    } finally {
      msg('')
      file.current.value = ''
    }
  }
  async function commit(append) {
    try {
      const next = append
        ? {
            ...book,
            rows: [...book.rows, ...temp.rows],
            ...(temp.relations?.length ? { relations: [...(book.relations || []), ...temp.relations] } : {}),
          }
        : temp
      validate(next)
      if (
        !confirm(
          (append ? '追加 ' : '将当前族谱替换为 ') +
            temp.rows.length +
            ' 条记录？保存后，可在历史版本中恢复。',
        )
      )
        return
      await save(next, proposal.pdf ? await base64(proposal.pdf) : undefined, true)
    } catch (e) {
      fail(e.message)
    }
  }
  async function restore(rev) {
    if (!confirm('用第 ' + rev + ' 版恢复族谱？当前版本会保留在历史记录中。')) return
    try {
      await save((await request('/api/book?rev=' + rev)).book, null, true)
    } catch (e) {
      fail(e.message)
    }
  }
  async function deleteEdition(rev) {
    if (!confirm(`确认删除第 ${rev} 版历史备份？删除后不可恢复，不再被引用的旧原谱文件也会一并清理。`)) return
    fail('')
    try {
      const updated = await request('/api/history/' + rev, { method: 'DELETE' })
      list(updated)
      if (diffView?.rev === rev) setDiffView(null)
    } catch (e) {
      fail(e.message)
    }
  }
  async function clearOldEditions() {
    const oldCount = history.filter((v) => v.rev !== state.rev).length
    if (!oldCount) return
    if (
      !confirm(
        `确认清空全部 ${oldCount} 个旧历史版本（仅保留当前第 ${state.rev} 版）？\n将同时清理不再使用的旧原谱文件并回收数据库空间，操作不可撤销。`,
      )
    )
      return
    fail('')
    try {
      const updated = await request('/api/history', { method: 'DELETE' })
      list(updated)
      setDiffView(null)
    } catch (e) {
      fail(e.message)
    }
  }
  async function compare(rev) {
    fail('')
    try {
      const targetBook = (await request('/api/book?rev=' + rev)).book
      setDiffView({ rev, targetBook, diff: diffBooks(book, targetBook) })
    } catch (e) {
      fail(e.message)
    }
  }
  async function restoreOne(personId, label) {
    if (!diffView) return
    if (!confirm(`仅将「${label}」恢复为第 ${diffView.rev} 版的内容？其他族人的最新修改会保留。`)) return
    fail('')
    try {
      const next = restoreSingleRecord(book, diffView.targetBook, personId)
      validate(next)
      const res = await save(next)
      if (res) {
        setDiffView({ ...diffView, diff: diffBooks(res.book, diffView.targetBook) })
      }
    } catch (e) {
      fail(e.message)
    }
  }
  return (
    <div className="sheet manage">
      <div className="row">
        <h1>修谱管理</h1>
        <div className="row push">
          {printBook && (
            <button onClick={printBook}>
              <Printer />
              打印谱书
            </button>
          )}
          <button onClick={() => review('review')}>
            <ClipboardCheck />
            待核对 {reviewCount}
          </button>
        </div>
      </div>
      <div className="row settings">
        <input aria-label="族谱名称" value={title} maxLength={40} onChange={(e) => rename(e.target.value)} />
        <button disabled={busy || title === book.title} onClick={() => save({ ...book, title })}>
          保存谱名
        </button>
      </div>
      <p>
        已收录 {book.rows.length} 条世系记录 · {book.rows.reduce((s, p) => s + p.partners.length, 0)}{' '}
        条配偶记载 · 第 {state.rev} 版
      </p>
      <h3>导入族谱</h3>
      <p>
        支持本谱竖排 PDF、按模板排版的横排表格、Excel（.xlsx）、CSV、TXT、GEDCOM 7（.ged）和 JSON
        备份。扫描页将尝试本地中文识别，请核对文字后按模板整理。单文件最大 40 MB。
      </p>
      <div className="row settings">
        <input
          type="file"
          ref={file}
          hidden
          accept=".pdf,.xlsx,.csv,.txt,.ged,.json"
          onChange={(e) => parse(e.target.files[0])}
        />
        <button className="primary" disabled={!!status || busy} onClick={() => file.current.click()}>
          <Upload />
          选择文件
        </button>
        <button onClick={() => download('族谱模板.csv', '\ufeff' + sample)}>
          <FileDown />
          下载模板
        </button>
        {(book.source || book.rows.length > 0) && extractIntro && (
          <button disabled={!!status || busy || !!extracting} onClick={extractIntro}>
            <BookOpen />
            {extracting || '自动精简提取卷首与生平数据'}
          </button>
        )}
      </div>
      {status && <p role="status">{status}</p>}
      {error && (
        <p className="review" role="alert">
          {error}
        </p>
      )}
      {proposal && (
        <div className="preview">
          {temp ? (
            <>
              <h3>导入预览 · {temp.title}</h3>
              <p>
                共 {temp.rows.length} 条，关联上代 {temp.rows.filter((p) => p.parent).length} 条，待核对{' '}
                {temp.rows.filter((p) => p.review).length} 条，亲属关系 {temp.relations?.length || 0}{' '}
                条。替换会同时切换原谱来源、亲属关系、简介、地志与纪传。
              </p>
              {temp.atlas && (
                <p>
                  含 {temp.atlas.places.length} 处地名、{temp.atlas.articles.length} 篇传记、
                  {temp.atlas.events.length} 条单独录入的族事。
                </p>
              )}
              {proposal.appendOnly && (
                <p className="review">
                  本文件有 {proposal.externalParents} 条记录引用了当前族谱中的已有上代，仅支持「追加记录」合并入库。
                </p>
              )}
              {proposal.warnings?.length > 0 && (
                <details className="warnBox">
                  <summary>映射与导入提示（{proposal.warnings.length} 条）</summary>
                  <ul>
                    {proposal.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}
              {temp.rows.slice(offset, offset + 8).map((p) => (
                <div className="previewRow" key={p.id}>
                  {p.id}　{p.name} · 第{cn(p.gen)}世　{p.parent ? '上代 ' + p.parent : ''} {p.rank}　
                  {p.review}
                </div>
              ))}
              <div className="row settings">
                <button disabled={!offset} onClick={() => move(offset - 8)}>
                  上页
                </button>
                <button disabled={offset + 8 >= temp.rows.length} onClick={() => move(offset + 8)}>
                  下页
                </button>
                {proposal.text != null && (
                  <button
                    onClick={() => {
                      preview({ ...proposal, book: null })
                      move(0)
                    }}
                  >
                    返回整理
                  </button>
                )}
                {!proposal.appendOnly && (
                  <button
                    className="primary"
                    disabled={!temp.rows.length || busy}
                    onClick={() => commit(false)}
                  >
                    {book.rows.length || book.atlas || book.intro ? '确认替换' : '确认导入'}
                  </button>
                )}
                {!proposal.pdf && !temp.source && !temp.atlas && !temp.intro && book.rows.length > 0 && (
                  <button
                    className={proposal.appendOnly ? 'primary' : undefined}
                    disabled={busy}
                    onClick={() => commit(true)}
                  >
                    追加记录
                  </button>
                )}
              </div>
            </>
          ) : (
            <>
              <h3>整理 PDF 文字</h3>
              <p>
                {proposal.ocr
                  ? '已提取扫描文字，可能误读姓名、编号和表头。请逐行核对上代编号，识别条目将标记为待核对。'
                  : '未匹配到世系表。'}
                请按下方示例整理，使用英文逗号分列。可只录入部分条目并保留整本 PDF。
              </p>
              <pre>{sample}</pre>
              <textarea rows={7} aria-label="整理文字" value={text} onChange={(e) => paste(e.target.value)} />
              <button
                onClick={() => {
                  try {
                    preview({
                      ...proposal,
                      book: validate({
                        title,
                        sourcePages: proposal.sourcePages,
                        rows: textRows(text).map((p) =>
                          proposal.ocr ? { ...p, review: '扫描识别，请核对姓名和上代编号' } : p,
                        ),
                      }),
                    })
                    fail('')
                  } catch (e) {
                    fail(e.message)
                  }
                }}
              >
                校验并预览
              </button>
            </>
          )}
          <button
            className="text"
            onClick={() => {
              preview()
              fail('')
            }}
          >
            取消导入
          </button>
        </div>
      )}
      <h3>只读共享隐私设置</h3>
      <section className="privacyBox">
        <p>
          以下规则在服务端对只读账号（<code>family</code>）强制生效，直接裁剪接口响应。已标在世{' '}
          {livingCount} 人 · 标私密 {privateCount} 人 · 含内部备注 {noteCount} 人。
        </p>
        <label className="checkRow">
          <input
            type="checkbox"
            checked={privacy.hideLivingDetails}
            onChange={(e) => setPrivacy({ ...privacy, hideLivingDetails: e.target.checked })}
          />
          <span>
            保护在世族人详记
            <small>隐藏全名、生平、配偶、照片与关联史料，仅保留世系位置；私密标记与内部备注始终隐藏。</small>
          </span>
        </label>
        <label className="checkRow">
          <input
            type="checkbox"
            checked={privacy.hideReviewNotes}
            onChange={(e) => setPrivacy({ ...privacy, hideReviewNotes: e.target.checked })}
          />
          <span>
            向只读端隐藏校对说明与未核对关系
            <small>只读端不返回待核对说明、待核对亲属关系和关系依据备注。</small>
          </span>
        </label>
        <label className="checkRow">
          <input
            type="checkbox"
            checked={privacy.hideSourcePdf}
            onChange={(e) => setPrivacy({ ...privacy, hideSourcePdf: e.target.checked })}
          />
          <span>
            向只读端禁止查看原谱 PDF
            <small>关闭只读端的原谱下载与在线阅览接口，避免扫描原页泄露敏感图文。</small>
          </span>
        </label>
        <div className="row settings">
          <button
            className="primary"
            disabled={busy || !privacyDirty}
            onClick={() => save({ ...book, privacy })}
          >
            保存隐私设置
          </button>
          <button onClick={() => review('protected')}>查看已标记族人</button>
        </div>
      </section>
      <SuggestionReview
        request={request}
        index={index}
        openPerson={openPerson}
        onPendingChange={onPendingChange}
      />
      <h3>备份与恢复</h3>
      <p>
        保存时自动保留最近 30 个版本。JSON
        含完整族谱、纪传、私密照片和原谱标识，请妥善保管。迁移到其他电脑时请同时备份 data 目录内的 PDF。
      </p>
      <div className="row settings">
        <button onClick={() => download(book.title + '.json', JSON.stringify(book))}>
          <FileDown />
          导出 JSON
        </button>
        <button onClick={() => download(book.title + '.ged', exportGedcom(book))}>
          <FileDown />
          导出 GEDCOM 7
        </button>
        {book.source && (
          <button
            onClick={() => {
              const a = document.createElement('a')
              a.href = '/api/source/' + book.source
              a.download = book.source + '.pdf'
              a.click()
            }}
          >
            <BookOpen />
            下载原谱
          </button>
        )}
        {history.length > 1 && (
          <button disabled={busy} onClick={clearOldEditions}>
            <Trash2 />
            清空旧版本（{history.length - 1}）
          </button>
        )}
      </div>
      {history.map((v) => (
        <div className="row edition" key={v.rev}>
          <History />第 {v.rev} 版 <small>{new Date(v.time).toLocaleString('zh-CN')}</small>
          {v.rev === state.rev ? (
            <span className="push muted">当前版本</span>
          ) : (
            <div className="row push">
              <button disabled={busy} onClick={() => compare(v.rev)}>
                对比差异
              </button>
              <button disabled={busy} onClick={() => restore(v.rev)}>
                恢复
              </button>
              <button
                disabled={busy}
                title={'删除第 ' + v.rev + ' 版'}
                aria-label={'删除第 ' + v.rev + ' 版'}
                onClick={() => deleteEdition(v.rev)}
              >
                <Trash2 />
                删除此版
              </button>
            </div>
          )}
        </div>
      ))}
      {diffView && (
        <section className="diffBox" aria-label="版本差异对比">
          <div className="row">
            <h3>
              第 {diffView.rev} 版与当前第 {state.rev} 版差异
            </h3>
            <button className="push" onClick={() => setDiffView(null)}>
              关闭
            </button>
          </div>
          <p className="muted">
            改动 {diffView.diff.changed.length} 人 · 历史版独有 {diffView.diff.removedInCurrent.length} 人 ·
            当前版新增 {diffView.diff.addedInCurrent.length} 人
            {diffView.diff.metaChanged.length > 0 && ` · 元数据变化：${diffView.diff.metaChanged.join('、')}`}
          </p>
          {!diffView.diff.changed.length &&
            !diffView.diff.removedInCurrent.length &&
            !diffView.diff.addedInCurrent.length &&
            !diffView.diff.metaChanged.length && <p>两个版本内容完全一致。</p>}
          {diffView.diff.changed.map((item) => (
            <div className="diffItem" key={item.id}>
              <div className="row">
                <strong>
                  {item.targetName}
                  {item.targetName !== item.name ? ` → ${item.name}` : ''}
                </strong>
                <small className="muted">{item.id}</small>
                <button className="push" disabled={busy} onClick={() => restoreOne(item.id, item.targetName)}>
                  仅恢复此人
                </button>
              </div>
              <div className="diffFields">
                {item.fields.map((f) => (
                  <span key={f.label}>
                    {f.label}：{f.target} → {f.current}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {diffView.diff.removedInCurrent.map((item) => (
            <div className="diffItem" key={item.id}>
              <div className="row">
                <strong>{item.name}（当前已删除）</strong>
                <small className="muted">
                  第{cn(item.gen)}世 · {item.id}
                </small>
                <button className="push" disabled={busy} onClick={() => restoreOne(item.id, item.name)}>
                  仅找回此人
                </button>
              </div>
            </div>
          ))}
          {diffView.diff.addedInCurrent.map((item) => (
            <div className="diffItem" key={item.id}>
              <div className="row">
                <strong>{item.name}（当前新增）</strong>
                <small className="muted">
                  第{cn(item.gen)}世 · {item.id}
                </small>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
