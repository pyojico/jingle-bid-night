import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import QRCode from 'qrcode'
import { activeKind, bombsLeft, gameKind, huntStatus, MISS, qrLabel, reactionBoard, reactionDone, roman } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import type { GameKind } from '../lib/types'
import { secsLeft } from '../lib/ui'
import { Card, useAdmin } from './Admin'
import { QuestionBank, QuizPanel } from './AdminQuiz'

export function Games() {
  const { root, state } = useStore()
  const { run, busy } = useAdmin()
  const kind = activeKind(root)
  const jump = (k: GameKind, label: string) => {
    const id = Object.entries(root.games ?? {}).filter(([i, g]) => g.type === 'individual' && gameKind(i, g) === k).sort((a, b) => a[1].order - b[1].order)[0]?.[0]
    if (kind === k) return null
    return <div className="text-sm bg-redbg text-redfg rounded-card px-3 py-2 space-y-2"><p>{state.phase !== 'individual' ? '而家唔係個人賽環節，要喺上面轉環節先。' : `而家唔係「${label}」。`}</p>
      {state.phase === 'individual' && id && <button className="btn border-redfg text-redfg w-full" disabled={busy} onClick={() => run(() => api.setGame(id))}>轉去{label}</button>}</div>
  }
  const [tab, setTab] = useState<GameKind>(kind === 'none' ? 'reaction' : kind)
  useEffect(() => { if (kind !== 'none') setTab(kind) }, [kind])
  const T: [GameKind, string][] = [['reaction', '反應力'], ['quiz', '估歌 / 問答'], ['hunt', '獎金賽']]
  return <>
    <div className="grid grid-cols-3 gap-2">{T.map(([k, t]) => <button key={k} aria-pressed={tab === k} className={`btn px-1 ${tab === k ? 'btn-on' : ''}`} onClick={() => setTab(k)}>{t}{kind === k ? ' ✦' : ''}</button>)}</div>
    {tab === 'reaction' && <ReactionPanel note={jump('reaction', '神經反應力')} on={kind === 'reaction'} />}
    {tab === 'quiz' && <><QuizPanel note={jump('quiz', '估歌王')} on={kind === 'quiz'} /><QuestionBank /></>}
    {tab === 'hunt' && <HuntPanel note={jump('hunt', '獎金賽')} on={kind === 'hunt'} />}
  </>
}

function ReactionPanel({ note, on }: { note: React.ReactNode; on: boolean }) {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const total = on ? root.games?.[state.gameId!]?.rounds ?? 5 : 5
  const x = root.reaction, done = reactionDone(root, now), board = reactionBoard(root, now), end = !!x && done && x.round >= total
  const n = x ? Object.keys(x.times?.[x.key] ?? {}).length : 0
  return (
    <Card title="神經反應力" right={x && <span className="text-sm text-ink2">第 {x.round} / {total} 回合</span>}>
      {note}
      {!x && <button className="btn-gold w-full" disabled={!on || busy} onClick={() => run(() => api.startReaction(1, true))}>開始第 1 回合</button>}
      {x && !done && <p className="text-center font-serif text-xl">已撳 {n} / {Object.keys(root.players ?? {}).length}</p>}
      {x && done && !end && <button className="btn-gold w-full" disabled={!on || busy} onClick={() => run(() => api.startReaction(x.round + 1))}>開始第 {x.round + 1} 回合</button>}
      {end && <button className="btn-gold w-full" disabled={!on || busy || x!.paid} onClick={() => ask(`派幣俾頭 3 名？\n${board.filter((b) => b.played && b.rank <= 3).map((b) => `${roman(b.rank)} ${b.p.name} +${[50, 30, 20][b.rank - 1]}`).join('\n') || '冇人有成績'}`, () => api.payReaction(), '派咗')}>{x!.paid ? '已派幣 ✦' : '派幣俾頭 3 名'}</button>}
      {x && <div className="grid grid-cols-2 gap-2"><button className="btn text-sm" disabled={!on || busy || !done || x.paid} onClick={() => ask(`重玩第 ${x.round} 回合？今回合成績會清走。`, () => api.startReaction(x.round))}>重玩今回合</button>
        <button className="btn text-sm" disabled={!on || busy || !done} onClick={() => ask(`由第 1 回合重新嚟過？${x.paid ? '\n已經派咗嘅幣唔會退，要去錢包撤回。' : ''}`, () => api.startReaction(1, true))}>成局重嚟</button></div>}
      {x && board.length > 0 && board[0].times.length > 0 && <ul className="divide-y divide-line text-sm">{board.map((b) => <li key={b.pid} className="flex gap-2 py-1.5 items-baseline"><span className="w-8 font-serif text-goldhi">{roman(b.rank)}</span><span className="flex-1 min-w-0 truncate">{b.p.name}</span>
        <span className="text-xs text-ink3 tabular-nums">{b.times.map((t) => t ?? '—').join(' ')}</span><span className="font-serif text-goldhi tabular-nums w-10 text-right">{b.avg}</span></li>)}</ul>}
      <p className="text-xs text-ink3">偷步或者冇撳當 {MISS}。同分同獎。</p>
    </Card>
  )
}

function HuntPanel({ note, on }: { note: React.ReactNode; on: boolean }) {
  const { root } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const [min, setMin] = useState(3), [print, setPrint] = useState(false), [peek, setPeek] = useState(false)
  const qr = Object.entries(root.qr ?? {}).sort((a, b) => a[1].no - b[1].no), h = root.hunt, s = huntStatus(root, now), nm = (p: string) => root.players?.[p]?.name ?? '?'
  const local = /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname)
  return (
    <>
      <Card title="獎金賽" right={s === 'live' ? <span className="font-serif text-2xl text-goldhi tabular-nums">{secsLeft(h!.endsAt, now)}</span> : undefined}>
        {note}
        {s === 'live' ? <><p className="text-sm">已搵到 {Object.keys(h!.claims ?? {}).length} / {qr.length} · 剩 {bombsLeft(root)} 個炸彈</p>
          <button className="btn w-full" disabled={busy} onClick={() => ask('提早完結？未收手嘅獎金會自動入錢包。', () => api.endHunt())}>提早完結</button></>
          : <div className="flex gap-2 items-center"><label className="text-sm text-ink2 flex items-center gap-2 shrink-0">分鐘<input className="field !w-20" type="number" min={1} value={min} onChange={(e) => setMin(Math.max(1, +e.target.value || 1))} /></label>
            <button className="btn-gold flex-1" disabled={!on || busy || !qr.length} onClick={() => (h ? ask('再玩一局？所有 QR 可以重新領。上一局已入錢包嘅幣唔會退。', () => api.startHunt(min * 60)) : run(() => api.startHunt(min * 60)))}>{h ? '再玩一局' : '開始'}</button></div>}
        {h?.pool && <ul className="divide-y divide-line text-sm">{Object.entries(h.pool).sort((a, b) => b[1].amount - a[1].amount).map(([p, x]) => <li key={p} className="flex justify-between py-1.5"><span>{nm(p)}</span><span className="text-ink2">{{ in: s === 'over' ? '入錢包中' : '搵緊', bust: '炸彈出局', out: '已入錢包' }[x.status]}</span><span className="font-serif text-goldhi">◈ {x.amount}</span></li>)}</ul>}
      </Card>
      <Card title={`QR ${qr.length ? `${qr.length} 張` : '未生成'}`}>
        {local && <p className="text-sm bg-redbg text-redfg rounded-card px-3 py-2">而家係本機網址，印出嚟派對用唔到。要喺正式網站個 admin 印。</p>}
        {qr.length > 0 && <button className="btn-gold w-full" onClick={() => setPrint(true)}>列印 QR（A4 一張）</button>}
        <button className="btn w-full" disabled={busy || s === 'live'} onClick={() => (qr.length ? ask('重新生成？之前印咗嘅 QR 會全部作廢，要再印過。', () => api.createQr(), '生成咗，記得再印') : run(() => api.createQr(), '生成咗'))}>{qr.length ? '重新生成' : '生成 15 個 QR'}</button>
        {qr.length > 0 && <><button className="btn w-full text-sm" onClick={() => setPeek(!peek)}>{peek ? '收埋' : '睇'}對照表（有劇透）</button>
          {peek && <ul className="divide-y divide-line text-sm">{qr.map(([t, q]) => { const c = h?.claims?.[t]; return <li key={t} className="flex justify-between py-1.5"><span className="text-ink2">#{q.no}</span><span>{qrLabel(q)}</span><span className="text-ink3">{c ? nm(c.pid) : '—'}</span></li> })}</ul>}</>}
        <p className="text-xs text-ink3">QR 上面只印號碼，唔會寫入面係咩。「重置進度」同「清空資料」都唔會令 QR 作廢。</p>
      </Card>
      {print && <PrintSheet items={qr.map(([t, q]) => ({ t, no: q.no }))} onClose={() => setPrint(false)} />}
    </>
  )
}

function PrintSheet({ items, onClose }: { items: { t: string; no: number }[]; onClose: () => void }) {
  const [src, setSrc] = useState<string[]>([])
  useEffect(() => { Promise.all(items.map((i) => QRCode.toDataURL(`${location.origin}/q/${i.t}`, { margin: 1, width: 480, errorCorrectionLevel: 'M' }))).then(setSrc) }, [])
  return createPortal(
    <div className="print-root">
      <div className="no-print" style={{ display: 'flex', gap: 8, padding: 12, justifyContent: 'center' }}>
        <button className="btn-gold" disabled={!src.length} onClick={() => window.print()}>列印</button><button className="btn" style={{ color: '#1E1A17', borderColor: '#1E1A17' }} onClick={onClose}>返去</button></div>
      <div className="print-grid">{items.map((i, k) => <div key={i.t} className="print-cell">{src[k] && <img src={src[k]} alt={`QR ${i.no}`} />}<span>✦ {i.no}</span></div>)}</div>
    </div>, document.body)
}
