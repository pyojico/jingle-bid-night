/** 大螢幕：特權卡通知、道具降臨、分隊動畫、頭 3 名。 */
import { CARDS, itemCount, itemPhase } from '../lib/cards'
import { ranking, roman, sortedPlayers, teamOf } from '../lib/logic'
import { useStore } from '../lib/store'
import type { Player, Team } from '../lib/types'
import { secsLeft, TIER_COLOR } from '../lib/ui'
import { Av, En, T, vw } from './Screen'

/** 用卡 / 執到卡：上方橫幅 4.5 秒；金卡：全屏 3 秒。 */
export function Banners({ now }: { now: number }) {
  const { root } = useStore()
  const live = Object.entries(root.banners ?? {}).filter(([, b]) => b.ts <= now && now < b.ts + 4500).sort((a, b) => a[1].ts - b[1].ts)
  const gold = live.filter(([, b]) => b.gold && now < b.ts + 3000).pop(), rows = live.filter(([, b]) => !b.gold).slice(-3), g = gold && root.players?.[gold[1].pid ?? '']
  return <>
    {rows.length > 0 && <div role="status" className="fixed inset-x-0 top-0 z-40 flex flex-col items-center" style={{ gap: vw(0.8), paddingTop: vw(1.6) }}>{rows.map(([id, b]) => <div key={id} className="a-pop card !border-gold flex items-center shadow-2xl shadow-black" style={{ gap: vw(1.4), padding: `${vw(0.9)} ${vw(2.4)}` }}>{b.pid && root.players?.[b.pid] && <Av p={root.players[b.pid]} s={3.2} />}<T s={2.2} className="font-serif">{b.text}</T></div>)}</div>}
    {gold && <div key={gold[0]} role="status" className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center overflow-hidden" style={{ gap: vw(2.6) }}>
      <span aria-hidden className="a-rays absolute w-[170vmax] h-[170vmax]" /><T s={7} className="a-pop relative font-serif font-semibold text-goldhi">✦ 金卡出現 ✦</T><div className="a-gold relative"><Av p={g} s={14} /></div><T s={4} className="relative font-serif">{g?.name}</T></div>}
  </>
}

export function ItemDropScreen({ now }: { now: number }) {
  const { root } = useStore()
  const d = root.itemDrop!, ph = itemPhase(root, now), all = sortedPlayers(root), left = secsLeft(d.deadline, now), n = Object.keys(d.slots).length
  if (ph === 'ready') return <div className="h-full flex flex-col items-center justify-center text-center" style={{ gap: vw(2.4) }}><En>Item Drop</En><T s={6.4} className="font-serif font-semibold">突發！道具降臨</T><T s={15} className="font-serif text-goldhi"><span key={secsLeft(d.startAt, now)} className="a-pop inline-block">{secsLeft(d.startAt, now)}</span></T><T s={2.4} className="text-ink2">用手機搶，每人最多 3 張</T></div>
  if (ph === 'over') return <div className="h-full flex flex-col items-center justify-center text-center" style={{ gap: vw(3) }}><En>Item Drop</En><T s={5} className="font-serif">搶完！</T>
    <div className="grid grid-cols-5 w-full" style={{ gap: vw(1.6) }}>{all.map(([p, x]) => { const c = itemCount(root, p); return <div key={p} className={`card flex items-center ${c ? 'btn-on' : ''}`} style={{ padding: vw(1.6), gap: vw(1.4) }}><Av p={x} s={4.4} dim={!c} /><T s={2} className="font-serif truncate flex-1 text-left">{x.name}</T><T s={3.4} className="font-serif text-goldhi">{c}</T></div> })}</div></div>
  return (
    <div className="h-full flex items-center" style={{ gap: vw(4) }}>
      <div className="flex flex-col items-center text-center shrink-0" style={{ gap: vw(2), width: vw(20) }}><En>Item Drop</En><T s={3.6} className="font-serif">道具降臨</T><T s={10} className={`font-serif tabular-nums ${left <= 5 ? 'text-redfg' : 'text-goldhi'}`}>{left}</T><T s={1.8} className="text-ink2">剩 {Object.values(d.slots).filter((s) => !s.pid).length} 張</T></div>
      <div className="flex-1 grid grid-cols-6" style={{ gap: vw(1) }}>{Array.from({ length: n }, (_, i) => { const s = d.slots[`s${i}`], c = CARDS[s.cardId]
        return <div key={i} className={`rounded-card flex items-center justify-center ${s.pid ? 'a-flip bg-card' : 'card !border-gold'}`} style={{ height: vw(9), gap: vw(0.8), ...(s.pid ? { border: `2px solid ${TIER_COLOR[c.tier]}` } : {}) }} >{s.pid ? <div className="flex flex-col items-center" style={{ gap: vw(0.5) }}><Av p={root.players?.[s.pid]} s={3.4} /><T s={1.4} className="font-serif">{c.name}</T></div> : <T s={3} className="text-gold">✦</T>}</div> })}</div>
    </div>)
}

/** 所有頭像由中間飛去紅白兩邊。 */
export function SplitScreen() {
  const { root } = useStore()
  const face = (p: string, t: Team, i: number, n: number) => { const x = root.players?.[p] as Player, cols = Math.ceil(n / 2), row = Math.floor(i / cols), col = i % cols
    return <div key={p} className="a-split absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center" style={{ left: `${(t === 'red' ? 0 : 50) + ((col + 0.5) / cols) * 50}%`, top: `${44 + row * 30}%`, gap: vw(1), animationDelay: `${i * 160 + (t === 'white' ? 80 : 0)}ms` }}><Av p={x} s={7} /><T s={2.4} className="font-serif whitespace-nowrap">{x?.name}</T></div> }
  const side = (t: Team) => { const l = teamOf(root, t); return l.map((p, i) => face(p, t, i, l.length)) }
  return <div className="h-full relative">
    <div className="absolute grid grid-cols-2" style={{ inset: `calc(-1 * ${vw(3)})` }}><div className="bg-redbg text-redfg flex justify-center" style={{ paddingTop: vw(5) }}><T s={5} className="font-serif font-semibold">紅隊</T></div><div className="flex justify-center" style={{ paddingTop: vw(5), background: '#4A443C' }}><T s={5} className="font-serif font-semibold">白隊</T></div></div>
    {side('red')}{side('white')}
  </div>
}

/** 待機用：而家頭 3 名，唔顯示幣數。 */
export function Top3({ now }: { now: number }) {
  const rows = ranking(useStore().root, now).filter((x) => x.rank <= 3).slice(0, 3)
  return <div className="flex justify-center" style={{ gap: vw(3) }}>{rows.map((x) => <div key={x.pid} className="flex items-center" style={{ gap: vw(1.2) }}><T s={2.4} className="font-serif text-goldhi">{roman(x.rank)}</T><Av p={x.p} s={3.6} /><T s={2.2} className="font-serif">{x.p.name}</T></div>)}</div>
}
