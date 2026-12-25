import React, { useState, useRef, useEffect } from 'react'
import { ChevronRight, ChevronLeft, Upload, FileDown, History, ClipboardCheck, BookOpen } from 'lucide-react'
import { base64, sample, readFile, textRows } from './imports.mjs'
import { validate } from './model.mjs'
import { cn } from './book.mjs'
export function download(name, body) {
  const href = URL.createObjectURL(new Blob([body], { type: 'application/octet-stream' })),
    a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 5000)
}
export { default as Reader } from './Reader.jsx'
export function Manage({ book, state, save, request, busy, review }) {
  const [status, msg] = useState(''),
    [error, fail] = useState(''),
    [proposal, preview] = useState(),
    [text, paste] = useState(''),
    [title, rename] = useState(book.title),
    [history, list] = useState([]),
    [offset, move] = useState(0)
  const file = useRef()
  const reviewCount = book.rows.filter((p) => p.review).length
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
      const value = await readFile(f, title, msg)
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
  return (
    <div className="sheet manage">
      <div className="row">
        <h1>修谱管理</h1>
        <button className="push" onClick={review}>
          <ClipboardCheck />
          待核对 {reviewCount}
        </button>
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
        支持本谱竖排 PDF、按模板排版的横排表格、Excel（.xlsx）、CSV、TXT 和 JSON
        备份。扫描页将尝试本地中文识别，请核对文字后按模板整理。单文件最大 40 MB。
      </p>
      <div className="row settings">
        <input
          type="file"
          ref={file}
          hidden
          accept=".pdf,.xlsx,.csv,.txt,.json"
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
                <button
                  className="primary"
                  disabled={!temp.rows.length || busy}
                  onClick={() => commit(false)}
                >
                  {book.rows.length || book.atlas || book.intro ? '确认替换' : '确认导入'}
                </button>
                {!proposal.pdf && !temp.source && !temp.atlas && !temp.intro && book.rows.length > 0 && (
                  <button disabled={busy} onClick={() => commit(true)}>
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
      </div>
      {history.map((v) => (
        <div className="row edition" key={v.rev}>
          <History />第 {v.rev} 版 <small>{new Date(v.time).toLocaleString('zh-CN')}</small>
          {v.rev === state.rev ? (
            <span className="push muted">当前版本</span>
          ) : (
            <button className="push" disabled={busy} onClick={() => restore(v.rev)}>
              恢复
            </button>
          )}
        </div>
      ))}
    </div>
  )
}
