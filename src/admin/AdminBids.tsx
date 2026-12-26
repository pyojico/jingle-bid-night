import { useState } from 'react'
import { holds } from '../lib/cards'
import { choiceText } from '../lib/defaults'
import { choiceStatus, eligible, giftNoOf, phaseChoice, sealedPlan, soloScores, sortedPlayers, wonGift } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import { secsLeft } from '../lib/ui'
import { Card, useAdmin } from './Admin'
import { PlayerGrid } from './AdminCore'

export function Auction() {
  const { root } = useStore()
  const { run, busy, ask } = useAdmin()
  const [name, setName] = useState(''), [pid, setPid] = useState(''), [price, setPrice] = useState('')
  const p = root.players?.[pid], n = Number(price), bad = !!p && n > p.balance
  const lots = Object.entries(root.swapLots ?? {}).sort((a, b) => b[1].ts - a[1].ts)
  return (
    <>
      <Card title="明拍">
        <input className="field" placeholder="拍品名（可選）" aria-label="拍品名" value={name} onChange={(e) => setName(e.target.value)} />
        <PlayerGrid sel={[pid]} onTap={(x) => setPid(x === pid ? '' : x)} />
        <div className="flex gap-2"><input className="field" inputMode="numeric" placeholder="價錢" aria-label="價錢" value={price} onChange={(e) => setPrice(e.target.value.replace(/\D/g, ''))} />
          {[5, 10, 20].map((d) => <button key={d} className="btn shrink-0 px-3" onClick={() => setPrice(String(n + d))}>+{d}</button>)}</div>
        {bad && <p role="alert" className="bg-redbg text-redfg rounded-card px-3 py-2">出價無效：{p.name} 得 {p.balance} 幣</p>}
        <div className="grid grid-cols-2 gap-2">
          <button className="btn" disabled={busy || bad} onClick={() => run(() => api.showAuction({ name: name.trim() || '神秘拍品', price: n, pid: pid || null }), '推咗上大螢幕')}>推上大螢幕</button>
          <button className="btn-gold" disabled={busy || !p || bad || price === ''} onClick={() => ask(`${p!.name} 用 ◈ ${n} 投得「${name.trim() || '神秘拍品'}」？`, async () => { await api.sellLot(name, pid, n); setName(''); setPid(''); setPrice('') }, 'SOLD')}>成交扣幣</button>
        </div>
        <button className="btn w-full text-sm" onClick={() => run(() => api.showAuction(null))}>清走大螢幕拍品</button>
      </Card>
      <Card title="成交列表">{!lots.length && <p className="text-ink3">未有成交</p>}<ul className="divide-y divide-line">{lots.map(([id, l]) => (
        <li key={id} className="flex items-center gap-2 py-2"><span className={`flex-1 ${l.cancelled ? 'line-through text-ink3' : ''}`}>{l.name} → {root.players?.[l.winnerPid]?.name ?? '?'} <span className="text-goldhi font-serif">◈ {l.price}</span></span>
          {!l.cancelled && <button className="btn text-sm" onClick={() => ask(`取消「${l.name}」成交，退返 ${l.price} 幣？`, () => api.cancelLot(id), '已退幣')}>取消成交</button>}</li>))}</ul></Card>
    </>
  )
}

/** fixed：喺「而家」頁跟住環節，唔俾揀第二條。 */
export function Choices({ fixed }: { fixed?: number }) {
  const { root, state, config } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const [pickTab, setTab] = useState<number>(phaseChoice(state.phase) ?? 1), tab = fixed ?? pickTab
  const [sec, setSec] = useState(30), [mark, setMark] = useState<Record<string, 'top' | 'bottom'>>({})
  const c = root.choices?.[`c${tab}`], s = choiceStatus(c, now), text = choiceText(tab, config.choice2Threshold)
  const pids = sortedPlayers(root).map(([p]) => p), missing = pids.filter((p) => !c?.picks?.[p])
  const top = pids.filter((p) => mark[p] === 'top'), bottom = pids.filter((p) => mark[p] === 'bottom'), score = soloScores(root)
  const cycle = (p: string) => setMark((m) => { const o = { ...m }; if (!m[p]) o[p] = 'top'; else if (m[p] === 'top') o[p] = 'bottom'; else delete o[p]; return o })
  // 第 3 / 4 名或者尾 3 / 尾 4 同分：自動填會係亂揀，要提 MC
  const vals = pids.map((p) => score[p] ?? 0).sort((a, b) => b - a), len = vals.length
  const tied = len > 6 && (vals[2] === vals[3] || vals[len - 3] === vals[len - 4])
  const wrong = phaseChoice(state.phase) !== tab
  const auto = () => {
    const r = [...pids].sort((a, b) => (score[b] ?? 0) - (score[a] ?? 0)), m: typeof mark = {}
    r.slice(-3).forEach((p) => (m[p] = 'bottom')); r.slice(0, 3).forEach((p) => (m[p] = 'top')); setMark(m)
  }
  return (
    <>
      {!fixed && <div className="grid grid-cols-3 gap-2">{[1, 2, 3].map((n) => <button key={n} className={`btn ${tab === n ? 'btn-on' : ''}`} onClick={() => setTab(n)}>#{n} {choiceText(n, 0).A.title}/{choiceText(n, 0).B.title}</button>)}</div>}
      {wrong && <p className="text-sm text-redfg bg-redbg rounded-card px-3 py-2">而家唔係呢個環節，玩家手機見唔到。喺上面轉環節先。</p>}
      <Card title={`${text.title} ${{ idle: '未開始', open: '揀緊', closed: '已截止', revealed: '已揭曉' }[s]}`}>
        {s !== 'revealed' && <>
          {tab === 2 && s === 'idle' && <button className="btn w-full" disabled={busy} onClick={() => run(() => api.startDiscuss(2, c?.discussUntil && c.discussUntil > now ? 0 : 60))}>{secsLeft(c?.discussUntil, now) ? `討論中 ${secsLeft(c?.discussUntil, now)}（撳停）` : '開始 60 秒討論'}</button>}
          <div className="flex gap-2 items-center"><label className="text-sm text-ink2 flex items-center gap-2 shrink-0">倒數秒數<input className="field !w-20" type="number" min={0} value={sec} onChange={(e) => setSec(Math.max(0, +e.target.value || 0))} /></label>
            <button className="btn-gold flex-1" disabled={busy || s === 'open'} onClick={() => run(() => api.startChoice(tab, sec))}>{s === 'closed' ? '重開' : '開始'}</button>
            <button className="btn flex-1" disabled={busy || s !== 'open'} onClick={() => run(() => api.closeChoice(tab))}>截止{s === 'open' && c?.closesAt ? ` ${secsLeft(c.closesAt, now)}` : ''}</button></div>
          <p className="text-xs text-ink3">0 秒 = 唔限時，由你撳截止</p>
          {s !== 'idle' && <p className="text-sm">已揀 {pids.length - missing.length} / {pids.length}{missing.length > 0 && `，等緊：${missing.map((p) => root.players![p].name).join('、')}`}</p>}
        </>}
        {tab === 1 && s === 'closed' && <>
          <div className="flex justify-between items-center gap-2"><p className="text-sm text-ink2">撳名：頭 3 → 尾 3 → 清除。右邊係個人賽得幣，只供參考。</p><button className="btn text-sm shrink-0" onClick={auto}>按得幣填</button></div>
          <PlayerGrid sel={[...top, ...bottom]} onTap={cycle} mark={(p) => `${mark[p] === 'top' ? '頭' : mark[p] === 'bottom' ? '尾' : ''} ${score[p] ?? 0}`} />
          {tied && <p className="text-sm bg-redbg text-redfg rounded-card px-3 py-2">界線有人同分，「按得幣填」唔識分先後，請自己決定。</p>}
          <p className="text-sm">頭 {top.length} 人 · 尾 {bottom.length} 人</p></>}
        {s === 'closed' && <button className="btn-gold w-full" disabled={busy || (tab === 1 && (!top.length || !bottom.length))} onClick={() => ask(`揭曉同派幣？${tab === 1 ? `\n頭：${top.map((p) => root.players![p].name).join('、')}\n尾：${bottom.map((p) => root.players![p].name).join('、')}` : ''}`, () => api.revealChoice(tab, top, bottom), '揭曉緊')}>揭曉 + 派幣</button>}
        {s === 'revealed' && <>
          <p>{c!.result!.outcome}</p><ul className="text-sm divide-y divide-line">{pids.filter((p) => c!.result!.payouts?.[p] !== undefined).map((p) => { const o = c!.result!.options?.[p], v = c!.result!.payouts?.[p] ?? 0; return <li key={p} className="flex justify-between py-1.5"><span>{root.players![p].name}</span><span>{o ? text[o].title : '冇揀'} {c!.result!.cards?.[p] ?? ''}</span><span className="text-goldhi">{v > 0 ? '+' : ''}{v}</span></li> })}</ul>
          <button className="btn w-full" disabled={busy} onClick={() => ask('撤回揭曉？派咗嘅幣會退返，可以重新揭曉。', () => api.undoReveal(tab), '已撤回')}>撤回揭曉</button></>}
      </Card>
    </>
  )
}

export function Sealed() {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const [give, setGive] = useState<{ no: number; pid: string }>({ no: 0, pid: '' })
  const id = state.sealedRound, rd = id ? root.sealed?.[id] : undefined, nm = (p?: string) => root.players?.[p ?? '']?.name ?? '?'
  const gifts = Object.entries(root.gifts ?? {}).sort((a, b) => giftNoOf(a[0]) - giftNoOf(b[0])), left = gifts.filter(([, g]) => g.status !== 'sold')
  const el = rd ? eligible(root, rd.giftNo) : [], bids = Object.keys(rd?.bids ?? {}), plan = sealedPlan(root)
  const active = rd && ['shown', 'bidding', 'tie'].includes(rd.status), revealing = !!rd?.result && now < Math.max(rd.result.soldAt ?? 0, rd.result.revealAt + (rd.result.ordered?.length ?? 0) * 900)
  const need = Object.keys(root.players ?? {}).filter((p) => !wonGift(root, p)), noReg = Object.keys(root.players ?? {}).filter((p) => !gifts.some(([, g]) => g.ownerPid === p))
  const sold = Object.entries(root.sealed ?? {}).filter(([, r]) => r.status === 'sold').reverse()
  const next = () => {
    if (plan.kind === 'auto') ask(`最後一份：#${plan.giftNo} 自動派俾 ${nm(plan.pid)}（0 幣）？`, () => api.nextGift())
    else if (plan.kind === 'swap') ask(`剩低 #${plan.giftNo} 係 ${nm(plan.pid)} 自己送嘅，要同上一份對調：\n${nm(plan.pid)} 攞 #${plan.withGift}\n${nm(plan.withPid)} 改攞 #${plan.giftNo}`, () => api.nextGift())
    else run(() => api.nextGift())
  }
  return (
    <>
      {state.phase !== 'sealed' && <p className="text-sm text-redfg bg-redbg rounded-card px-3 py-2">而家唔係暗拍環節，喺上面轉環節先。</p>}
      {(noReg.length > 0 || left.length !== need.length) && <p className="text-sm bg-redbg text-redfg rounded-card px-3 py-2">禮物剩 {left.length} 份，未有禮物嘅人 {need.length} 個{noReg.length ? `；未登記：${noReg.map(nm).join('、')}` : ''}。冇嚟嘅人要先喺「玩家」刪走。</p>}
      {state.nextGift && <p className="card btn-on px-3 py-2 text-sm">主導權：下一份指定拍 #{state.nextGift}</p>}
      <Card title={rd ? `今輪 #${rd.giftNo} · ${{ shown: '已揭開', bidding: '投標中', tie: '平手', sold: 'SOLD', unsold: '流拍', cancelled: '已取消' }[rd.status]}` : `目錄 · 剩 ${left.length} 份`}>
        {rd?.status === 'shown' && <button className="btn-gold w-full" disabled={busy} onClick={() => run(() => api.startBidding(id!))}>開始投標（20 秒）</button>}
        {rd?.status === 'bidding' && <>
          <p className="font-serif text-4xl text-center text-goldhi">{secsLeft(rd.deadline, now)}</p>
          <p className="text-sm text-center">已回應 {bids.length} / {el.length}{el.length > bids.length && `，等緊：${el.filter((p) => !bids.includes(p)).map(nm).join('、')}`}</p>
          <div className="grid grid-cols-2 gap-2"><button className="btn" disabled={busy || now > rd.deadline!} onClick={() => run(() => api.extend(id!, 10))}>加時 10 秒</button>
            <button className="btn" disabled={busy} onClick={() => ask('即刻截止同判定？', () => api.settle(id!))}>即刻判定</button></div></>}
        {rd?.status === 'tie' && <><p>◈ {rd.result?.price} 平手{rd.result?.tie?.some((p) => holds(root, p, 'priority')) ? '，佢哋都有優先特權' : ''}，包剪揼後揀贏家：</p><PlayerGrid sel={[]} only={rd.result?.tie} onTap={(p) => ask(`${nm(p)} 贏？`, () => api.breakTie(id!, p), 'SOLD')} /></>}
        {rd?.status === 'sold' && <p className="font-serif text-xl">{nm(rd.result?.winnerPid)} ◈ {rd.result?.price}{rd.result?.swap && `；${nm(rd.result.swap.pid)} 攞 #${rd.result.swap.giftNo}`}</p>}
        {!active && <button className="btn-gold w-full" disabled={busy || revealing || state.phase !== 'sealed' || plan.kind === 'done' || plan.kind === 'stuck'} onClick={next}>{plan.kind === 'done' ? '全部拍晒 ✦' : plan.kind === 'auto' || plan.kind === 'swap' ? '派最後一份' : revealing ? '大螢幕揭曉緊…' : state.nextGift ? `下一份（#${state.nextGift}）` : '下一份（隨機）'}</button>}
        {rd && !revealing && rd.status !== 'bidding' && rd.status !== 'tie' && <button className="btn w-full" disabled={busy} onClick={() => run(() => api.showCatalog())}>{rd.status === 'shown' ? '取消今輪，' : ''}返去目錄</button>}
      </Card>
      <Card title="成交">{!sold.length && <p className="text-ink3">未有成交</p>}<ul className="divide-y divide-line">{sold.map(([k, r]) => <li key={k} className="flex items-center justify-between gap-2 py-2"><span>#{r.giftNo} → {nm(r.result?.winnerPid)} <span className="text-goldhi font-serif">◈ {r.result?.price}</span></span>
        <button className="btn text-sm" disabled={busy || !!active} onClick={() => ask(`取消 #${r.giftNo} 成交，退幣同放返入去再拍？`, () => api.cancelSealed(k), '已取消')}>取消成交</button></li>)}</ul></Card>
      {left.length > 0 && <Card title="手動派（後備）"><div className="flex gap-2">
        <select className="field" aria-label="禮物" value={give.no} onChange={(e) => setGive({ ...give, no: +e.target.value })}><option value={0}>禮物</option>{left.map(([k]) => <option key={k} value={giftNoOf(k)}>#{giftNoOf(k)}</option>)}</select>
        <select className="field" aria-label="俾邊個" value={give.pid} onChange={(e) => setGive({ ...give, pid: e.target.value })}><option value="">俾邊個</option>{need.map((p) => <option key={p} value={p}>{nm(p)}</option>)}</select>
        <button className="btn shrink-0" disabled={!give.no || !give.pid || busy} onClick={() => ask(`#${give.no} 直接派俾 ${nm(give.pid)}（0 幣）？`, async () => { await api.giveGift(give.no, give.pid); setGive({ no: 0, pid: '' }) }, '派咗')}>派</button></div></Card>}
    </>
  )
}

export function Unwrap() {
  const { root, state } = useStore()
  const { run, busy } = useAdmin()
  const gifts = Object.entries(root.gifts ?? {}).filter(([, g]) => g.status === 'sold').map(([k, g]) => [giftNoOf(k), g] as const).sort((a, b) => a[0] - b[0])
  const u = state.unwrap, cur = u && !u.openedAt ? u.giftNo : null, next = gifts.find(([, g]) => !g.unwrapped)
  return (
    <Card title={`拆禮物 · 已揭 ${gifts.filter(([, g]) => g.unwrapped).length} / ${gifts.length}`}>
      {state.phase !== 'unwrap' && <p className="text-sm text-redfg bg-redbg rounded-card px-3 py-2">而家唔係拆禮物環節，大螢幕見唔到。</p>}
      <button className="btn-gold w-full !min-h-[72px] text-xl" disabled={busy || (!cur && !next)} onClick={() => run(() => (cur ? api.openUnwrap(cur) : api.showUnwrap(next![0])))}>{cur ? `揭開 #${cur} 送禮人` : next ? `揭曉下一份（#${next[0]}）` : gifts.length ? '全部揭晒 ✦' : '未有成交禮物'}</button>
      <ul className="divide-y divide-line">{gifts.map(([no, g]) => <li key={no}><button className="w-full text-left py-2 min-h-[44px]" onClick={() => run(() => api.showUnwrap(no))}>#{no} {g.unwrapped ? `${root.players?.[g.ownerPid]?.name ?? '?'} → ${root.players?.[g.winnerPid ?? '']?.name ?? '?'}` : <span className="text-ink3">未揭（撳跳去呢份）</span>}</button></li>)}</ul>
    </Card>
  )
}
