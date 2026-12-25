/** 「而家」：跟住環節自動轉內容，當晚基本上只需要睇呢頁。 */
import { useState } from 'react'
import { DEFAULT_AWARDS } from '../lib/defaults'
import { awardHint, gameDone, gameKind, gamesOf, giftOf, isGolden, photoBoard, photoPhase, podium, roman, sortedPlayers, spyBoard, spyPhase, teamWins } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import type { Team } from '../lib/types'
import { Card, useAdmin } from './Admin'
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
        {state.rulesOpen && <p className="text-sm">READY {pids.length - wait.length} / {pids.length}{wait.length ? `，等緊：${wait.map((p) => root.players![p].name).join('、')}` : '，齊人！'}</p>}
        {kind === 'none' && g.rounds > 1 && !done && <div className="flex items-center justify-between gap-2"><button className="btn" aria-label="上一回合" disabled={busy || state.roundNo <= 1} onClick={() => run(() => api.setRoundNo(state.roundNo - 1))}>−</button>
          <span>第 {state.roundNo} / {g.rounds} 回合</span><button className="btn" aria-label="下一回合" disabled={busy || state.roundNo >= g.rounds} onClick={() => run(() => api.setRoundNo(state.roundNo + 1))}>+</button></div>}
      </Card>
      {kind === 'reaction' ? <ReactionPanel on /> : kind === 'quiz' ? <QuizPanel on /> : kind === 'hunt' ? <HuntPanel on part="play" /> : <>
        {kind === 'spy' && !done && <SpyPanel key={root.spy?.run} />}{kind === 'photo' && !done && <PhotoPanel key={root.photo?.run} />}
        {(done || !over || over()) && <Result key={`${id}${root.results?.[id]?.attempt ?? 0}`} id={id} solo={solo} init={init?.()} />}</>}
      <div className="grid grid-cols-2 gap-2">
        <button className={`btn ${state.view === 'rank' ? 'btn-on' : ''}`} disabled={busy} onClick={() => run(() => api.setView(state.view === 'rank' ? 'game' : 'rank'))}>大螢幕：{state.view === 'rank' ? '排名' : '遊戲'}</button>
        {i < list.length - 1 ? <button className={done ? 'btn-gold' : 'btn'} disabled={busy} onClick={() => (done ? run(() => api.stepGame(1)) : ask(`「${g.name}」未有結果，照去下一個？`, () => api.stepGame(1)))}>下一個 game</button>
          : <p className="text-sm text-ink2 self-center text-center">最後一個 game，完咗撳右上「下環節」</p>}
      </div>
    </>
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
      {x.team ? <p className="font-serif text-xl">{x.team === 'tie' ? '打和，冇派幣' : `${x.team === 'red' ? '紅' : '白'}隊贏，每人 +40`}</p>
        : <ul className="divide-y divide-line">{Object.entries(x.win ?? {}).sort((a, b) => a[1] - b[1]).map(([p, k]) => <li key={p} className="flex justify-between py-2"><span><span className="font-serif text-goldhi mr-3">{roman(k)}</span>{nm(p)}</span><span className="text-goldhi font-serif">+{[50, 30, 20][k - 1] * (x.mult ?? 1)}</span></li>)}</ul>}
      <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('撤回今局結果？派咗嘅幣會退返。', () => api.undoGame(id), '已撤回')}>撤回，重新揀</button>
    </Card>)
  if (!solo) {
    const go = (t: Team | 'tie', label: string) => ask(`${label}？`, () => api.settleGame(t), '搞掂')
    return <Card title="邊隊贏？"><div className="grid grid-cols-2 gap-2">
      <button className="btn !min-h-[72px] text-xl !bg-redbg !text-redfg" disabled={busy} onClick={() => go('red', '紅隊贏，每人 +40')}>紅隊贏</button>
      <button className="btn !min-h-[72px] text-xl !bg-whitebg !text-whitefg" disabled={busy} onClick={() => go('white', '白隊贏，每人 +40')}>白隊贏</button></div>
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
      <button className="btn-gold w-full" disabled={busy || !rows.length} onClick={() => ask(`派幣？\n${rows.map(([p, k]) => `${roman(k)} ${nm(p)} +${[50, 30, 20][k - 1] * mult}`).join('\n')}`, () => api.settleGame(win, mult), '派咗')}>派幣{rows.length ? `（${rows.length} 人）` : ''}</button>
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
