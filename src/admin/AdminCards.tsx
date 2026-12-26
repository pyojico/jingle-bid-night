/** 特權卡、商店、黑市、空投、道具降臨同相關設定。 */
import { useEffect, useState } from 'react'
import { bag, cardCfg, CARD_IDS, CARDS, DEFAULT_DIST, DEFAULT_DROP, isPending, ITEM_MAX, itemCount, itemPhase, pendingUses, TIERS } from '../lib/cards'
import { sortedPlayers } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import type { CardId, Tier } from '../lib/types'
import { Coin, secsLeft } from '../lib/ui'
import { Card, useAdmin } from './Admin'
import { PlayerGrid, Wallet } from './AdminCore'

const SRC = { shop: '商店', black: '黑市', drop: '跌落', item_drop: '道具降臨', admin: 'MC' }
export function Bank() {
  const [t, setT] = useState<'coin' | 'card' | 'shop'>('coin')
  return <>
    <div className="grid grid-cols-3 gap-2">{([['coin', '幣同記錄'], ['card', '派卡'], ['shop', '商店同黑市']] as const).map(([k, n]) => <button key={k} aria-pressed={t === k} className={`btn px-1 ${t === k ? 'btn-on' : ''}`} onClick={() => setT(k)}>{n}</button>)}</div>
    {t === 'coin' ? <><McPurse /><Wallet /></> : t === 'card' ? <CardDesk /> : <ShopDesk />}
  </>
}
function McPurse() {
  const { root } = useStore()
  const [open, setOpen] = useState(false), rows = Object.entries(root.ledger ?? {}).filter(([, e]) => e.pid === 'mc').sort((a, b) => b[1].ts - a[1].ts)
  return <Card title="MC 銀包" right={<Coin n={root.bank?.balance ?? 0} className="text-2xl" />}>
    <p className="text-sm text-ink2">商店、裝扮同黑市嘅錢都入呢度；拍賣同偷幣唔計。</p>
    {rows.length > 0 && <button className="btn w-full text-sm" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '收埋' : `睇 ${rows.length} 條收入`}</button>}
    {open && <ul className="divide-y divide-line text-sm">{rows.map(([id, e]) => <li key={id} className={`flex justify-between gap-3 py-2 ${e.undone ? 'line-through text-ink3' : ''}`}><span>{e.reason}</span><span className="font-serif text-goldhi">{e.amount > 0 ? '+' : ''}{e.amount}</span></li>)}</ul>}</Card>
}

/** 要 MC 確認嘅卡。喺所有分頁頂都會彈，唔使特登去搵。 */
export function PendingUses() {
  const { root } = useStore()
  const { run, busy } = useAdmin()
  return <>{pendingUses(root).map(([iid, u]) => (
    <div key={iid} role="alert" className="border-b border-gold bg-card px-4 py-3 flex items-center justify-center gap-3 flex-wrap">
      <span>{root.players![u.pid].name} 想用<span className="text-goldhi">{CARDS[u.cardId].name}</span>：{CARDS[u.cardId].effect}</span>
      <button className="btn-gold" disabled={busy} onClick={() => run(() => api.approveUse(iid), '生效咗')}>確認</button><button className="btn" disabled={busy} onClick={() => run(() => api.rejectUse(iid), '張卡退返俾佢')}>唔批</button></div>))}</>
}

const CardSelect = ({ v, set, note }: { v: CardId; set: (c: CardId) => void; note?: (c: CardId) => string }) => <select className="field" aria-label="卡" value={v} onChange={(e) => set(e.target.value as CardId)}>{TIERS.map((t) => <optgroup key={t} label={`${t} 級`}>{CARD_IDS.filter((c) => CARDS[c].tier === t).map((c) => <option key={c} value={c}>{CARDS[c].name}{note?.(c) ?? ''}</option>)}</optgroup>)}</select>
function CardDesk() {
  const { root } = useStore()
  const { run, busy, ask, say } = useAdmin()
  const [pid, setPid] = useState(''), [c, setC] = useState<CardId>('double'), p = root.players?.[pid], drop = (to: string | null) => run(async () => { say(await api.airdrop(to)) })
  const all = sortedPlayers(root).flatMap(([id, x]) => bag(x).map(([iid, k]) => ({ id, name: x.name, iid, k })))
  return <>
    <Card title="派卡同空投"><PlayerGrid sel={[pid]} onTap={(x) => setPid(x === pid ? '' : x)} mark={(x) => (bag(root.players?.[x]).length ? `${bag(root.players?.[x]).length} 卡` : undefined)} />
      <div className="flex gap-2"><CardSelect v={c} set={setC} /><button className="btn-gold shrink-0" disabled={!p || busy} onClick={() => run(() => api.giveCard(pid, c), `派咗${CARDS[c].name}俾 ${p!.name}`)}>派卡</button></div>
      <div className="grid grid-cols-2 gap-2"><button className="btn" disabled={!p || busy} onClick={() => drop(pid)}>空投俾{p ? ` ${p.name}` : '揀咗嗰個'}</button><button className="btn" disabled={busy} onClick={() => drop(null)}>空投俾隨機一個</button></div>
      <p className="text-xs text-ink3">空投會跟跌落表抽一張卡。</p></Card>
    <Card title={`玩家手上 ${all.length} 張卡`}>{!all.length && <p className="text-ink3">未有人有卡</p>}<ul className="divide-y divide-line">{all.map(({ id, name, iid, k }) => <li key={iid} className="flex items-center gap-2 py-2"><span className="flex-1">{name} · {CARDS[k.cardId].name} <span className="text-xs text-ink3">{SRC[k.source]}{isPending(root, iid) ? ' · 等確認' : ''}</span></span><button className="btn text-sm" disabled={busy} onClick={() => ask(`收返 ${name} 張「${CARDS[k.cardId].name}」？`, () => api.takeCard(id, iid), '收返咗')}>收卡</button></li>)}</ul></Card>
  </>
}
function ShopDesk() {
  const { root } = useStore()
  const { run, busy, ask } = useAdmin()
  const [pid, setPid] = useState(''), [c, setC] = useState<CardId>('triple'), [price, setPrice] = useState(''), p = root.players?.[pid], on = !!root.shop?.open, n = Number(price), bad = !!p && n > p.balance
  return <>
    <Card title={`商店${on ? '開緊' : '休息中 ☾'}`}><button className={on ? 'btn w-full' : 'btn-gold w-full'} disabled={busy} onClick={() => run(() => api.setShop(!on), on ? '收咗舖' : '開咗舖')}>{on ? '收舖' : '開舖'}</button><StockTable cols={['shopStock']} /></Card>
    <Card title="黑市"><PlayerGrid sel={[pid]} onTap={(x) => setPid(x === pid ? '' : x)} />
      <CardSelect v={c} set={setC} note={(x) => `（剩 ${cardCfg(root, x).blackStock}）`} />
      <div className="flex gap-2"><input className="field" inputMode="numeric" aria-label="黑市價錢" placeholder="價錢" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
        <button className="btn-gold shrink-0" disabled={busy || !p || price === '' || bad || cardCfg(root, c).blackStock < 1} onClick={() => ask(`${p!.name} 用 ◈ ${n} 買「${CARDS[c].name}」？`, async () => { await api.buyCard(pid, c, n); setPrice(''); setPid('') }, '成交')}>成交</button></div>
      {bad && <p role="alert" className="bg-redbg text-redfg rounded-card px-3 py-2">唔夠幣：{p.name} 得 {p.balance}</p>}{cardCfg(root, c).blackStock < 1 && <p className="text-sm text-ink2">呢張黑市賣晒，下面可以加庫存。</p>}
      <StockTable cols={['blackStock']} /></Card>
  </>
}
const LABEL = { shopPrice: '商店價', shopStock: '商店庫存', blackStock: '黑市庫存' }
/** 改完離開個格就即時儲存。 */
function Num({ v, save, label, step }: { v: number; save: (n: number) => void; label: string; step?: number }) {
  const [t, set] = useState(String(v))
  useEffect(() => set(String(v)), [v])
  return <input className="field !px-2 text-center" type="number" min={0} step={step} aria-label={label} value={t} onChange={(e) => set(e.target.value)} onBlur={() => { const n = Math.max(0, Number(t) || 0); if (n !== v) save(n); set(String(n)) }} />
}
export function StockTable({ cols }: { cols: (keyof typeof LABEL)[] }) {
  const { root } = useStore()
  const { run } = useAdmin()
  const rows = CARD_IDS.filter((c) => cols.includes('blackStock') || CARDS[c].tier !== 'III')
  return <div className="grid items-center gap-2 text-sm" style={{ gridTemplateColumns: `minmax(0,1fr) repeat(${cols.length}, 76px)` }}><span />{cols.map((k) => <span key={k} className="text-center text-ink2 text-xs">{LABEL[k]}</span>)}
    {rows.map((c) => [<span key={c}>{CARDS[c].name} <span className="text-ink3">{CARDS[c].tier}</span></span>, ...cols.map((k) => (k !== 'blackStock' && CARDS[c].tier === 'III' ? <span key={c + k} className="text-center text-ink3">—</span> : <Num key={c + k} label={`${CARDS[c].name} ${LABEL[k]}`} v={cardCfg(root, c)[k]} save={(n) => run(() => api.setCardCfg(c, k, n), '已儲存')} />))])}</div>
}
export function CardSettings() {
  const { config } = useStore()
  const { run } = useAdmin()
  const drop = { ...DEFAULT_DROP, ...config.dropTable }, dist = { ...DEFAULT_DIST, ...config.itemDist }, sum = TIERS.reduce((s, t) => s + drop[t], 0), total = TIERS.reduce((s, t) => s + dist[t], 0)
  const trio = (v: Record<Tier, number>, save: (x: Record<Tier, number>) => void, mul: number, unit: string) => <div className="grid grid-cols-3 gap-2">{TIERS.map((t) => <label key={t} className="text-sm text-ink2">{t} 級{unit}<Num label={`${t} 級`} v={Math.round(v[t] * mul)} save={(n) => save({ ...v, [t]: n / mul })} /></label>)}</div>
  return <>
    <Card title="卡表"><StockTable cols={['shopPrice', 'shopStock', 'blackStock']} /><p className="text-xs text-ink3">金卡（III）唔喺商店賣。改完撳第二度就會儲存。</p></Card>
    <Card title="跌落表">{trio(drop, (x) => run(() => api.setConfig({ dropTable: x }), '已儲存'), 100, ' %')}{Math.round(sum * 100) !== 100 && <p className="text-sm bg-redbg text-redfg rounded-card px-3 py-2">而家加埋 {Math.round(sum * 100)}%，會按比例計。</p>}</Card>
    <Card title="道具降臨分佈">{trio(dist, (x) => run(() => api.setConfig({ itemDist: x }), '已儲存'), 1, ' 張')}<p className={`text-sm ${total === 30 ? 'text-ink2' : 'bg-redbg text-redfg rounded-card px-3 py-2'}`}>共 {total} 張{total !== 30 && '，大螢幕係照 30 張排'}</p></Card>
  </>
}

export function ItemDropPanel() {
  const { root } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow(200), d = root.itemDrop, ph = itemPhase(root, now), left = Object.values(d?.slots ?? {}).filter((s) => !s.pid).length
  return <Card title="突發！道具降臨" right={ph === 'open' ? <span className="font-serif text-2xl text-goldhi tabular-nums">{secsLeft(d!.deadline, now)}</span> : undefined}>
    {ph === 'idle' && <><p className="text-sm text-ink2">30 張蓋卡，每人最多 {ITEM_MAX} 張，30 秒。叫大家開定手機先撳。</p><button className="btn-gold w-full !min-h-[64px] text-xl" disabled={busy} onClick={() => run(() => api.startItemDrop())}>開始</button></>}
    {ph === 'ready' && <p className="text-center font-serif text-3xl text-goldhi">{secsLeft(d!.startAt, now)}…</p>}
    {ph === 'open' && <><p className="text-center">剩 {left} 張</p><button className="btn w-full" disabled={busy} onClick={() => run(() => api.endItemDrop())}>即刻完結</button></>}
    {ph === 'over' && <><p className="text-goldhi">完咗 ✦</p><ul className="divide-y divide-line text-sm">{sortedPlayers(root).map(([p, x]) => <li key={p} className="flex justify-between py-1.5"><span>{x.name}</span><span className="text-ink2">{Object.values(d!.slots).filter((s) => s.pid === p).map((s) => CARDS[s.cardId].name).join('、') || '—'}</span><span className="font-serif text-goldhi">{itemCount(root, p)}</span></li>)}</ul>
      <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('再玩一次？大家已經攞咗嘅卡會留低。', () => api.startItemDrop())}>再嚟一次</button></>}
  </Card>
}
