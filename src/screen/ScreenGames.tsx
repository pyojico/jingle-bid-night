import { bombsLeft, huntStatus, MISS, qrLabel, reactionBoard, reactionDone, roman, sortedPlayers } from '../lib/logic'
import { useStore } from '../lib/store'
import { Divider, secsLeft } from '../lib/ui'
import { Av, En, T, vw } from './Screen'

export function ReactionScreen({ now }: { now: number }) {
  const { root, state } = useStore()
  const x = root.reaction!, g = root.games?.[state.gameId!], total = g?.rounds ?? 5, done = reactionDone(root, now), end = done && x.round >= total
  const cur = x.times?.[x.key] ?? {}
  const head = <><En>{g?.name} · {roman(x.round)} / {roman(total)}</En></>
  if (!done) return (
    <div className="h-full flex flex-col items-center justify-center" style={{ gap: vw(3) }}>{head}<T s={7} className="font-serif font-semibold">望實手機！</T><Divider />
      <div className="flex flex-wrap justify-center" style={{ gap: vw(2) }}>{sortedPlayers(root).map(([pid, p]) => <div key={pid} className="flex flex-col items-center" style={{ gap: vw(0.5) }}><Av p={p} s={5} dim={cur[pid] === undefined} /><T s={1.3} className={cur[pid] === undefined ? 'text-ink3' : 'text-goldhi'}>{p.name}</T></div>)}</div></div>)
  const rows = reactionBoard(root, now)
  return (
    <div className="h-full flex flex-col items-center justify-center" style={{ gap: vw(2) }}>{head}<T s={3.6} className="font-serif">{end ? '最終平均' : '平均成績'}</T>
      <div className="grid grid-cols-2 grid-flow-col w-full" style={{ gap: `${vw(0.9)} ${vw(4)}`, gridTemplateRows: `repeat(${Math.ceil(rows.length / 2)}, auto)` }}>{rows.map((r) => {
        const t = cur[r.pid]
        return <div key={r.pid} className="flex items-center border-b border-line" style={{ gap: vw(1.4), paddingBottom: vw(0.7) }}><T s={2.3} className="font-serif text-goldhi w-[3em] text-center">{roman(r.rank)}</T><Av p={r.p} s={3.4} dim={r.rank > 3} /><T s={2.2} className="font-serif flex-1 min-w-0 truncate">{r.p.name}</T>
          <T s={1.4} className="text-ink3">{t === undefined ? '冇撳' : t >= MISS ? '999' : `今回合 ${t}`}</T><T s={2.4} className="font-serif text-goldhi tabular-nums">{r.avg}</T></div>
      })}</div></div>)
}

export function HuntScreen({ now }: { now: number }) {
  const { root } = useStore()
  const h = root.hunt!, live = huntStatus(root, now) === 'live', left = secsLeft(h.endsAt, now), nm = (p: string) => root.players?.[p]?.name ?? '?'
  const feed = [
    ...Object.entries(h.claims ?? {}).map(([t, c]) => { const q = root.qr?.[t]; return { k: t, ts: c.ts, bad: q?.type === 'bomb', text: q?.type === 'bomb' ? `${nm(c.pid)} 踩中炸彈！` : q?.type === 'empty' ? `${nm(c.pid)} 搵到空嘅` : `${nm(c.pid)} 搵到 ${qrLabel(q)}` } }),
    ...Object.entries(h.pool ?? {}).filter(([, x]) => x.status === 'out').map(([p, x]) => ({ k: 'o' + p, ts: x.at, bad: false, text: `${nm(p)} ${x.at < h.endsAt ? '收手' : '入錢包'} ◈ ${x.amount}` })),
  ].sort((a, b) => b.ts - a.ts).slice(0, 7)
  return (
    <div className="h-full grid grid-cols-2 items-center" style={{ gap: vw(5) }}>
      <div className="flex flex-col items-center text-center" style={{ gap: vw(2) }}><En>Bonus Hunt</En><T s={11} className={`font-serif tabular-nums ${live && left <= 15 ? 'text-redfg' : ''}`}>{live ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : <span style={{ fontSize: vw(6) }}>時間到</span>}</T><Divider />
        <T s={3} className="font-serif">剩低 <span className="text-goldhi">{bombsLeft(root)}</span> 個炸彈</T>
        <div className="grid grid-cols-5" style={{ gap: vw(1.2) }}>{sortedPlayers(root).map(([pid, p]) => { const s = h.pool?.[pid]?.status ?? 'in'; return <div key={pid} className="flex flex-col items-center" style={{ gap: vw(0.4) }}><Av p={p} s={3.8} dim={s === 'bust'} /><T s={1.2} className={s === 'bust' ? 'line-through text-ink3' : s === 'out' ? 'text-goldhi' : ''}>{p.name}{s === 'out' ? ' ✦' : ''}</T></div> })}</div></div>
      <div className="flex flex-col" style={{ gap: vw(1.2) }}>{feed.length ? feed.map((f, i) => <div key={f.k} className={`a-fade rounded-card border ${f.bad ? 'bg-redbg text-redfg border-redbg' : 'bg-card border-line'}`} style={{ padding: `${vw(1)} ${vw(2)}`, opacity: 1 - i * 0.09 }}><T s={2.2} className="font-serif">{f.text}</T></div>) : <T s={2.2} className="text-ink2 text-center">(◎_◎;) 開始搵 QR！</T>}</div>
    </div>)
}
