/** 錢包：記錄、特權卡背包、商店；同埋執到卡嘅翻牌動畫。 */
import { useEffect, useRef, useState } from 'react'
import { bag, cardBlock, cardCfg, CARD_IDS, CARDS, controlGifts, FRAMES, isPending, moneyBlock, ownsVip, VIP_PRICE } from '../lib/cards'
import { shownBalance, sortedPlayers } from '../lib/logic'
import { api, serverNow, useStore } from '../lib/store'
import type { CardId, Player } from '../lib/types'
import { Avatar, CardFace, Coin, Msg, Sheet, useRun } from '../lib/ui'

export type WalletTab = 'cards' | 'shop' | 'log'
export default function Wallet({ pid, p, now, tab, setTab, onClose }: { pid: string; p: Player; now: number; tab: WalletTab; setTab: (t: WalletTab) => void; onClose: () => void }) {
  const n = bag(p).length
  return (
    <div className="space-y-5 a-fade">
      <div className="flex items-center justify-between"><button className="btn" onClick={onClose}>← 返去</button><Coin n={shownBalance(useStore().root, pid, now)} className="text-3xl" /></div>
      <div className="grid grid-cols-3 gap-2">{([['cards', `特權卡${n ? ` ${n}` : ''}`], ['shop', '商店'], ['log', '記錄']] as const).map(([k, t]) => <button key={k} aria-pressed={tab === k} className={`btn px-1 ${tab === k ? 'btn-on' : ''}`} onClick={() => setTab(k)}>{t}</button>)}</div>
      {tab === 'cards' ? <Bag pid={pid} p={p} now={now} toShop={() => setTab('shop')} /> : tab === 'shop' ? <Shop pid={pid} p={p} now={now} /> : <Log pid={pid} now={now} />}
    </div>)
}

function Bag({ pid, p, now, toShop }: { pid: string; p: Player; now: number; toShop: () => void }) {
  const { root } = useStore()
  const { run, busy, msg } = useRun()
  const [open, setOpen] = useState<string | null>(null), [target, setTarget] = useState('')
  const list = bag(p), cur = open ? p.cards?.[open] : undefined, d = cur && CARDS[cur.cardId], m = p.activeMultiplier, why = open && cur ? cardBlock(root, pid, open, now) : null
  const close = () => { setOpen(null); setTarget('') }
  return (
    <div className="space-y-3">
      {m && <p className="card btn-on p-4 text-center">{m.value === 3 ? '三倍卡' : '雙倍卡'}生效緊：下一次 game 派幣 ×{m.value}</p>}
      {!list.length && <div className="text-center space-y-4 py-8"><p className="text-ink2">仲未有特權卡</p><button className="btn px-8" onClick={toShop}>去商店</button></div>}
      {list.map(([iid, c]) => { const w = cardBlock(root, pid, iid, now)
        return <CardFace key={iid} id={c.cardId}><div className="mt-3 flex items-center gap-3"><span className="flex-1 text-sm text-ink2">{w ? (isPending(root, iid) ? w : `而家用唔到：${w}`) : CARDS[c.cardId].when}</span>
          <button className={w ? 'btn' : 'btn-gold'} disabled={!!w || busy} onClick={() => { setTarget(''); setOpen(iid) }}>使用</button></div></CardFace> })}
      {open && cur && d && <Sheet onClose={close}><div className="space-y-4">
        <CardFace id={cur.cardId} />
        {d.target === 'player' && <><p className="text-sm text-ink2">揀邊個？</p><div className="grid grid-cols-2 gap-2">{sortedPlayers(root).filter(([x]) => x !== pid).map(([x, q]) => <button key={x} aria-pressed={target === x} className={`btn flex items-center gap-3 px-3 py-2 ${target === x ? 'btn-on' : ''}`} onClick={() => setTarget(x)}><Avatar p={q} size={30} /><span className="truncate">{q.name}</span></button>)}</div></>}
        {d.target === 'gift' && <><p className="text-sm text-ink2">下一份拍邊份？</p><div className="grid grid-cols-2 gap-2">{controlGifts(root).map((no) => { const g = root.gifts![`g${no}`]; return <button key={no} aria-pressed={target === String(no)} className={`btn py-2 ${target === String(no) ? 'btn-on' : ''}`} onClick={() => setTarget(String(no))}><span className="font-serif text-goldhi">#{no}</span> {g.adjectives[g.catalogIdx]}</button> })}</div></>}
        {why && <p className="text-center text-redfg">而家用唔到：{why}</p>}
        <button className="btn-gold w-full" disabled={busy || !!why || (!!d.target && !target)} onClick={() => run(async () => { await api.useCard(pid, open, target); close() }, cur.cardId === 'double' || cur.cardId === 'triple' ? '等 MC 確認' : '用咗！')}>使用</button>
        <button className="btn w-full" onClick={close}>取消</button></div></Sheet>}
      <Msg msg={msg} />
    </div>)
}

function Shop({ pid, p, now }: { pid: string; p: Player; now: number }) {
  const { root } = useStore()
  const { run, busy, msg } = useRun()
  const [buy, setBuy] = useState<{ name: string; price: number; f: () => unknown } | null>(null)
  if (!root.shop?.open) return <div className="text-center py-12 space-y-2"><p className="font-serif text-2xl">商店休息中 ☾</p><p className="text-ink2">等 MC 開舖</p></div>
  const why = moneyBlock(root, now), Buy = ({ price, out, f, name }: { price: number; out?: string; f: () => unknown; name: string }) => <button className={out || price > p.balance ? 'btn shrink-0' : 'btn-gold shrink-0'} disabled={busy || !!out || !!why || price > p.balance} onClick={() => setBuy({ name, price, f })}>{out ?? `◈ ${price}`}</button>
  const looks: [string, string, number, boolean][] = [...Object.entries(FRAMES).filter(([, f]) => f.price).map(([id, f]) => [id, `${f.name}邊框`, f.price, !!p.owned?.[id]] as [string, string, number, boolean]), ['vip', 'VIP 主題', VIP_PRICE, ownsVip(root, pid, now)]]
  return (
    <div className="space-y-3">
      {why && <p className="card p-3 text-center text-ink2">{why}</p>}
      {CARD_IDS.filter((c) => CARDS[c].tier !== 'III').map((c: CardId) => { const s = cardCfg(root, c); return <CardFace key={c} id={c}><div className="mt-3 flex items-center gap-3"><span className="flex-1 text-sm text-ink2">剩 {s.shopStock} 張</span><Buy name={CARDS[c].name} price={s.shopPrice} out={s.shopStock < 1 ? 'SOLD OUT' : undefined} f={() => api.buyCard(pid, c)} /></div></CardFace> })}
      <h3 className="font-serif text-goldhi pt-3">裝扮</h3>
      {looks.map(([id, name, price, own]) => <div key={id} className="card p-4 pl-6 flex items-center gap-5"><Avatar p={{ avatar: p.avatar, frame: id === 'vip' ? p.frame : id }} size={36} /><span className="flex-1">{name}{id === 'vip' && <span className="block text-sm text-ink2">4 隻色、4 款公仔</span>}</span><Buy name={name} price={price} out={own ? '已有' : undefined} f={() => api.buyLook(pid, id)} /></div>)}
      {buy && <Sheet onClose={() => setBuy(null)}><div className="space-y-5 text-center"><p className="font-serif text-xl">用 ◈ {buy.price} 買「{buy.name}」？</p><p className="text-ink2">買完剩 ◈ {p.balance - buy.price}</p>
        <button className="btn-gold w-full" disabled={busy} onClick={() => { const b = buy; setBuy(null); run(b.f, `買咗「${b.name}」`) }}>確認</button><button className="btn w-full" onClick={() => setBuy(null)}>取消</button></div></Sheet>}
      <Msg msg={msg} />
    </div>)
}

function Log({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const log = Object.entries(root.ledger ?? {}).filter(([, e]) => e.pid === pid && e.ts <= now).sort((a, b) => b[1].ts - a[1].ts)
  return log.length ? <ul className="card divide-y divide-line">{log.map(([id, e]) => (
    <li key={id} className="flex justify-between gap-4 p-3"><span className={e.undone ? 'line-through text-ink3' : ''}>{e.reason}</span><span className="font-serif text-goldhi shrink-0">{e.kind === 'note' ? '—' : `${e.amount < 0 ? '−' : '+'}${Math.abs(e.amount)}`}</span></li>))}</ul> : <p className="text-ink3">未有記錄</p>
}

/** 新執到嘅卡：翻牌；III 級用金卡動畫。商店買嘅唔彈。搶緊道具嗰陣淨係彈金卡，2.6 秒自動收。 */
export function CardPop({ pid, rush }: { pid: string; rush: boolean }) {
  const { root } = useStore()
  const list = bag(root.players?.[pid]), seen = useRef<Set<string> | null>(null), [q, setQ] = useState<{ iid: string; id: CardId }[]>([])
  if (!seen.current) seen.current = new Set(list.filter(([, c]) => c.ts <= serverNow() - 8000).map(([k]) => k))
  useEffect(() => {
    const fresh = list.filter(([k]) => !seen.current!.has(k))
    if (!fresh.length) return
    fresh.forEach(([k]) => seen.current!.add(k))
    const show = fresh.filter(([, c]) => c.source !== 'shop' && (c.source !== 'item_drop' || CARDS[c.cardId].tier === 'III')).map(([iid, c]) => ({ iid, id: c.cardId }))
    if (show.length) setQ((x) => [...x, ...show])
  })
  const cur = q[0], gold = !!cur && CARDS[cur.id].tier === 'III', next = () => setQ((x) => x.slice(1))
  useEffect(() => { if (!cur || !rush) return; const t = setTimeout(next, 2600); return () => clearTimeout(t) }, [cur?.iid, rush])
  if (!cur) return null
  return (
    <button key={cur.iid} onClick={next} className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center gap-7 p-8 overflow-hidden">
      {gold && <span aria-hidden className="a-rays absolute w-[180vmax] h-[180vmax]" />}
      <span className="relative en text-sm text-goldhi">{gold ? 'Gold Card' : 'You Got'}</span>
      <span className={`relative block w-full max-w-xs text-left ${gold ? 'a-gold' : 'a-flip'}`}><CardFace id={cur.id} className="!p-6"><p className="mt-3 text-sm text-ink2">{CARDS[cur.id].when}</p></CardFace></span>
      <span className="relative text-sm text-ink2">{rush ? '撳一下，繼續搶' : '已經入咗你錢包，撳一下繼續'}</span>
    </button>)
}
