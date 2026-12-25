import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import McGate from '../admin/McGate'
import { choiceStatus, huntStatus, qrLabel, quizPhase, reactionDone } from '../lib/logic'
import { api, sandbox, serverNow, useNow, useStore, useWakeLock } from '../lib/store'
import { Divider, Msg, useRun } from '../lib/ui'
import { useAutoCash } from '../player/Games'
import { Room } from '../player/PlayerApp'
import { anyQr, botAnswer, botBid, botHunt, botPick, botReact, ME, mix, openGift, reveal, start, type PlayId } from './sandbox'

const Screen = lazy(() => import('../screen/Screen'))
const LIST: { title: string; items: [PlayId, string, string][] }[] = [
  { title: '個人賽', items: [
    ['reaction', '神經反應力', '紅轉綠即刻撳，5 回合'],
    ['canto', '估歌王 · 廣東歌', '聽歌 4 選 1，隨機 5 首'],
    ['xmas', '估歌王 · 聖誕歌', '聽歌 4 選 1，隨機 5 首'],
    ['trivia', '聖誕知識題', '唔使聽歌，5 題'],
    ['hunt', '獎金賽', '撳卡代替搵 QR，亦可以試鏡頭；90 秒'],
  ] },
  { title: '2 選 1', items: [['choice1', '#1 祝福 / 庇護', '睇個人賽排名'], ['choice2', '#2 公共 / 個人', '睇幾多人揀公共'], ['choice3', '#3 機會 / 命運', '抽卡定派彩']] },
  { title: '拍賣', items: [['sealed', 'Dear Santa 暗拍', '20 秒出價，同 9 個對手爭']] },
]
const nameOf = (id: PlayId) => LIST.flatMap((g) => g.items).find(([x]) => x === id)![1]

export default function Play() {
  // 由網站入面跳過嚟就要整頁載入一次，先會轉做試玩資料
  useEffect(() => { if (!sandbox) location.reload() }, [])
  return sandbox ? <McGate><Lab /></McGate> : null
}
function Lab() {
  const [game, setGame] = useState<{ id: PlayId; n: number } | null>(null)
  const [wait, setWait] = useState<PlayId | null>(null)
  const { run, msg } = useRun()
  const token = useRef(0)
  useWakeLock()
  useEffect(anyQr, [])
  const go = (id: PlayId) => {
    const t = ++token.current
    setWait(id)
    run(() => start(id, () => token.current === t).then(() => { if (token.current === t) { setGame({ id, n: t }); scrollTo(0, 0) } })).finally(() => setWait(null))
  }
  if (game) return <><Table key={game.n} id={game.id} again={() => go(game.id)} back={() => { token.current++; setGame(null) }} waiting={!!wait} /><Msg msg={msg} /></>
  return (
    <main className="mx-auto max-w-md p-5 pb-12 space-y-7">
      <header className="text-center space-y-3 pt-4"><p className="en text-xs text-gold">Test Room</p><h1 className="font-serif text-3xl">試玩</h1><Divider />
        <p className="text-sm text-ink2">你同 9 個電腦對手玩。唔會影響派對資料。</p></header>
      {LIST.map((g) => (
        <section key={g.title} className="space-y-3"><h2 className="font-serif text-lg text-goldhi">{g.title}</h2>
          {g.items.map(([id, name, sub]) => (
            <button key={id} disabled={!!wait} onClick={() => go(id)} className="card w-full px-5 py-4 flex items-center gap-4 text-left disabled:opacity-60">
              <span className="flex-1 min-w-0"><span className="block font-serif text-xl">{name}</span><span className="block text-sm text-ink2">{sub}</span></span>
              <span className="text-goldhi shrink-0">{wait === id ? '載入緊…' : '玩'}</span></button>))}
        </section>))}
      <p className="text-center"><a href="/admin" className="text-sm text-ink2 underline underline-offset-4 inline-block py-3">去正式 MC 控制台</a></p>
      <Msg msg={msg} />
    </main>
  )
}

function Table({ id, again, back, waiting }: { id: PlayId; again: () => void; back: () => void; waiting: boolean }) {
  const { root, state } = useStore()
  const now = useNow(200)
  const { run, busy, msg } = useRun()
  const [big, setBig] = useState(false), [rank, setRank] = useState(0)
  const n = id.startsWith('choice') ? +id.slice(-1) : 0
  const x = root.reaction, q = root.quiz, h = root.hunt, rid = state.sealedRound, rd = rid ? root.sealed?.[rid] : undefined
  useAutoCash(null, now)
  useEffect(() => (x ? botReact() : undefined), [x?.startedAt])
  useEffect(() => (q?.startAt ? botAnswer() : undefined), [q?.startAt])
  useEffect(() => (h ? botHunt() : undefined), [h?.run])
  useEffect(() => (n ? botPick(n) : undefined), [n])
  const bidding = rd?.status === 'bidding'
  useEffect(() => (bidding ? botBid() : undefined), [rid, bidding])
  const settling = useRef('')
  const settle = () => { if (rid && settling.current !== rid) { settling.current = rid; api.settle(rid).catch(() => { settling.current = '' }) } }
  useEffect(() => { if (bidding && rd!.deadline && now > rd!.deadline + 800) settle() })

  // 一個掣做晒：永遠係「下一步」
  let next: [string, () => unknown] | null = null, hint = ''
  if (x) {
    const total = root.games?.[state.gameId ?? '']?.rounds ?? 5, done = reactionDone(root, now)
    if (!done) hint = '等緊今回合'
    else if (x.round < total) next = [`第 ${x.round + 1} 回合`, () => api.startReaction(x.round + 1)]
    else if (!x.paid) next = ['派幣俾頭 3 名', () => api.payReaction()]
  } else if (q) {
    const ph = quizPhase(root, now)
    if (ph === 'lobby') next = ['第 1 題', () => api.nextQuestion()]
    else if (ph === 'open') next = ['即刻截止', () => api.closeQuestion()]
    else if (ph === 'ready') hint = '準備…'
    else if (q.idx < q.total) next = [`下一題 ${q.idx + 1} / ${q.total}`, () => api.nextQuestion()]
    else if (!q.paid) next = ['派幣俾頭 3 名', () => api.payQuiz()]
  } else if (h) { if (huntStatus(root, now) === 'live' && (h.pool?.[ME]?.status ?? 'in') === 'in') next = ['提早完結', () => api.endHunt()] }
  else if (n) {
    const c = root.choices?.[`c${n}`], st = choiceStatus(c, now)
    if (st !== 'revealed') { if (c?.picks?.[ME]) next = ['揭曉', async () => setRank(await reveal(n))]; else hint = '揀咗先可以揭曉' }
    else if (n === 1 && rank) hint = `假設你個人賽第 ${rank} 名`
  } else if (rd) {
    if (rd.status === 'bidding') { if (rd.bids?.[ME] || now > (rd.deadline ?? 0)) next = ['即刻開價', settle]; else hint = '出價或者放棄先' }
    else if (rd.status === 'tie') next = ['平手，隨機抽一個', () => api.breakTie(rid!, mix(rd.result!.tie!)[0])]
    else if (rd.status === 'sold' && now < (rd.result?.soldAt ?? 0)) hint = '開價緊…'
    else if (Object.values(root.gifts ?? {}).some((g) => g.status !== 'sold')) next = ['下一份禮物', openGift]
  }
  return (
    <>
      {big ? <Suspense fallback={null}><Screen /></Suspense> : (
        <div className="mx-auto max-w-md min-h-dvh flex flex-col pb-32">
          <Room pid={ME} p={root.players![ME]} extra={h && huntStatus(root, now) === 'live' ? (go) => <Cards go={go} /> : undefined} />
        </div>)}
      <div className={`fixed z-20 bottom-0 bg-bg border-line p-3 pb-[max(12px,env(safe-area-inset-bottom))] space-y-2 ${big ? 'left-0 w-80 border-t border-r rounded-tr-card opacity-90' : 'inset-x-0 border-t'}`}>
        <div className="mx-auto max-w-md space-y-2">
          {next ? <button className="btn-gold w-full" disabled={busy} onClick={() => run(next![1])}>{next[0]}</button>
            : hint ? <p className="min-h-[48px] flex items-center justify-center text-ink2">{hint}</p>
            : <button className="btn-gold w-full" disabled={waiting} onClick={again}>{waiting ? '載入緊…' : '再玩一次'}</button>}
          <div className="grid grid-cols-3 gap-2 text-sm">
            <button className="btn px-1" onClick={back}>揀 game</button>
            <button className="btn px-1" disabled={waiting} onClick={again}>重玩</button>
            <button className="btn px-1" onClick={() => setBig(!big)}>{big ? '睇手機' : '睇大螢幕'}</button>
          </div>
        </div>
      </div>
      <span className="sr-only">{nameOf(id)}</span>
      <Msg msg={msg} />
    </>
  )
}
/** 代替實體 QR：15 張蓋住嘅卡，撳一張 = 掃一張。 */
function Cards({ go }: { go: (tok: string) => void }) {
  const { root } = useStore()
  const list = Object.entries(root.qr ?? {}).sort((a, b) => a[1].no - b[1].no), order = useRef<string[]>([])
  if (!order.current.length) order.current = mix(list.map(([k]) => k))
  if ((root.hunt?.pool?.[ME]?.status ?? 'in') !== 'in' || root.hunt!.endsAt <= serverNow()) return null
  return (
    <section className="px-5 pb-6 space-y-3"><p className="text-center text-sm text-ink2">撳一張當掃到，或者用「掃 QR」對住任何 QR</p>
      <div className="grid grid-cols-5 gap-2">{order.current.map((k) => {
        const c = root.hunt?.claims?.[k]
        return <button key={k} disabled={!!c} aria-label={c ? qrLabel(root.qr![k]) : '未開嘅卡'} onClick={() => go(k)} className={`card aspect-square flex flex-col items-center justify-center text-xs p-1 ${c ? 'text-ink3' : 'text-goldhi text-xl'}`}>{c ? <><span>{qrLabel(root.qr![k])}</span><span className="truncate max-w-full">{root.players?.[c.pid]?.name}</span></> : '✦'}</button>
      })}</div></section>
  )
}
