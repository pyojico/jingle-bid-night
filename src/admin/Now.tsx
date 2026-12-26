/** 「而家」：跟住環節自動轉內容，當晚基本上只需要睇呢頁。 */
import { useState } from 'react'
import { DEFAULT_AWARDS } from '../lib/defaults'
import { paidOf, prize, weightsOf } from '../lib/cards'
import { awardHint, gameDone, gameKind, gamesOf, giftOf, isGolden, photoBoard, photoPhase, podium, roman, sortedPlayers, teamOf, usesDraw, spyBoard, spyPhase, teamWins } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import type { Team } from '../lib/types'
import { secsLeft } from '../lib/ui'
import { Card, useAdmin } from './Admin'
import { ItemDropPanel } from './AdminCards'
import { Auction, Choices, Sealed, Unwrap } from './AdminBids'
import { PlayerGrid } from './AdminCore'
import { HuntPanel, ReactionPanel } from './AdminGames'
import { PhotoPanel, SpyPanel } from './AdminParty'
import { QuizPanel } from './AdminQuiz'

export function Now({ toPlayers }: { toPlayers: () => void }) {
  const p = useStore().state.phase
  if (p === 'lobby') return <Lobby toPlayers={toPlayers} />
  if (p === 'choice1' || p === 'choice1_reveal') return <Choices key="1" fixed={1} />
  if (p === 'choice2') return <Choices key="2" fixed={2} />
  if (p === 'choice3') return <Choices key="3" fixed={3} />
  if (p === 'individual' || p === 'team') return <GameNight />
  if (p === 'swap' || p === 'chaos_auction') return <Auction key={p} />
  if (p === 'results') return <Awards />
  if (p === 'sealed') return <Sealed />
  if (p === 'bonus') return <HuntPanel on part="play" />
  if (p === 'item_drop') return <ItemDropPanel />
  if (p === 'card') return <Card title="個人卡片"><p>每人手機見到自己張卡，大螢幕係全場排名。叫大家 cap 圖留念 ✦</p></Card>
  return <Unwrap />
}

function Lobby({ toPlayers }: { toPlayers: () => void }) {
  const { root, config } = useStore()
  const all = sortedPlayers(root), nm = (l: typeof all) => l.map(([, p]) => p.name).join('、')
  const out = all.filter(([, p]) => !p.deviceUid), noGift = all.filter(([pid]) => !giftOf(root, pid)), noTeam = all.filter(([, p]) => !p.team)
  const row = (label: string, miss: typeof all) => <li className="flex justify-between gap-3 py-2"><span className="shrink-0">{label}</span><span className={`text-right ${miss.length ? 'text-ink2' : 'text-goldhi'}`}>{miss.length ? `等緊：${nm(miss)}` : '齊 ✦'}</span></li>
  return (
    <Card title={`入場 ${all.length} / ${config.playerCount}`}>
      {all.length ? <ul className="divide-y divide-line text-sm">{row('登入', out)}{row('登記禮物', noGift)}{row('分隊', noTeam)}</ul> : <p className="text-ink2">等人掃大螢幕個 QR 入場。</p>}
      <button className="btn w-full" onClick={toPlayers}>玩家名單同分隊</button>
      <p className="text-xs text-ink3">齊人就撳右上「下環節」。</p>
    </Card>
  )
}

function GameNight() {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow(500)
  const solo = state.phase === 'individual', list = gamesOf(root, state.phase as 'individual' | 'team'), id = state.gameId ?? '', g = root.games?.[id]
  const i = list.findIndex(([x]) => x === id), kind = solo && g ? gameKind(id, g) : 'none', done = gameDone(root, id, now)
  const pids = Object.keys(root.players ?? {}), wait = pids.filter((p) => !root.ready?.[p]), w = teamWins(root)
  // 網站計到分嘅 game：玩完先出派幣畫面，預先填好頭 3 名，MC 可以改
  const spyOn = root.spy?.gameId === id, photoOn = root.photo?.gameId === id
  const over = kind === 'spy' ? () => spyOn && root.spy!.round >= Object.keys(root.spy!.rounds).length && spyPhase(root, now) === 'reveal'
    : kind === 'photo' ? () => photoOn && root.photo!.idx >= root.photo!.total && photoPhase(root, now) === 'over' : null
  const init = kind === 'spy' ? () => podium(spyBoard(root, now)) : kind === 'photo' ? () => podium(photoBoard(root)) : null
  if (!g) return <Card title="未有 game"><p className="text-ink2">去「更多 → 環節同 game」加返。</p></Card>
  return (
    <>
      <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Game">{list.map(([x, y], k) => (
        <button key={x} disabled={busy} aria-pressed={x === id} title={y.name} onClick={() => x !== id && ask(`轉去「${y.name}」？`, () => api.setGame(x))} className={`btn px-3 shrink-0 ${x === id ? 'btn-on' : 'text-ink2'}`}>{k + 1}{gameDone(root, x, now) ? ' ✦' : ''}</button>))}</div>
      <Card title={`${i + 1}. ${g.name}`} right={!solo ? <span className="text-sm shrink-0">紅 {w.red} : {w.white} 白</span> : undefined}>
        <p className="text-sm text-ink2 whitespace-pre-line">{g.ruleText}</p>
        {!solo && !done && <button className={state.playing ? 'btn w-full' : 'btn-gold w-full'} disabled={busy} onClick={() => run(() => api.setPlaying(!state.playing))}>{state.playing ? '返去規則頁' : '開始（手機轉做進行中）'}</button>}
        {solo && !done && <button className={`btn w-full ${state.rulesOpen ? 'btn-on' : ''}`} disabled={busy} onClick={() => run(() => api.setRules(!state.rulesOpen))}>{state.rulesOpen ? '收起規則，開始' : '推規則上手機 + READY'}</button>}
        {!solo && !state.playing && !done && <button className="btn w-full text-sm" disabled={busy} onClick={() => run(() => api.replaySplit())}>大螢幕播分隊動畫</button>}
        {state.rulesOpen && <p className="text-sm">READY {pids.length - wait.length} / {pids.length}{wait.length ? `，等緊：${wait.map((p) => root.players![p].name).join('、')}` : '，齊人！'}</p>}
        {kind === 'none' && g.rounds > 1 && !done && <div className="flex items-center justify-between gap-2"><button className="btn" aria-label="上一回合" disabled={busy || state.roundNo <= 1} onClick={() => run(() => api.setRoundNo(state.roundNo - 1))}>−</button>
          <span>第 {state.roundNo} / {g.rounds} 回合</span><button className="btn" aria-label="下一回合" disabled={busy || state.roundNo >= g.rounds} onClick={() => run(() => api.setRoundNo(state.roundNo + 1))}>+</button></div>}
      </Card>
      {kind === 'reaction' ? <ReactionPanel on /> : kind === 'quiz' ? <QuizPanel on /> : kind === 'hunt' ? <HuntPanel on part="play" /> : <>
        {kind === 'spy' && !done && <SpyPanel key={root.spy?.run} />}{kind === 'photo' && !done && <PhotoPanel key={root.photo?.run} />}
        {!solo && !done && usesDraw(id, g) && <DrawPanel id={id} />}
        {!done && weightsOf(root, id).dropEnabled && <Airdrop />}
        {!solo && !!root.wordBanks?.[id] && <WordCard key={id} text={root.wordBanks[id]} />}
        {(done || !over || over()) && <Result key={`${id}${root.results?.[id]?.attempt ?? 0}`} id={id} solo={solo} init={init?.()} />}</>}
      <div className="grid grid-cols-2 gap-2">
        <button className={`btn ${state.view === 'rank' ? 'btn-on' : ''}`} disabled={busy} onClick={() => run(() => api.setView(state.view === 'rank' ? 'game' : 'rank'))}>大螢幕：{state.view === 'rank' ? '排名' : '遊戲'}</button>
        {i < list.length - 1 ? <button className={done ? 'btn-gold' : 'btn'} disabled={busy} onClick={() => (done ? run(() => api.stepGame(1)) : ask(`「${g.name}」未有結果，照去下一個？`, () => api.stepGame(1)))}>下一個 game</button>
          : <p className="text-sm text-ink2 self-center text-center">最後一個 game，完咗撳右上「下環節」</p>}
      </div>
    </>
  )
}

function Airdrop() {
  const { run, busy, say } = useAdmin()
  const [pick, setPick] = useState(false), go = (p: string | null) => run(async () => { say(await api.airdrop(p)); setPick(false) })
  return <Card title="空投特權卡"><div className="grid grid-cols-2 gap-2"><button className="btn" disabled={busy} onClick={() => go(null)}>隨機一個人</button><button className="btn" aria-expanded={pick} onClick={() => setPick(!pick)}>{pick ? '收埋' : '揀人'}</button></div>{pick && <PlayerGrid sel={[]} onTap={(p) => go(p)} />}</Card>
}
/** 得 MC 見到嘅詞語；隨機次序，每次開 game 唔同。 */
function WordCard({ text }: { text: string }) {
  const [open, setOpen] = useState(false), [l, setL] = useState(() => text.split('\n').filter((x) => x.trim()))
  return <Card title={`詞語 ${l.length} 個`} right={<button className="btn text-sm" onClick={() => setOpen(!open)}>{open ? '收埋' : '睇（得你見到）'}</button>}>{open && <><ol className="grid grid-cols-2 gap-x-4 gap-y-2 font-serif text-lg">{l.map((w, i) => <li key={w + i}><span className="text-ink3 text-sm mr-2">{i + 1}</span>{w}</li>)}</ol><button className="btn w-full text-sm" onClick={() => setL([...l].map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x))}>洗亂次序</button></>}</Card>
}
function DrawPanel({ id }: { id: string }) {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow(200)
  const g = root.games![id], n = state.roundNo, all = root.draws?.[id], d = all?.[`r${n}`], wait = secsLeft(d?.at, now), nm = (p?: string) => root.players?.[p ?? '']?.name ?? '?'
  const drawn = (t: Team, p: string) => Object.values(all ?? {}).some((x) => x[t] === p && now >= x.at)
  const short = (['red', 'white'] as Team[]).filter((t) => teamOf(root, t).length < g.rounds), next = d ? n + 1 : n
  return (
    <Card title={`第 ${n} 回合抽人`}>
      {d && <div className="grid grid-cols-2 gap-2">{(['red', 'white'] as Team[]).map((t) => <div key={t} className={`rounded-card p-3 text-center ${t === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`}><p className="text-sm">{t === 'red' ? '紅隊' : '白隊'}</p><p className="font-serif text-2xl truncate">{wait ? '抽緊…' : nm(d[t])}</p></div>)}</div>}
      {next <= g.rounds ? <button className="btn-gold w-full" disabled={busy || wait > 0} onClick={() => run(() => api.drawRound(next))}>{d ? `第 ${next} 回合，抽人` : `抽第 ${n} 回合`}</button> : !wait && <p className="text-sm text-ink2">回合抽晒，撳下面贏家。</p>}
      {d && !wait && <div className="grid grid-cols-2 gap-2">{(['red', 'white'] as Team[]).map((t) => <button key={t} className="btn text-sm" disabled={busy || teamOf(root, t).length < 2} onClick={() => ask(`重抽${t === 'red' ? '紅' : '白'}隊？${nm(d[t])} 會放返入未抽名單。`, () => api.drawRound(n, t))}>重抽{t === 'red' ? '紅' : '白'}隊</button>)}</div>}
      <p className="text-sm text-ink2">未抽：{(['red', 'white'] as Team[]).map((t) => `${t === 'red' ? '紅' : '白'} ${teamOf(root, t).filter((p) => !drawn(t, p)).map(nm).join('、') || '冇'}`).join('；')}</p>
      {short.length > 0 && <p className="text-xs text-ink3">{short.map((t) => (t === 'red' ? '紅隊' : '白隊')).join('、')}唔夠 {g.rounds} 人，全部抽過之後會再抽多次。</p>}
      {all && <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('清走所有抽籤，由第 1 回合抽過？', () => api.clearDraws(id))}>由頭抽過</button>}
    </Card>
  )
}

/** 現場玩嘅 game：撳得主 → 一次過派幣。 */
function Result({ id, solo, init }: { id: string; solo: boolean; init?: Record<string, number> }) {
  const { root } = useStore()
  const { run, busy, ask } = useAdmin()
  const g = root.games![id], x = root.results?.[id], nm = (p: string) => root.players?.[p]?.name ?? '?'
  const [edit, setWin] = useState<Record<string, number> | null>(null), win = edit ?? init ?? {}, [dbl, setDbl] = useState(isGolden(id, g))
  if (x?.ts) return (
    <Card title="結果 ✦">
      {x.team ? <p className="font-serif text-xl">{x.team === 'tie' ? '打和，冇派幣' : `${x.team === 'red' ? '紅' : '白'}隊贏，每人 +${prize(root, id, 1)}`}</p>
        : <ul className="divide-y divide-line">{Object.entries(x.win ?? {}).sort((a, b) => a[1] - b[1]).map(([p, k]) => <li key={p} className="flex justify-between py-2"><span><span className="font-serif text-goldhi mr-3">{roman(k)}</span>{nm(p)}</span><span className="text-goldhi font-serif">+{paidOf(root, x.ids, p) ?? prize(root, id, k) * (x.mult ?? 1)}</span></li>)}</ul>}
      <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('撤回今局結果？派咗嘅幣會退返。', () => api.undoGame(id), '已撤回')}>撤回，重新揀</button>
    </Card>)
  if (!solo) {
    const go = (t: Team | 'tie', label: string) => ask(`${label}？`, () => api.settleGame(t), '搞掂')
    return <Card title="邊隊贏？"><div className="grid grid-cols-2 gap-2">
      <button className="btn !min-h-[72px] text-xl !bg-redbg !text-redfg" disabled={busy} onClick={() => go('red', `紅隊贏，每人 +${prize(root, id, 1)}`)}>紅隊贏</button>
      <button className="btn !min-h-[72px] text-xl !bg-whitebg !text-whitefg" disabled={busy} onClick={() => go('white', `白隊贏，每人 +${prize(root, id, 1)}`)}>白隊贏</button></div>
      <button className="btn w-full text-sm" disabled={busy} onClick={() => go('tie', '打和，唔派幣')}>打和，唔派幣</button></Card>
  }
  const next = [1, 2, 3].find((k) => !Object.values(win).includes(k)) ?? 3, mult = dbl ? 2 : 1
  // 第一下順住派名次；再撳就轉名次，方便處理同分
  const tap = (p: string) => setWin((e) => { const m = e ?? init ?? {}, o = { ...m }; if (!m[p]) o[p] = next; else if (m[p] < 3) o[p] = m[p] + 1; else delete o[p]; return o })
  const rows = Object.entries(win).sort((a, b) => a[1] - b[1])
  return (
    <Card title="邊個贏？" right={<button className={`btn text-sm ${dbl ? 'btn-on' : ''}`} aria-pressed={dbl} onClick={() => setDbl(!dbl)}>金色 ×2</button>}>
      {init && <p className="text-sm text-goldhi">已經按分數填好，可以改。</p>}
      <p className="text-sm text-ink2">順住撳第 I、II、III 名；再撳就轉名次，同分可以同名次。</p>
      <PlayerGrid sel={Object.keys(win)} onTap={tap} mark={(p) => (win[p] ? roman(win[p]) : undefined)} />
      <button className="btn-gold w-full" disabled={busy || !rows.length} onClick={() => ask(`派幣？\n${rows.map(([p, k]) => `${roman(k)} ${nm(p)} +${prize(root, id, k) * mult}${root.players?.[p]?.activeMultiplier ? `（倍數卡 ×${root.players[p].activeMultiplier!.value}）` : ''}`).join('\n')}`, () => api.settleGame(win, mult), '派咗')}>派幣{rows.length ? `（${rows.length} 人）` : ''}</button>
    </Card>
  )
}

function Awards() {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow(500)
  const [open, setOpen] = useState<string | null>(null), [sel, setSel] = useState<string[]>([]), [name, setName] = useState('')
  const nm = (p: string) => root.players?.[p]?.name ?? '?'
  const row = (a: (typeof DEFAULT_AWARDS)[number]) => {
    const x = root.awards?.[a.id], title = x?.name || a.name, on = open === a.id, hint = awardHint(root, a.id, now)
    const start = () => { if (on) return setOpen(null); setOpen(a.id); setSel(hint); setName(title) }
    return (
      <li key={a.id} className="py-2 space-y-3">
        <button className="w-full flex items-center justify-between gap-3 min-h-[44px] text-left" aria-expanded={on} onClick={start}>
          <span className="font-serif text-lg">{title}{state.award === a.id && <span className="text-xs text-goldhi ml-2">大螢幕</span>}</span>
          <span className={`text-sm text-right ${x?.openAt ? 'text-goldhi' : 'text-ink3'}`}>{x?.openAt ? `${Object.keys(x.ids ?? {}).map(nm).join('、')} +30` : on ? '收埋' : '未派'}</span></button>
        {on && (x?.openAt ? <button className="btn w-full text-sm" disabled={busy} onClick={() => ask(`撤回「${title}」？幣會退返。`, () => api.undoAward(a.id), '已撤回')}>撤回</button> : <>
          {a.hidden && <div className="flex gap-2"><input className="field" aria-label="獎名" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn shrink-0" disabled={busy || !name.trim()} onClick={() => run(() => api.nameAward(a.id, name), '改咗')}>改名</button></div>}
          {hint.length > 0 && <p className="text-sm text-ink2">系統計到：{hint.map(nm).join('、')}（已預先揀咗，可以改）</p>}
          <button className="btn w-full" disabled={busy} onClick={() => run(() => api.showAward(a.id, name.trim() || title))}>① 推獎名上大螢幕</button>
          <PlayerGrid sel={sel} onTap={(p) => setSel(sel.includes(p) ? sel.filter((y) => y !== p) : [...sel, p])} />
          <button className="btn-gold w-full" disabled={busy || !sel.length} onClick={() => run(() => api.giveAward(a.id, name.trim() || title, sel), '揭曉緊')}>② 揭曉得主，{sel.length > 1 ? `${sel.length} 人各 ` : ''}+30</button></>)}
      </li>)
  }
  return (
    <>
      <Card title="獎項" right={state.award ? <button className="btn text-sm" disabled={busy} onClick={() => run(() => api.showAward(null))}>大螢幕返排名</button> : undefined}><ul className="divide-y divide-line">{DEFAULT_AWARDS.filter((a) => !a.hidden).map(row)}</ul></Card>
      <Card title="隱藏獎金"><ul className="divide-y divide-line">{DEFAULT_AWARDS.filter((a) => a.hidden).map(row)}</ul></Card>
    </>
  )
}
