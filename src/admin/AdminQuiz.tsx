import { useEffect, useRef, useState } from 'react'
import { prize } from '../lib/cards'
import { SAMPLE_QUESTIONS } from '../lib/defaults'
import { searchSongs, songQuestion, type Hit } from '../lib/itunes'
import { gameKind, quizBoard, quizPhase, roman, sortedQuestions } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import type { Question, Where } from '../lib/types'
import { UserError } from '../lib/api'
import { secsLeft, Sheet } from '../lib/ui'
import { Card, useAdmin } from './Admin'

const WHERE: [Where, string][] = [['phone', '手機'], ['screen', '大螢幕'], ['both', '兩邊']]
export function QuizPanel({ on }: { on: boolean }) {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const qs = sortedQuestions(root).map(([, q]) => q).filter((q) => !q.gameId || q.gameId === state.gameId), nSong = qs.filter((q) => q.type === 'song').length, nText = qs.filter((q) => q.type === 'text').length, nImg = qs.length - nSong - nText
  const [deck, setDeck] = useState<'song' | 'text' | 'image' | 'all'>('song'), [limit, setLimit] = useState(20), [where, setWhere] = useState<Where>('phone')
  const q = root.quiz && root.quiz.gameId === (state.gameId ?? null) ? root.quiz : undefined, ph = q ? quizPhase(root, now) : 'none'
  const pids = Object.keys(root.players ?? {}), nm = (p: string) => root.players?.[p]?.name ?? '?', board = quizBoard(root, now), end = !!q && ph === 'reveal' && q.idx >= q.total
  const item = q?.items[q.key], ans = q?.answers?.[q.key] ?? {}, quiet = pids.filter((p) => !q?.sound?.[p]), songs = !!q && Object.values(q.items).some((i) => i.type === 'song')
  const n = deck === 'song' ? nSong : deck === 'text' ? nText : deck === 'image' ? nImg : qs.length
  return (
    <Card title="估歌王 / 問答" right={q?.idx ? <span className="text-sm text-ink2">第 {q.idx} / {q.total} 題</span> : undefined}>
      {!q && <>
        <div className="grid grid-cols-4 gap-2">{([['song', `歌 ${nSong}`], ['text', `文字 ${nText}`], ['image', `圖 ${nImg}`], ['all', `全部 ${qs.length}`]] as const).map(([k, t]) => <button key={k} className={`btn px-2 ${deck === k ? 'btn-on' : ''}`} aria-pressed={deck === k} onClick={() => setDeck(k)}>{t}</button>)}</div>
        <div className="flex gap-2 items-center"><label className="text-sm text-ink2 flex items-center gap-2 shrink-0">每題秒數<input className="field !w-20" type="number" min={5} max={28} value={limit} onChange={(e) => setLimit(+e.target.value || 0)} onBlur={() => setLimit(Math.min(28, Math.max(5, limit)))} /></label></div>
        {(deck === 'song' || (deck === 'all' && nSong > 0)) && <WherePick v={where} set={setWhere} />}
        <button className="btn-gold w-full" disabled={!on || busy || !n} onClick={() => run(() => api.openQuiz(deck, Math.min(28, Math.max(5, limit)), where))}>{n ? `開場（${n} 題）` : '題庫未有題目，去「更多 → 題庫」加'}</button></>}
      {q && ph === 'lobby' && <>
        {songs && q.where !== 'screen' && <p className="text-sm">已測試聲音 {pids.length - quiet.length} / {pids.length}{quiet.length > 0 && `，等緊：${quiet.map(nm).join('、')}`}</p>}
        {songs && q.where !== 'phone' && <p className="text-sm text-ink2">大螢幕要撳一下「開聲」先播到。</p>}
        {songs && <WherePick v={q.where} set={(w) => run(() => api.setWhere(w))} />}
        <button className="btn-gold w-full" disabled={!on || busy} onClick={() => run(() => api.nextQuestion())}>第 1 題</button></>}
      {q && item && <div className="space-y-1"><p className="font-serif">{item.text}</p><p className="text-sm text-ink2">答案：<span className="text-goldhi">{item.options[item.answer]}</span>{item.song && ` · ${item.song.artist}`}</p></div>}
      {q && (ph === 'ready' || ph === 'open') && <><p className="text-center font-serif text-3xl text-goldhi">{ph === 'ready' ? `${secsLeft(q.startAt, now)}…` : secsLeft(q.endsAt, now)}</p>
        <p className="text-sm text-center">已答 {Object.keys(ans).length} / {pids.length}</p><button className="btn w-full" disabled={busy || ph !== 'open'} onClick={() => run(() => api.closeQuestion())}>即刻截止</button></>}
      {q && ph === 'reveal' && !end && <button className="btn-gold w-full" disabled={!on || busy} onClick={() => run(() => api.nextQuestion())}>下一題（{q.idx + 1} / {q.total}）</button>}
      {end && <button className="btn-gold w-full" disabled={!on || busy || q.paid} onClick={() => ask(`派幣俾頭 3 名？\n${board.filter((b) => b.score > 0 && b.rank <= 3).map((b) => `${roman(b.rank)} ${b.p.name} +${prize(root, state.gameId ?? '', b.rank)}${b.p.activeMultiplier ? `（倍數卡 ×${b.p.activeMultiplier.value}）` : ''}`).join('\n') || '冇人有分'}`, () => api.payQuiz(), '派咗')}>{q.paid ? '已派幣 ✦' : '派幣俾頭 3 名'}</button>}
      {q && ph === 'reveal' && !q.paid && <button className="btn w-full text-sm" disabled={!on || busy} onClick={() => ask('重玩今題？今題答案會清走。', () => api.replayQuestion())}>重玩今題</button>}
      {q && (ph === 'reveal' || ph === 'lobby') && <button className="btn w-full text-sm" disabled={busy} onClick={() => ask(q.idx && !q.paid ? '收場？分數會清走，未派幣。' : '收場？可以再揀題目開新一局。', () => api.closeQuiz())}>收場</button>}
      {q && q.idx > 0 && ph === 'reveal' && <ul className="divide-y divide-line text-sm">{board.map((b) => <li key={b.pid} className="flex gap-2 py-1.5"><span className="w-8 font-serif text-goldhi">{roman(b.rank)}</span><span className="flex-1 truncate">{b.p.name}</span><span className="text-ink3">啱 {b.right}</span><span className="font-serif text-goldhi w-14 text-right">{b.score}</span></li>)}</ul>}
    </Card>
  )
}
const WherePick = ({ v, set }: { v: Where; set: (w: Where) => void }) => (
  <div className="flex items-center gap-2"><span className="text-sm text-ink2 shrink-0">喺邊播歌</span><div className="grid grid-cols-3 gap-2 flex-1">{WHERE.map(([k, t]) => <button key={k} aria-pressed={v === k} className={`btn px-1 text-sm ${v === k ? 'btn-on' : ''}`} onClick={() => set(k)}>{t}</button>)}</div></div>
)

const IDEAS = ['陳奕迅', '容祖兒', 'Twins', '楊千嬅', '張學友', '謝安琪', 'Mirror', 'Mariah Carey Christmas', 'Christmas Classics', '聖誕']
export function QuestionBank() {
  const { root } = useStore()
  const { run, busy, ask, say } = useAdmin()
  const list = sortedQuestions(root)
  const [term, setTerm] = useState(''), [hits, setHits] = useState<Hit[] | null>(null), [wait, setWait] = useState(false), [edit, setEdit] = useState<{ id: string | null; q: Question } | null>(null)
  const a = useRef<HTMLAudioElement | null>(null), [on, setOn] = useState('')
  const stop = () => { a.current?.pause(); setOn('') }
  useEffect(() => () => { a.current?.pause() }, [])
  const listen = (url: string) => {
    if (on === url) return stop()
    a.current ??= new Audio(); a.current.src = url; a.current.onended = () => setOn(''); setOn(url)
    a.current.play().catch(() => { setOn(''); say('播唔到試聽', true) })
  }
  const search = async (t: string) => {
    if (!t.trim() || wait) return
    setTerm(t); setWait(true); stop()
    try { setHits(await searchSongs(t.trim())) } catch (e: any) { say(e.message, true) } finally { setWait(false) }
  }
  const have = new Set(list.map(([, q]) => q.song?.trackId))
  const add = (h: Hit) => run(async () => {
    const q = await songQuestion(h, [...(hits ?? []).map((x) => x.title), ...list.filter(([, x]) => x.type === 'song').map(([, x]) => x.answer)])
    if (q.wrong.some((w) => !w)) { setEdit({ id: null, q: { ...q, order: (list[list.length - 1]?.[1].order ?? 0) + 1 } }); throw new Error('搵唔夠錯答案，自己補返') }
    await api.addQuestions([q])
  }, `加咗「${h.title}」`)
  return (
    <>
      <Card title="搜歌加落題庫">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); search(term) }}><input className="field" aria-label="搜歌" placeholder="歌名或者歌手" value={term} onChange={(e) => setTerm(e.target.value)} /><button className="btn shrink-0" disabled={wait || !term.trim()}>{wait ? '搜緊…' : '搜尋'}</button></form>
        <div className="flex flex-wrap gap-2">{IDEAS.map((t) => <button key={t} className="btn text-sm px-3" disabled={wait} onClick={() => search(t)}>{t}</button>)}</div>
        {hits && (hits.length ? <ul className="divide-y divide-line max-h-[50vh] overflow-y-auto">{hits.map((h) => (
          <li key={h.trackId} className="flex items-center gap-2 py-2"><button className={`btn px-3 ${on === h.url ? 'btn-on' : ''}`} aria-label={`試聽 ${h.title}`} onClick={() => listen(h.url)}>{on === h.url ? '■' : '▶\uFE0E'}</button>
            <span className="flex-1 min-w-0"><span className="block truncate">{h.title}</span><span className="block truncate text-xs text-ink2">{h.artist}</span></span>
            <button className="btn text-sm" disabled={busy || have.has(h.trackId)} onClick={() => add(h)}>{have.has(h.trackId) ? '已加' : '+ 加'}</button></li>))}</ul> : <p className="text-ink3">搵唔到有試聽嘅歌</p>)}
        <p className="text-xs text-ink3">錯答案會自動用同一個歌手嘅其他歌，加完可以喺下面改。</p>
      </Card>
      <Card title={`題庫 ${list.length} 題`} right={<span className="flex gap-2">{(['text', 'image'] as const).map((type) => <button key={type} className="btn text-sm" onClick={() => setEdit({ id: null, q: { type, text: '', answer: '', wrong: ['', '', ''], order: (list[list.length - 1]?.[1].order ?? 0) + 1 } })}>+ {type === 'text' ? '文字題' : '圖片題'}</button>)}</span>}>
        {!list.some(([, q]) => q.type === 'text') && <button className="btn w-full text-sm" disabled={busy} onClick={() => run(() => api.addQuestions(SAMPLE_QUESTIONS), '加咗 8 條')}>加入 8 條聖誕知識題樣本</button>}
        <ul className="divide-y divide-line">{list.map(([id, q], i) => (
          <li key={id} className="flex items-center gap-1 py-2">
            {q.song ? <button className={`btn px-3 ${on === q.song.url ? 'btn-on' : ''}`} aria-label={`試聽 ${q.answer}`} onClick={() => listen(q.song!.url)}>{on === q.song.url ? '■' : '▶\uFE0E'}</button> : q.image ? <img src={q.image} alt="" className="w-[42px] h-[42px] object-cover rounded" /> : <span className="w-[42px] text-center text-ink3">?</span>}
            <button className="flex-1 min-w-0 text-left px-1 min-h-[44px]" onClick={() => setEdit({ id, q })}><span className="block truncate">{i + 1}. {q.type === 'song' ? q.answer : q.text}</span><span className="block truncate text-xs text-ink2">{q.type === 'song' ? `${q.song?.artist} · 錯：${q.wrong.join('、')}` : `答：${q.answer}`}</span></button>
            <button className="btn px-2.5" aria-label="上移" disabled={!i || busy} onClick={() => run(() => api.moveQuestion(id, -1))}>↑</button><button className="btn px-2.5" aria-label="下移" disabled={i === list.length - 1 || busy} onClick={() => run(() => api.moveQuestion(id, 1))}>↓</button>
          </li>))}</ul>
        <p className="text-xs text-ink3">「重置進度」同「清空資料」都會保留題庫。改題庫唔影響已經開場嘅一局。</p>
      </Card>
      {edit && <Sheet onClose={() => setEdit(null)}><Editor {...edit} onDone={() => setEdit(null)} onDelete={() => { const id = edit.id!; setEdit(null); ask('刪除呢題？', () => api.deleteQuestion(id)) }} /></Sheet>}
    </>
  )
}
function Editor({ id, q: init, onDone, onDelete }: { id: string | null; q: Question; onDone: () => void; onDelete: () => void }) {
  const { root } = useStore()
  const { run, busy } = useAdmin()
  const [q, setQ] = useState(init), quizzes = Object.entries(root.games ?? {}).filter(([k, g]) => gameKind(k, g) === 'quiz')
  return (
    <div className="space-y-3">
      {q.song && <p className="text-sm text-ink2">{q.song.title} · {q.song.artist}</p>}
      {q.type === 'image' && <div className="space-y-2">{q.image && <img src={q.image} alt="題目圖" className="max-h-48 mx-auto rounded-card" />}
        <label className="block text-sm text-ink2">{q.image ? '換過張圖' : '揀張圖'}<input className="field py-2" type="file" accept="image/*" onChange={(e) => { const f = e.target.files?.[0]; if (f) run(async () => { const image = await shrink(f); setQ((x) => ({ ...x, image })) }) }} /></label></div>}
      {quizzes.length > 1 && <label className="block text-sm text-ink2">邊個 game 用<select className="field" value={q.gameId ?? ''} onChange={(e) => setQ(({ gameId: _, ...x }) => (e.target.value ? { ...x, gameId: e.target.value } : x))}><option value="">全部問答 game</option>{quizzes.map(([k, g]) => <option key={k} value={k}>{g.name}</option>)}</select></label>}
      <label className="block text-sm text-ink2">題目<input className="field" value={q.text} onChange={(e) => setQ({ ...q, text: e.target.value })} /></label>
      <label className="block text-sm text-ink2">正確答案<input className="field !border-gold" value={q.answer} onChange={(e) => setQ({ ...q, answer: e.target.value })} /></label>
      {q.wrong.map((w, i) => <label key={i} className="block text-sm text-ink2">錯答案 {i + 1}<input className="field" value={w} onChange={(e) => setQ({ ...q, wrong: q.wrong.map((x, j) => (j === i ? e.target.value : x)) })} /></label>)}
      <button className="btn-gold w-full" disabled={busy} onClick={() => run(async () => { await api.saveQuestion(id, q); onDone() }, '已儲存')}>儲存</button>
      <div className="flex gap-2"><button className="btn flex-1" onClick={onDone}>取消</button>{id && <button className="btn-red" onClick={onDelete}>刪除</button>}</div>
      <p className="text-xs text-ink3">選項次序開場會自動洗亂。</p>
    </div>
  )
}

/** 圖片縮到最多 720px 再存，10 部手機一齊載入都唔會慢。 */
async function shrink(f: File): Promise<string> {
  const url = URL.createObjectURL(f)
  try {
    const img = await new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new UserError('開唔到張圖，試吓 JPG 或者 PNG')); i.src = url })
    const k = Math.min(1, 720 / Math.max(img.width, img.height)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k))
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    let out = ''
    for (const q of [0.75, 0.55, 0.35]) { out = c.toDataURL('image/jpeg', q); if (out.length < 110_000) break }
    return out
  } finally { URL.revokeObjectURL(url) }
}

/** 團隊賽要讀 / 要估嘅詞語：一行一個，玩嗰陣得 MC 喺「而家」見到。 */
export function Words() {
  const { root } = useStore()
  const { run, busy } = useAdmin()
  const games = Object.entries(root.games ?? {}).filter(([, g]) => g.type === 'team').sort((a, b) => a[1].order - b[1].order)
  const [id, setId] = useState('t3'), [draft, setDraft] = useState<string | null>(null), cur = games.some(([k]) => k === id) ? id : games[0]?.[0] ?? '', text = draft ?? root.wordBanks?.[cur] ?? ''
  return <Card title="詞語題庫"><label className="block text-sm text-ink2">Game<select className="field" value={cur} onChange={(e) => { setId(e.target.value); setDraft(null) }}>{games.map(([k, g]) => <option key={k} value={k}>{g.name}{root.wordBanks?.[k] ? ' ✦' : ''}</option>)}</select></label>
    <textarea className="field py-2" rows={12} aria-label="詞語" placeholder="一行一個詞" value={text} onChange={(e) => setDraft(e.target.value)} />
    <button className="btn-gold w-full" disabled={busy || draft === null || !cur} onClick={() => run(async () => { await api.saveWords(cur, text); setDraft(null) }, '已儲存')}>儲存（{text.split('\n').filter((x) => x.trim()).length} 個）</button>
    <p className="text-xs text-ink3">玩到嗰個 game，喺「而家」會有個得你見到嘅清單。「重置進度」唔會清走。</p></Card>
}

export function Backup() {
  const { root } = useStore()
  const { run, busy, say } = useAdmin()
  const save = () => {
    const { questions, spyTopics, photoPrompts, wordBanks } = root
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify({ questions, spyTopics, photoPrompts, wordBanks }, null, 2)], { type: 'application/json' }))
    a.href = url; a.download = 'jingle-bid-question-bank.json'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <Card title="題庫匯入匯出"><button className="btn w-full" onClick={save}>匯出題庫 JSON</button>
    <label className="block text-sm text-ink2">匯入 JSON<input className="field py-2" type="file" accept="application/json,.json" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(async () => { let j; try { j = JSON.parse(await f.text()) } catch { throw new UserError('呢個唔係 JSON 檔') } say(await api.importBanks(j)) }) }} /></label>
    <p className="text-xs text-ink3">問答同臥底題目會加落現有題庫；影相題目同詞語會換晒做新嗰份。</p></Card>
}
