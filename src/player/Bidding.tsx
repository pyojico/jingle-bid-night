import { useState } from 'react'
import { choiceText } from '../lib/defaults'
import { bag, CARDS, cardBlock, hasXray, holds } from '../lib/cards'
import { choiceStatus, eligible, wonGift } from '../lib/logic'
import { api, useStore } from '../lib/store'
import type { Opt } from '../lib/types'
import { Coin, Divider, Msg, secsLeft, useRun } from '../lib/ui'

export function ChoicePage({ n, pid, now }: { n: 1 | 2 | 3; pid: string; now: number }) {
  const { root, config, state } = useStore()
  const c = root.choices?.[`c${n}`], status = choiceStatus(c, now), text = choiceText(n, config.choice2Threshold)
  const saved = c?.picks?.[pid]?.option
  const [sel, setSel] = useState<Opt | null>(null)
  const { run, busy, msg } = useRun()
  const pick = sel ?? saved, discuss = secsLeft(c?.discussUntil, now)
  const head = <div className="text-center space-y-2"><p className="en text-xs text-gold">Choice {['', 'I', 'II', 'III'][n]}</p><h2 className="font-serif text-3xl">{text.title}</h2></div>

  if (status === 'revealed') {
    const r = c!.result!, shown = now >= (r.flips?.[pid] ?? r.revealedAt), o = r.options?.[pid], pay = r.payouts?.[pid] ?? 0
    return (
      <div className="my-auto text-center space-y-6">{head}
        {!shown ? <p className="text-ink2">(◎_◎;) 揭曉緊，睇大螢幕…</p> : (
          <div className="a-pop card p-8 space-y-3">
            <p className="text-ink2">你揀咗</p><p className="font-serif text-3xl">{o ? text[o].title : '冇揀'}</p>
            {r.cards?.[pid] && <p className="text-xl">抽到「{r.cards[pid]}」</p>}
            <Divider /><p className="font-serif text-4xl text-goldhi">{pay < 0 ? '−' : '+'}{Math.abs(pay)}</p>
          </div>)}
      </div>)
  }
  if (status === 'closed' || (status === 'idle' && state.phase === 'choice1_reveal')) return (
    <div className="my-auto text-center space-y-6">{head}<Divider />
      <p className="font-serif text-xl">{saved ? `你揀咗「${text[saved].title}」` : '你今次冇揀'}</p><p className="text-ink2">(￣^￣)ゞ 鎖定！等揭曉</p></div>)
  const left = c?.closesAt ? secsLeft(c.closesAt, now) : null
  return (
    <div className="my-auto space-y-5">{head}
      <p className="text-center text-ink2 h-6">
        {status === 'idle' ? (discuss ? <>討論時間 <span className="font-serif text-goldhi">{discuss}</span></> : '(｡•́︿•̀｡) 等 MC 開始…') : left !== null ? <span className="font-serif text-2xl text-goldhi">{left}</span> : '截止前可以改'}
      </p>
      <div className="grid grid-cols-2 gap-3">
        {(['A', 'B'] as Opt[]).map((o) => (
          <button key={o} disabled={status !== 'open'} aria-pressed={pick === o} onClick={() => setSel(o)}
            className={`card p-4 py-8 text-center space-y-4 flex flex-col ${pick === o ? 'btn-on' : ''}`}>
            <span className="font-serif font-semibold text-3xl">{text[o].title}</span>
            <span className="text-sm text-ink2">{text[o].cond}</span>
            <span className="text-sm text-goldhi mt-auto">{text[o].reward}</span>
          </button>
        ))}
      </div>
      {status === 'open' && (saved && pick === saved
        ? <p className="text-center font-serif text-lg min-h-[48px]">(￣^￣)ゞ 鎖定！等揭曉</p>
        : <button className="btn-gold w-full" disabled={!pick || busy} onClick={() => run(() => api.pick(n, pid, pick!))}>{busy ? '送出緊…' : '確認'}</button>)}
      <Msg msg={msg} />
    </div>
  )
}

export function SealedPage({ pid, now }: { pid: string; now: number }) {
  const { root, state } = useStore()
  const id = state.sealedRound!, rd = root.sealed?.[id]
  const [val, setVal] = useState('')
  const [edit, setEdit] = useState(false)
  const { run, busy, msg, setMsg } = useRun()
  if (!rd) return null
  const g = root.gifts?.[`g${rd.giftNo}`], bal = root.players?.[pid]?.balance ?? 0
  const bid = rd.bids?.[pid], left = secsLeft(rd.deadline, now), res = rd.result
  const mineWon = wonGift(root, pid)
  const can = eligible(root, rd.giftNo).includes(pid)
  const n = Number(val), valid = val !== '' && Number.isInteger(n) && n >= 0 && n <= bal
  const send = (a: number) => run(async () => { await api.bid(id, pid, a); setEdit(false); setVal('') })

  let body
  if (rd.status === 'sold' && res?.soldAt && now >= res.soldAt) {
    const w = root.players?.[res.winnerPid!], me = res.winnerPid === pid, swapped = res.swap?.pid === pid
    body = <div className="a-pop card p-8 text-center space-y-3">
      <p className="text-goldhi text-xl">{me || swapped ? 'ヽ(°〇°)ﾉ SOLD！' : 'SOLD'}</p>
      <p className="font-serif text-2xl">{swapped ? `你攞到 #${res.swap!.giftNo}` : me ? `你投得 #${rd.giftNo}` : `${w?.name ?? '?'} 投得`}</p>
      <Coin n={res.price} className="text-xl" /></div>
  } else if (rd.status === 'unsold') body = <p className="text-center text-xl">(・_・;) 流拍…<br /><span className="text-sm text-ink2">放去最尾再拍</span></p>
  else if (rd.status === 'tie' || rd.status === 'sold') body = <p className="text-center text-ink2">(◎_◎;) 開價緊，睇大螢幕…</p>
  else if (g?.ownerPid === pid) body = <p className="text-center text-xl">(〃▽〃) 呢份係你送嘅</p>
  else if (mineWon) body = <p className="text-center text-xl">(￣▽￣)ノ 你已經有禮物，休息吓</p>
  else if (rd.status === 'shown') body = <p className="text-center text-ink2">(｡•́︿•̀｡) 等 MC 開始投標…</p>
  else if (!can || left <= 0) body = <p className="text-center text-xl">{bid ? '(￣^￣)ゞ 鎖定！' : '時間到'}<br /><span className="text-sm text-ink2">{bid ? (bid.amount ? `你出價 ◈ ${bid.amount}` : '你放棄咗') : '你今輪冇出價'}</span></p>
  else if (bid && !edit) body = <div className="text-center space-y-5">
    <p className="font-serif text-xl">(￣^￣)ゞ 鎖定！</p>
    <p className="font-serif text-3xl text-goldhi">{bid.amount ? `◈ ${bid.amount}` : '放棄'}</p>
    <button className="btn px-8" onClick={() => setEdit(true)}>改出價</button></div>
  else body = (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); valid ? send(n) : setMsg({ text: n > bal ? '唔夠幣' : '入返個整數', bad: true }) }}>
      <p className="text-center text-ink2">我有 <Coin n={bal} className="text-xl" /></p>
      <input className="field text-center font-serif" style={{ fontSize: 32, minHeight: 72 }} autoFocus inputMode="numeric" pattern="[0-9]*" aria-label="出價" placeholder="出價"
        value={val} onChange={(e) => setVal(e.target.value.replace(/\D/g, '').slice(0, 5))} />
      {n > bal && <p className="text-center text-redfg text-sm">唔夠幣，最多 {bal}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button className="btn-gold" disabled={busy || !valid}>{busy ? '送出緊…' : '出價'}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => send(0)}>放棄</button>
      </div>
    </form>)
  return (
    <div className="my-auto space-y-6">
      <div className="flex items-end justify-between font-serif"><span className="text-5xl text-goldhi">#{rd.giftNo}</span>
        {rd.status === 'bidding' && <span role="timer" className={`text-4xl tabular-nums ${left <= 5 ? 'text-redfg' : ''}`}>{left}</span>}</div>
      <p className="font-serif text-2xl">{g?.adjectives.join(' · ')}</p><Divider />
      {body}
      {rd.status === 'bidding' && hasXray(root, pid) && <p className="card btn-on p-3 text-center">透視：已出價 <span className="font-serif text-xl">{Object.values(rd.bids ?? {}).filter((b) => b.amount > 0).length}</span> 人</p>}
      {rd.status === 'bidding' && left > 0 && <QuickCards pid={pid} now={now} run={run} busy={busy} />}
      <Msg msg={msg} />
    </div>
  )
}
/** 投標中即時用得嘅卡，唔使走去錢包搵。 */
function QuickCards({ pid, now, run, busy }: { pid: string; now: number; run: (f: () => unknown, ok?: string) => Promise<boolean>; busy: boolean }) {
  const { root } = useStore()
  const l = bag(root.players?.[pid]).filter(([, c]) => ['minus_time', 'plus_time', 'xray'].includes(c.cardId)), one = l.filter(([, c], i) => l.findIndex(([, x]) => x.cardId === c.cardId) === i)
  if (!one.length && !holds(root, pid, 'priority')) return null
  return <div className="space-y-2">{one.length > 0 && <><p className="text-sm text-ink2 text-center">即刻用卡</p><div className="flex justify-center gap-2">{one.map(([iid, c]) => <button key={iid} className="btn" disabled={busy || !!cardBlock(root, pid, iid, now)} onClick={() => run(() => api.useCard(pid, iid), `用咗${CARDS[c.cardId].name}`)}>{CARDS[c.cardId].name}</button>)}</div></>}
    {holds(root, pid, 'priority') && <p className="text-sm text-goldhi text-center">你有優先特權：平手自動贏</p>}</div>
}
