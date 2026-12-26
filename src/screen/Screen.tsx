import { useEffect, useState, type ReactNode } from 'react'
import QRCode from 'qrcode'
import { BID_STEP } from '../lib/api'
import { paidOf, prize } from '../lib/cards'
import { choiceText, DEFAULT_AWARDS, phaseInfo } from '../lib/defaults'
import { activeKind, choiceStatus, earned, gamesOf, giftNoOf, teamWins, phaseChoice, ranking, roman, shownBalance, sortedPlayers } from '../lib/logic'
import { useNow, useStore, useWakeLock } from '../lib/store'
import type { Opt, Phase, Player, Root, Team } from '../lib/types'
import { Avatar, Divider, secsLeft } from '../lib/ui'
import { Banners, ItemDropScreen, SplitScreen, Top3 } from './ScreenCards'
import { HuntScreen, ReactionScreen } from './ScreenGames'
import { PhotoScreen, SpyScreen, TeamScreen } from './ScreenParty'
import { QuizScreen } from './ScreenQuiz'

/** 全部用 vw / vh 計，16:9 幾大個芒都一樣。 */
export const vw = (n: number) => `min(${n}vw, ${(n * 16) / 9}vh)`
export const T = ({ s, children, className = '' }: { s: number; children: ReactNode; className?: string }) => <div style={{ fontSize: vw(s) }} className={`leading-tight ${className}`}>{children}</div>
const Center = ({ children, k }: { children: ReactNode; k?: string }) => <div key={k} className="a-fade h-full flex flex-col items-center justify-center text-center" style={{ gap: vw(2) }}>{children}</div>
export const En = ({ children, s = 1.5 }: { children: ReactNode; s?: number }) => <T s={s} className="en text-gold">{children}</T>
export function Av({ p, s = 5, dim }: { p?: Player; s?: number; dim?: boolean }) {
  const [px, set] = useState(0)
  useEffect(() => { const f = () => set(Math.min(innerWidth, (innerHeight * 16) / 9) * (s / 100)); f(); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [s])
  return <Avatar p={p} size={px} dim={dim} />
}

export default function Screen() {
  const { root, state } = useStore()
  const now = useNow(150), kind = state.rulesOpen ? 'none' : activeKind(root)
  useWakeLock()
  const c = phaseChoice(state.phase)
  const p = state.phase, res = root.results?.[state.gameId ?? ''], settled = !!res?.ts
  // 個人賽出結果 7 秒後自動轉排名變動
  const after = p === 'individual' && settled && !state.rulesOpen && now > res!.ts! + 7000
  return (
    <div className="marble h-dvh w-screen overflow-hidden cursor-default" style={{ padding: vw(3) }}>
      <Banners now={now} />
      {p === 'lobby' ? <Lobby />
        : c ? <Choice n={c} now={now} />
        : p === 'results' && state.award ? <AwardView id={state.award} now={now} />
        : p === 'results' || p === 'card' || after || ((p === 'individual' || p === 'team') && state.view === 'rank') ? <Ranking key={p + state.gameId} now={now} />
        : p === 'item_drop' && root.itemDrop ? <ItemDropScreen now={now} />
        : p === 'team' && state.split && !state.playing && now >= state.split && now < state.split + 9000 ? <SplitScreen key={state.split} />
        : kind === 'reaction' && root.reaction ? <ReactionScreen now={now} />
        : kind === 'quiz' && root.quiz && root.quiz.gameId === state.gameId ? <QuizScreen now={now} />
        : kind === 'spy' && root.spy?.gameId === state.gameId && !settled ? <SpyScreen now={now} />
        : kind === 'photo' && root.photo?.gameId === state.gameId && !settled ? <PhotoScreen now={now} />
        : kind === 'hunt' && root.hunt ? <HuntScreen now={now} />
        : p === 'individual' || p === 'team' || p === 'bonus' ? (settled ? <GameResultView id={state.gameId!} /> : p === 'team' && root.games?.[state.gameId ?? ''] ? <TeamScreen now={now} /> : <GameView />)
        : p === 'sealed' ? (state.sealedRound ? <SealedRound key={state.sealedRound} now={now} /> : <Catalog now={now} />)
        : p === 'unwrap' ? <Unwrap />
        : <OpenAuction now={now} />}
    </div>
  )
}

function Lobby() {
  const { root } = useStore()
  const [qr, setQr] = useState('')
  const url = location.origin
  useEffect(() => { QRCode.toDataURL(url, { margin: 2, width: 900, color: { dark: '#0E0C0B', light: '#EDE6DA' } }).then(setQr) }, [url])
  const all = sortedPlayers(root)
  const group = (t: Team | null, label: string) => {
    const g = all.filter(([, p]) => (p.team ?? null) === t)
    return g.length > 0 && <div key={label} className="space-y-[1vw]"><T s={1.6} className={`font-serif inline-block rounded px-[1vw] ${t === 'red' ? 'bg-redbg text-redfg' : t ? 'bg-whitebg text-whitefg' : 'text-ink2'}`}>{label}</T>
      <div className="grid grid-cols-5" style={{ gap: vw(1) }}>{g.map(([pid, p]) => <div key={pid} className="flex flex-col items-center min-w-0" style={{ gap: vw(0.6) }}><Av p={p} s={5.5} dim={!p.deviceUid} /><T s={1.5} className={`font-serif truncate max-w-full ${p.deviceUid ? '' : 'text-ink3'}`}>{p.name}</T></div>)}</div></div>
  }
  return (
    <div className="h-full grid grid-cols-[2fr_3fr] items-center" style={{ gap: vw(5) }}>
      <div className="flex flex-col items-center text-center" style={{ gap: vw(1.6) }}><T s={3} className="en">Jingle Bid Night</T><Divider />
        {qr && <img src={qr} alt={`入場 QR：${url}`} className="rounded-card" style={{ width: vw(24) }} />}<T s={1.5} className="text-ink2 break-all">{url.replace(/^https?:\/\//, '')}</T><T s={1.7} className="font-serif">掃碼入場</T></div>
      <div className="flex flex-col" style={{ gap: vw(3) }}>{all.length ? [group('red', '紅隊'), group('white', '白隊'), group(null, '入場')] : <T s={2} className="text-ink2 text-center">(｡•́︿•̀｡) 等緊…</T>}</div>
    </div>
  )
}

function GameView() {
  const { root, state } = useStore()
  const info = phaseInfo(state.phase), g = state.gameId ? root.games?.[state.gameId] : undefined
  const list = gamesOf(root, g?.type ?? null)
  if (!g) return <Center><En>{info.en}</En><T s={8} className="font-serif">{info.name}</T><Divider /></Center>
  return (
    <Center k={state.gameId! + state.rulesOpen}>
      <En>{info.en}{state.phase !== 'bonus' && ` · ${roman(list.findIndex(([id]) => id === state.gameId) + 1)} / ${roman(list.length)}`}</En>
      <T s={6} className="font-serif font-semibold">{g.name}</T>
      {g.rounds > 1 && <T s={1.8} className="text-ink2">第 {state.roundNo} / {g.rounds} 回合</T>}<Divider />
      <T s={2.1} className="whitespace-pre-line !leading-loose text-left">{g.ruleText}</T>
      {state.rulesOpen && state.phase === 'individual' && <div className="flex flex-wrap justify-center" style={{ gap: vw(2) }}>{sortedPlayers(root).map(([pid, p]) => { const ok = root.ready?.[pid]; return <div key={pid} className="flex flex-col items-center" style={{ gap: vw(0.5) }}><Av p={p} s={4.5} dim={!ok} /><T s={1.2} className={ok ? 'text-goldhi' : 'text-ink3'}>{p.name}</T></div> })}</div>}
    </Center>
  )
}

export function Tally({ s = 3 }: { s?: number }) {
  const w = teamWins(useStore().root)
  return <div className="flex items-center" style={{ gap: vw(1.6) }}><T s={s} className="font-serif rounded-card px-[0.6em] bg-redbg text-redfg">紅 {w.red}</T><T s={s * 0.7} className="text-ink3">:</T><T s={s} className="font-serif rounded-card px-[0.6em] bg-whitebg text-whitefg">{w.white} 白</T></div>
}
function GameResultView({ id }: { id: string }) {
  const { root } = useStore()
  const g = root.games?.[id], x = root.results![id]
  const rows = Object.entries(x.win ?? {}).sort((a, b) => a[1] - b[1])
  return (
    <Center k={`${id}${x.ts}`}><En>Result</En><T s={3.4} className="font-serif">{g?.name}</T><Divider />
      {x.team ? <>{x.team === 'tie' ? <T s={8} className="a-pop font-serif">打和</T>
        : <div className={`a-pop rounded-card ${x.team === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`} style={{ padding: `${vw(2)} ${vw(6)}` }}><T s={8} className="font-serif font-semibold">{x.team === 'red' ? '紅' : '白'}隊贏</T><T s={2.4} className="font-serif">每人 +{prize(root, id, 1)}</T></div>}<Tally s={4} /></>
        : <div className="flex flex-wrap justify-center" style={{ gap: vw(3) }}>{rows.map(([pid, k]) => <div key={pid} className={`a-pop card flex flex-col items-center ${k === 1 ? 'btn-on' : ''}`} style={{ padding: `${vw(2)} ${vw(3)}`, gap: vw(1) }}><T s={3.4} className="font-serif text-goldhi">{roman(k)}</T><Av p={root.players?.[pid]} s={k === 1 ? 8 : 6} /><T s={2.4} className="font-serif">{root.players?.[pid]?.name}</T><T s={2.2} className="font-serif text-goldhi">+{paidOf(root, x.ids, pid) ?? prize(root, id, k) * (x.mult ?? 1)}</T></div>)}
          {!rows.length && <T s={2.4} className="text-ink2">睇手機</T>}</div>}
    </Center>
  )
}
function AwardView({ id, now }: { id: string; now: number }) {
  const { root } = useStore()
  const x = root.awards?.[id], open = !!x?.openAt && now >= x.openAt, hidden = DEFAULT_AWARDS.find((a) => a.id === id)?.hidden
  return (
    <Center k={id}><En>{hidden ? 'Hidden Bonus' : 'Award'}</En><T s={6.5} className="font-serif font-semibold">{x?.name}</T><Divider />
      {open ? <><div className="flex flex-wrap justify-center" style={{ gap: vw(3) }}>{Object.keys(x!.ids ?? {}).map((pid) => <div key={pid} className="a-pop flex flex-col items-center" style={{ gap: vw(1) }}><Av p={root.players?.[pid]} s={9} /><T s={4} className="font-serif">{root.players?.[pid]?.name}</T></div>)}</div><T s={3.4} className="font-serif text-goldhi">+30</T></>
        : <T s={6} className={x?.openAt ? 'a-shuffle text-goldhi' : 'text-ink3'}>(◎_◎;)</T>}
    </Center>
  )
}

/** 排名變動：先排返今局（或者今段）之前嘅次序，再滑去而家嘅位。只顯示名次。 */
function Ranking({ now }: { now: number }) {
  const { root, state } = useStore()
  const final = state.phase === 'card', since: Phase[] = final ? ['choice3', 'sealed', 'chaos_auction'] : ['team']
  const rows = ranking(root, now, final ? earned : undefined), sum = (t: Team) => rows.filter((r) => r.p.team === t).reduce((s, r) => s + shownBalance(root, r.pid, now), 0)
  const before = (r: Root, pid: string, t: number) => { let b = (final ? earned : shownBalance)(r, pid, t); for (const e of Object.values(r.ledger ?? {})) if (e.pid === pid && e.ts <= t && e.kind !== 'win' && (state.phase === 'results' || final ? since.includes(e.phase!) : e.gameId === state.gameId)) b -= e.amount; return b }
  const old = ranking(root, now, before), [go, setGo] = useState(false)
  useEffect(() => { const t = setTimeout(() => setGo(true), 1600); return () => clearTimeout(t) }, [])
  const half = Math.ceil(rows.length / 2), H = 6.4, list = go ? rows : old
  return (
    <div className="h-full flex flex-col justify-center" style={{ gap: vw(2) }}>
      {!final && rows.some((r) => r.p.team) && <div className="grid grid-cols-2" style={{ gap: vw(2) }}>{(['red', 'white'] as Team[]).map((t) => <div key={t} className={`rounded-card flex items-center justify-between ${t === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`} style={{ padding: `${vw(1.2)} ${vw(3)}` }}><T s={3} className="font-serif">{t === 'red' ? '紅隊' : '白隊'}</T><T s={6} className="font-serif tabular-nums">{sum(t)}</T></div>)}</div>}
      <En>{final ? 'Final Ranking' : 'Ranking'}</En>
      <div className="relative" style={{ height: vw(H * half) }}>
        {/* 次序固定，淨係郁位置，先會有滑動動畫 */}
        {[...rows].sort((a, b) => (a.pid < b.pid ? -1 : 1)).map(({ pid, p }) => { const at = list.findIndex((x) => x.pid === pid), rank = list[at].rank, d = old.find((x) => x.pid === pid)!.rank - rows.find((x) => x.pid === pid)!.rank
          return <div key={pid} className="absolute flex items-center border-b border-line" style={{ width: '47.5%', height: vw(H), gap: vw(1.5), left: at < half ? 0 : '52.5%', top: vw((at % half) * H), transition: 'top 1.2s cubic-bezier(.4,0,.2,1), left 1.2s cubic-bezier(.4,0,.2,1)' }}>
            <T s={2.4} className="font-serif text-goldhi w-[2.6em] text-center">{roman(rank)}</T><Av p={p} s={3.4} dim={rank > 3} /><T s={2.4} className="font-serif">{p.name}</T>{rank === 1 && <T s={1.6} className="text-goldhi">(ง •̀_•́)ง</T>}
            {go && d !== 0 && <T s={1.8} className={`a-pop ml-auto font-serif ${d > 0 ? 'text-goldhi' : 'text-ink3'}`}>{d > 0 ? '▲' : '▼'} {Math.abs(d)}</T>}</div> })}
      </div>
    </div>
  )
}

function Choice({ n, now }: { n: 1 | 2 | 3; now: number }) {
  const { root, config, state } = useStore()
  const c = root.choices?.[`c${n}`], s = choiceStatus(c, now), text = choiceText(n, config.choice2Threshold), all = sortedPlayers(root)
  if (s === 'revealed') {
    const r = c!.result!, flips = r.flips ?? {}, rows = all.filter(([pid]) => flips[pid]).sort((a, b) => flips[a[0]] - flips[b[0]]), done = rows.every(([pid]) => now >= flips[pid])
    return (
      <div className="h-full flex flex-col justify-center items-center" style={{ gap: vw(2.2) }}><En>Choice {roman(n)}</En><T s={3.6} className="font-serif" >{done ? r.outcome : text.title}</T>
        <div className="grid grid-cols-5 w-full" style={{ gap: vw(1.4) }}>{rows.map(([pid, p], i) => {
          const at = flips[pid], open = now >= at, prev = i ? flips[rows[i - 1][0]] : r.revealedAt, card = r.cards?.[pid], drawing = !open && card && now >= prev, o = r.options?.[pid], v = r.payouts?.[pid] ?? 0
          return <div key={pid} className={`card flex flex-col items-center justify-center ${drawing ? 'a-shuffle border-gold' : ''}`} style={{ gap: vw(0.7), height: vw(15) }}>
            <Av p={p} s={3.6} dim={!open} /><T s={1.5} className="font-serif">{p.name}</T>
            {open ? <div className="a-flip text-center"><T s={2}>{o ? text[o].title : '冇揀'}{card ? ` ${card}` : ''}</T><T s={2.4} className="font-serif text-goldhi">{v < 0 ? '−' : '+'}{Math.abs(v)}</T></div>
              : <T s={drawing ? 1.6 : 2.6} className="font-serif text-ink3">{drawing ? '抽卡中 ✦' : '?'}</T>}</div>
        })}</div></div>)
  }
  const picked = all.filter(([pid]) => c?.picks?.[pid]).length, disc = secsLeft(c?.discussUntil, now)
  const line = s === 'open' ? (c?.closesAt ? String(secsLeft(c.closesAt, now)) : '用手機揀') : s === 'closed' ? '(￣^￣)ゞ 鎖定！等揭曉' : state.phase === 'choice1_reveal' ? '(◎_◎;)' : disc ? `討論時間 ${disc}` : '(｡•́︿•̀｡) 等緊…'
  return (
    <Center><En>Choice {roman(n)}</En><T s={4.6} className="font-serif">{text.title}</T>
      <div className="grid grid-cols-2 w-full" style={{ gap: vw(3), maxWidth: vw(74) }}>{(['A', 'B'] as Opt[]).map((o) => <div key={o} className="card flex flex-col items-center" style={{ gap: vw(1.4), padding: vw(3) }}><T s={5} className="font-serif font-semibold">{text[o].title}</T><T s={1.7} className="text-ink2">{text[o].cond}</T><T s={1.9} className="text-goldhi">{text[o].reward}</T></div>)}</div>
      <T s={3.4} className="font-serif text-goldhi tabular-nums">{line}</T>{(s === 'open' || s === 'closed') && <T s={2} className="text-ink2">{picked} / {all.length} 已揀</T>}</Center>
  )
}

function OpenAuction({ now }: { now: number }) {
  const { root, state } = useStore()
  const info = phaseInfo(state.phase), a = state.auction, p = a?.pid ? root.players?.[a.pid] : undefined
  if (!a) return <Center><En>{info.en}</En><T s={8} className="font-serif">{info.name}</T><Divider /><T s={2} className="whitespace-pre-line !leading-loose text-ink2">{info.rules}</T>{state.phase === 'swap' && <Top3 now={now} />}</Center>
  return (
    <Center k={a.name + (a.soldAt ?? '')}><En>{info.en}</En><T s={6} className="font-serif">{a.name}</T><Divider />
      {a.soldAt ? <T s={4} className="a-pop text-goldhi">ヽ(°〇°)ﾉ <span className="en">SOLD</span></T> : <T s={1.8} className="text-ink2">目前最高價</T>}
      <T s={9} className="font-serif text-goldhi tabular-nums"><span key={a.price} className="a-pop inline-block">◈ {a.price}</span></T>
      {p && <div className="flex items-center" style={{ gap: vw(1.5) }}><Av p={p} s={5} /><T s={3.4} className="font-serif">{p.name}</T></div>}</Center>
  )
}

function Catalog({ now }: { now: number }) {
  const { root } = useStore()
  const g = Object.entries(root.gifts ?? {}).map(([k, x]) => [giftNoOf(k), x] as const).sort((a, b) => a[0] - b[0])
  return (
    <div className="h-full flex flex-col justify-center items-center" style={{ gap: vw(2.4) }}><En>Dear Santa · Final Bid</En><T s={3.6} className="font-serif">拍賣目錄</T>
      <div className="grid grid-cols-5 w-full" style={{ gap: vw(1.4) }}>{g.map(([no, x]) => { const sold = x.status === 'sold' && now >= (x.soldAt ?? 0), w = root.players?.[x.winnerPid ?? '']; return <div key={no} className={`card flex flex-col items-center justify-center ${sold ? 'opacity-60' : ''}`} style={{ height: vw(14), gap: vw(0.8) }}><T s={3.4} className="font-serif text-goldhi">#{no}</T><T s={2} className="font-serif">{x.adjectives[x.catalogIdx]}</T>{sold && <div className="flex items-center" style={{ gap: vw(0.6) }}><Av p={w} s={2.2} /><T s={1.4}>{w?.name}</T></div>}</div> })}</div></div>
  )
}

function SealedRound({ now }: { now: number }) {
  const { root, state } = useStore()
  const rd = root.sealed?.[state.sealedRound!], g = rd && root.gifts?.[`g${rd.giftNo}`]
  if (!rd || !g) return null
  const left = secsLeft(rd.deadline, now), frac = Math.min(1, Math.max(0, ((rd.deadline ?? 0) - now) / 20000)), res = rd.result
  const shown = (res?.ordered ?? []).filter((_, i) => now >= res!.revealAt + i * BID_STEP), sold = rd.status === 'sold' && now >= (res?.soldAt ?? 0), allShown = shown.length === (res?.ordered?.length ?? 0) && now >= (res?.revealAt ?? 0) + (res?.ordered?.length ?? 0) * BID_STEP
  const nb = Object.values(rd.bids ?? {}).filter((b) => b.amount > 0).length, nm = (p?: string) => root.players?.[p ?? '']
  const giftHead = <><T s={rd.status === 'shown' ? 12 : 6} className="font-serif text-goldhi">#{rd.giftNo}</T><T s={rd.status === 'shown' ? 5 : 3.2} className="font-serif">{g.adjectives.join(' · ')}</T></>
  return (
    <div className="h-full flex flex-col items-center justify-center text-center" style={{ gap: vw(1.6) }}>{giftHead}<Divider />
      {rd.status === 'bidding' && <><div className="relative" style={{ width: vw(17), height: vw(17) }}><svg viewBox="0 0 100 100" className="w-full h-full -rotate-90"><circle cx="50" cy="50" r="46" fill="none" stroke="var(--line)" strokeWidth="2" /><circle cx="50" cy="50" r="46" fill="none" stroke="var(--gold-hi)" strokeWidth="3" pathLength={1} strokeDasharray={`${frac} 1`} /></svg><div className="absolute inset-0 flex items-center justify-center"><T s={7} className="font-serif tabular-nums">{left}</T></div></div><T s={2.2} className="text-ink2">{left ? '已出價 ? 人' : `(￣^￣)ゞ 鎖定！${nb} 人出價`}</T></>}
      {shown.length > 0 && <div className="flex flex-wrap justify-center" style={{ gap: vw(1.2) }}>{shown.map((b, i) => { const hi = allShown && b.amount === res!.price; return <div key={b.pid} className={`a-pop card flex flex-col items-center ${hi ? 'btn-on' : ''}`} style={{ padding: `${vw(1.2)} ${vw(1.8)}`, gap: vw(0.5) }}><Av p={nm(b.pid)} s={i === shown.length - 1 ? 5 : 4} /><T s={1.4}>{nm(b.pid)?.name}</T><T s={2.4} className="font-serif text-goldhi">◈ {b.amount}</T></div> })}</div>}
      {rd.status === 'tie' && allShown && <T s={3.4} className="a-pop font-serif">平手！{res!.tie!.map((p) => nm(p)?.name).join(' vs ')} 包剪揼</T>}
      {res?.priority && allShown && <T s={3} className="a-pop font-serif text-goldhi">平手！{nm(res.priority)?.name} 有優先特權</T>}
      {rd.status === 'unsold' && <T s={4} className="a-pop">(・_・;) 流拍…</T>}
      {sold && <div className="a-pop flex flex-col items-center" style={{ gap: vw(1) }}><T s={4} className="text-goldhi">ヽ(°〇°)ﾉ <span className="en">SOLD</span></T>
        <T s={3.4} className="font-serif">{res!.swap ? `對調：${nm(res!.swap.pid)?.name} 攞 #${res!.swap.giftNo}，${nm(res!.winnerPid)?.name} 攞 #${rd.giftNo}` : `${nm(res!.winnerPid)?.name}  ◈ ${res!.price}`}</T></div>}
    </div>
  )
}

function Unwrap() {
  const { root, state } = useStore()
  const u = state.unwrap, g = u && root.gifts?.[`g${u.giftNo}`]
  if (!g) return <Center><En>Unwrap</En><T s={8} className="font-serif">拆禮物</T><Divider /><T s={2.4} className="text-ink2">邊個送嘅呢？(◎_◎;)</T></Center>
  const by = root.players?.[g.ownerPid], to = root.players?.[g.winnerPid ?? '']
  return (
    <Center k={String(u.giftNo)}><T s={9} className="font-serif text-goldhi">#{u.giftNo}</T><T s={4} className="font-serif">{g.adjectives.join(' · ')}</T><Divider />
      <div className={`card flex items-center justify-center ${u.openedAt ? 'a-flip border-gold' : ''}`} key={u.openedAt ? 'o' : 'c'} style={{ width: vw(56), height: vw(16), gap: vw(4) }}>
        {u.openedAt ? <><Av p={by} s={7} /><div className="text-left"><T s={4} className="font-serif">由 {by?.name ?? '?'} 送</T><T s={2.2} className="text-ink2">俾 {to?.name ?? '?'}</T></div></> : <T s={5} className="font-serif text-ink3">由 ? 送</T>}</div></Center>
  )
}
