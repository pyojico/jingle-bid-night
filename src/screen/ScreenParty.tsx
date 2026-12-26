import type { ReactNode } from 'react'
import { TEAM_INFO } from '../lib/defaults'
import { gamesOf, photoBoard, photoPhase, roman, sortedPlayers, spyBoard, spyPhase, spyTally, spyVoters, teamOf } from '../lib/logic'
import { useStore } from '../lib/store'
import type { Draw, Player, Team } from '../lib/types'
import { Divider, secsLeft } from '../lib/ui'
import { ruleRows } from '../player/Party'
import { Top3 } from './ScreenCards'
import { Av, En, T, Tally, vw } from './Screen'

const Wrap = ({ children }: { children: ReactNode }) => <div className="h-full flex flex-col items-center justify-center text-center" style={{ gap: vw(2.2) }}>{children}</div>
const Big = ({ n }: { n: number }) => <T s={11} className={`font-serif tabular-nums ${n <= 5 ? 'text-redfg' : 'text-goldhi'}`}>{n}</T>
const Row = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap justify-center" style={{ gap: vw(2.4) }}>{children}</div>
const Face = ({ p, s = 7, dim, sub, hot }: { p?: Player; s?: number; dim?: boolean; sub?: string; hot?: boolean }) => <div className={`flex flex-col items-center ${hot ? 'a-pop' : ''}`} style={{ gap: vw(0.6) }}><Av p={p} s={s} dim={dim} /><T s={s * 0.27} className={`font-serif ${hot ? 'text-goldhi' : dim ? 'text-ink3' : ''}`}>{p?.name}</T>{sub && <T s={1.6} className="text-ink2">{sub}</T>}</div>
const Scores = ({ rows }: { rows: { pid: string; p: Player; score: number; rank: number }[] }) => <div className="grid grid-cols-5 w-full" style={{ gap: vw(1) }}>{rows.slice(0, 10).map((b) => <div key={b.pid} className={`card flex items-center ${b.rank <= 3 && b.score ? 'btn-on' : ''}`} style={{ padding: vw(0.8), gap: vw(0.8) }}><Av p={b.p} s={2.6} /><T s={1.5} className="font-serif truncate flex-1 text-left">{b.p.name}</T><T s={1.8} className="font-serif text-goldhi">{b.score}</T></div>)}</div>

export function SpyScreen({ now }: { now: number }) {
  const { root } = useStore()
  const s = root.spy!, ph = spyPhase(root, now), rd = s.rounds[s.key], ds = sortedPlayers(root).filter(([p]) => rd.dancers?.[p]), votes = s.votes?.[s.key] ?? {}
  const head = <En>誰是臥底 · {roman(s.round)} / {roman(Object.keys(s.rounds).length)}</En>
  if (ph === 'lobby') return <Wrap>{head}<T s={5.4} className="font-serif font-semibold">今輪跳舞</T><Row>{ds.map(([p, x]) => <Face key={p} p={x} dim={!s.sound?.[p]} />)}</Row><Divider /><T s={2.2} className="text-ink2">戴耳機，喺手機撳「測試聲音」</T></Wrap>
  if (ph === 'ready') return <Wrap>{head}<T s={4.4} className="font-serif">{rd.topic}</T><T s={16} className="font-serif text-goldhi"><span key={secsLeft(s.startAt, now)} className="a-pop inline-block">{secsLeft(s.startAt, now)}</span></T></Wrap>
  if (ph === 'dance') return <Wrap>{head}<T s={4.4} className="font-serif">邊個聽緊另一首歌？</T><Big n={secsLeft(s.endsAt, now)} /><Row>{ds.map(([p, x]) => <Face key={p} p={x} />)}</Row></Wrap>
  if (ph === 'vote') { const v = spyVoters(root, s.key); return <Wrap>{head}<T s={5.4} className="font-serif font-semibold">用手機投票</T><Big n={secsLeft(s.voteEndsAt, now)} /><T s={2.4} className="text-ink2">已投 {v.filter((p) => votes[p]).length} / {v.length}</T></Wrap> }
  const t = spyTally(root, s.key)
  return <Wrap>{head}<T s={5} className="a-pop font-serif">臥底係 <span className="text-goldhi">{root.players?.[t.spy ?? '']?.name}</span>，{t.caught ? '捉到！' : '走甩咗！'}</T>
    <Row>{ds.map(([p, x]) => <Face key={p} p={x} s={6} dim={p !== t.spy} hot={p === t.spy} sub={`${t.count[p] ?? 0} 票`} />)}</Row>
    <div className="flex justify-center" style={{ gap: vw(5) }}>{([['大隊', rd.a], ['臥底', rd.b]] as const).map(([l, x]) => <div key={l} className="flex items-center text-left" style={{ gap: vw(1.4) }}>{x?.art && <img src={x.art} alt="" className="rounded-card" style={{ width: vw(6), height: vw(6) }} />}<div><T s={1.4} className="text-gold">{l}</T><T s={2.2} className="font-serif">{x?.title}</T><T s={1.5} className="text-ink2">{x?.artist}</T></div></div>)}</div>
    <Scores rows={spyBoard(root, now)} /></Wrap>
}

export function PhotoScreen({ now }: { now: number }) {
  const { root } = useStore()
  const x = root.photo!, ph = photoPhase(root, now), w = x.wins?.[x.key] ?? {}, head = <En>影相任務 · {roman(x.idx)} / {roman(x.total)}</En>
  if (ph === 'lobby') return <Wrap><En>Photo Mission</En><T s={6} className="font-serif font-semibold">開定相機同 WhatsApp</T><Divider /><T s={2.4} className="text-ink2">影完即刻 send 去派對 group，最快頭 3 個有分</T></Wrap>
  if (ph === 'ready') return <Wrap>{head}<T s={4.4} className="font-serif">準備…</T><T s={16} className="font-serif text-goldhi"><span key={secsLeft(x.startAt, now)} className="a-pop inline-block">{secsLeft(x.startAt, now)}</span></T></Wrap>
  return <Wrap>{head}<T s={6.4} className="a-pop font-serif font-semibold">{x.prompts[x.key]}</T>{ph === 'open' ? <Big n={secsLeft(x.endsAt, now)} /> : <T s={3} className="text-ink2">時間到</T>}
    <Row>{Object.keys(w).sort((a, b) => w[a] - w[b]).map((p) => <Face key={p} p={root.players?.[p]} s={5.4} hot sub={`第 ${roman(w[p])} 名 +${4 - w[p]}`} />)}</Row>{ph === 'over' && <Scores rows={photoBoard(root)} />}</Wrap>
}

/** 每隊一格：未揭就快速轉人，揭咗就定格。下面細頭像 = 全隊，抽過嘅變暗。 */
function DrawBoard({ d, all, now }: { d: Draw; all: Record<string, Draw>; now: number }) {
  const { root } = useStore()
  const open = now >= d.at
  const side = (t: Team) => {
    const l = teamOf(root, t), pid = open ? d[t] : l[Math.floor(now / 150) % l.length], used = (p: string) => Object.values(all).some((x) => x[t] === p && now >= x.at)
    return (
      <div key={t} className="flex flex-col items-center" style={{ gap: vw(1.4), width: vw(32) }}>
        <div className={`rounded-card w-full flex flex-col items-center justify-center ${t === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`} style={{ height: vw(19), gap: vw(0.8) }}>
          <T s={1.8} className="font-serif">{t === 'red' ? '紅隊' : '白隊'}</T><div key={open ? 'o' : 's'} className={open ? 'a-pop' : 'opacity-70'}><T s={7} className="leading-none">{root.players?.[pid ?? '']?.avatar ?? '?'}</T><T s={4.4} className="font-serif font-semibold">{root.players?.[pid ?? '']?.name ?? '?'}</T></div></div>
        <div className="flex" style={{ gap: vw(1) }}>{l.map((p) => <Av key={p} p={root.players?.[p]} s={3} dim={used(p)} />)}</div></div>)
  }
  return <div className="flex items-center" style={{ gap: vw(3) }}>{side('red')}<T s={4} className="font-serif text-goldhi">VS</T>{side('white')}</div>
}
const clock = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
export function TeamScreen({ now }: { now: number }) {
  const { root, state } = useStore()
  const id = state.gameId!, g = root.games![id], list = gamesOf(root, 'team'), info = TEAM_INFO[id], all = root.draws?.[id], d = all?.[`r${state.roundNo}`]
  const head = <En>Team Battle · {roman(list.findIndex(([x]) => x === id) + 1)} / {roman(list.length)}</En>
  if (state.playing && d) return <Wrap key={`${id}${state.roundNo}`}>{head}<T s={3.4} className="font-serif">{g.name} · 第 {state.roundNo} / {g.rounds} 回合</T><DrawBoard d={d} all={all!} now={now} /></Wrap>
  if (state.playing) return <Wrap key={`${id}p`}>{head}<T s={9} className="a-pop font-serif font-semibold">{g.name}</T>{g.rounds > 1 && <T s={3.4} className="font-serif text-goldhi">第 {state.roundNo} / {g.rounds} 回合</T>}{state.playingAt && <T s={5} className="font-serif text-goldhi tabular-nums">{clock(now - state.playingAt)}</T>}<Divider /><Tally s={5} /><Top3 now={now} /></Wrap>
  return <Wrap key={id}>{head}<T s={6} className="font-serif font-semibold">{g.name}</T><Tally />
    <div className="text-left" style={{ maxWidth: vw(78) }}>{[...ruleRows(g.ruleText), ...(info ? [['出場', info.who]] : [])].map(([k, v], i) => <div key={i} className="flex border-b border-line" style={{ gap: vw(2), padding: `${vw(1)} 0` }}><T s={2.2} className="font-serif text-goldhi shrink-0 w-[3em]">{k}</T><T s={2.2}>{v}</T></div>)}</div></Wrap>
}
