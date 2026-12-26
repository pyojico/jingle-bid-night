import { useState } from 'react'
import { bag, CARDS, weightsOf } from '../lib/cards'
import { choiceText, PHASES } from '../lib/defaults'
import { gameKind, giftOf, isHunt, ranking, roman, usesDraw, shownBalance, sortedPlayers, wonGift } from '../lib/logic'
import { api, serverNow, useStore } from '../lib/store'
import type { Game, GameKind, Player, Team } from '../lib/types'
import { Avatar, Coin, Sheet, TeamTag } from '../lib/ui'
import { Card, useAdmin } from './Admin'

export function PlayerGrid({ sel, onTap, mark, only }: { sel: string[]; onTap: (pid: string) => void; mark?: (pid: string) => string | undefined; only?: string[] }) {
  const { root } = useStore()
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
      {sortedPlayers(root).filter(([pid]) => !only || only.includes(pid)).map(([pid, p]) => (
        <button key={pid} aria-pressed={sel.includes(pid)} onClick={() => onTap(pid)} className={`btn flex items-center gap-2 px-2 py-1.5 text-left ${sel.includes(pid) ? 'btn-on' : ''}`}>
          <Avatar p={p} size={30} /><span className="min-w-0 flex-1"><span className="flex items-center gap-1"><span className="truncate">{p.name}</span><TeamTag team={p.team} className="text-[10px] px-1" /></span><Coin n={p.balance} className="text-xs" /></span>
          {mark?.(pid) && <span className="text-xs text-goldhi">{mark(pid)}</span>}
        </button>
      ))}
    </div>
  )
}

export function Flow() {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const [edit, setEdit] = useState<string | null>(null)
  const type = state.phase === 'individual' || state.phase === 'team' ? state.phase : null
  const [show, setShow] = useState<'individual' | 'team'>('individual')
  const cur = type ?? show
  const games = Object.entries(root.games ?? {}).filter(([, g]) => g.type === cur).sort((a, b) => a[1].order - b[1].order)
  return (
    <>
      <Card title="環節"><div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PHASES.map((p, i) => <button key={p.id} disabled={busy} onClick={() => p.id !== state.phase && ask(`跳去「${p.name}」？`, () => api.setPhase(p.id))} className={`btn text-left ${p.id === state.phase ? 'btn-on' : ''}`}><span className="text-ink3 mr-2">{i + 1}</span>{p.name}</button>)}
      </div></Card>
      <Card title="Game 列表" right={!type && <button className="btn text-sm" onClick={() => setShow(show === 'team' ? 'individual' : 'team')}>睇{show === 'team' ? '個人賽' : '團隊賽'}</button>}>
        <ul className="divide-y divide-line">{games.map(([id, x], i) => (
          <li key={id} className="flex items-center gap-2 py-2">
            <button disabled={!type || busy || isHunt(id, x)} onClick={() => run(() => api.setGame(id))} className={`flex-1 text-left min-h-[44px] px-2 rounded-card disabled:opacity-100 ${type && state.gameId === id ? 'btn-on' : ''}`}>{i + 1}. {x.name}{isHunt(id, x) && <span className="text-xs text-ink3 ml-2">有自己嘅環節</span>}</button>
            <button className="btn text-sm" onClick={() => setEdit(id)}>編輯</button>
          </li>))}</ul>
        <button className="btn w-full" onClick={() => setEdit('new')}>+ 加 game</button>
      </Card>
      {edit && <GameEditor id={edit} init={root.games?.[edit] ?? { name: '', type: cur, rounds: 1, ruleText: '', order: (games[games.length - 1]?.[1].order ?? 0) + 1 }} onClose={() => setEdit(null)} />}
    </>
  )
}
function GameEditor({ id, init, onClose }: { id: string; init: Game; onClose: () => void }) {
  const { root } = useStore()
  const { run, ask } = useAdmin()
  const [w, setW] = useState(() => weightsOf(id === 'new' ? { games: { new: init } } : root, id)), num = (k: 'first' | 'second' | 'third', label: string) => <label className="text-sm text-ink2">{label}<input className="field" type="number" min={0} value={w[k]} onChange={(e) => setW({ ...w, [k]: Math.max(0, Math.floor(+e.target.value) || 0) })} /></label>
  const [g, setG] = useState<Game>({ ...init, kind: gameKind(id, init), draw: usesDraw(id, init) })
  return (
    <Sheet onClose={onClose}><div className="space-y-3">
      <label className="block text-sm text-ink2">名<input className="field" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} /></label>
      <div className="grid grid-cols-3 gap-2">
        <label className="text-sm text-ink2">類型<select className="field" value={g.type} onChange={(e) => setG({ ...g, type: e.target.value as Game['type'] })}><option value="individual">個人賽</option><option value="team">團隊賽</option></select></label>
        <label className="text-sm text-ink2">回合<input className="field" type="number" min={1} value={g.rounds} onChange={(e) => setG({ ...g, rounds: Math.max(1, +e.target.value || 1) })} /></label>
        <label className="text-sm text-ink2">次序<input className="field" type="number" value={g.order} onChange={(e) => setG({ ...g, order: +e.target.value })} /></label>
      </div>
      <label className="block text-sm text-ink2">規則（玩法、計分、勝出）<textarea className="field py-2" rows={6} value={g.ruleText} onChange={(e) => setG({ ...g, ruleText: e.target.value })} /></label>
      {g.type === 'individual' && <label className="block text-sm text-ink2">喺網站玩<select className="field" value={g.kind} onChange={(e) => setG({ ...g, kind: e.target.value as GameKind })}><option value="none">唔係，現場玩</option><option value="reaction">神經反應力</option><option value="quiz">估歌 / 問答</option><option value="hunt">獎金賽 QR</option><option value="spy">誰是臥底音樂版</option><option value="photo">影相任務</option></select></label>}
      {g.type === 'team' && <label className="flex gap-2 items-center"><input type="checkbox" checked={!!g.draw} onChange={(e) => setG({ ...g, draw: e.target.checked })} />每回合由網站每隊抽 1 人</label>}
      {g.type === 'individual' && <label className="flex gap-2 items-center"><input type="checkbox" checked={!!g.noRank} onChange={(e) => setG({ ...g, noRank: e.target.checked })} />唔計入個人賽排名參考</label>}
      {g.type === 'team' ? num('first', '贏隊每人派幾多幣') : g.kind !== 'hunt' && <div className="grid grid-cols-3 gap-2">{num('first', '第 I 名')}{num('second', '第 II 名')}{num('third', '第 III 名')}</div>}
      {(g.kind === 'quiz' || g.type === 'team') && <div className="flex gap-3 items-center"><label className="flex gap-2 items-center flex-1"><input type="checkbox" checked={w.dropEnabled} onChange={(e) => setW({ ...w, dropEnabled: e.target.checked })} />會跌特權卡{g.type === 'team' && '（MC 撳空投）'}</label>{g.kind === 'quiz' && <label className="text-sm text-ink2 flex items-center gap-2">每題 %<input className="field !w-20" type="number" min={0} max={100} value={Math.round(w.dropRate * 100)} onChange={(e) => setW({ ...w, dropRate: Math.min(100, Math.max(0, +e.target.value || 0)) / 100 })} /></label>}</div>}
      <button className="btn-gold w-full" disabled={!g.name.trim()} onClick={() => run(async () => { const k = id === 'new' ? await api.addGame(g) : (await api.saveGame(id, g), id); await api.saveWeights(k, w); onClose() }, '已儲存')}>儲存</button>
      <div className="flex gap-2"><button className="btn flex-1" onClick={onClose}>取消</button>{id !== 'new' && <button className="btn-red" onClick={() => { onClose(); ask(`刪除「${g.name}」？`, () => api.deleteGame(id)) }}>刪除</button>}</div>
    </div></Sheet>
  )
}

export function Wallet() {
  const { root, state } = useStore()
  const { run, busy, ask, say } = useAdmin()
  const [sel, setSel] = useState<string[]>([])
  const [amt, setAmt] = useState(''), [why, setWhy] = useState(''), [dbl, setDbl] = useState(false), [all, setAll] = useState(false)
  const players = sortedPlayers(root), team = (t: Team) => players.filter(([, p]) => p.team === t).map(([pid]) => pid)
  const game = (state.phase === 'individual' || state.phase === 'team') && state.gameId ? root.games?.[state.gameId]?.name : ''
  const quick = (n: number, r: string) => { setAmt(String(n)); setWhy([game, r].filter(Boolean).join(' · ')) }
  const n = Number(amt) * (dbl ? 2 : 1), ok = sel.length > 0 && Number.isInteger(n) && n !== 0
  const log = Object.entries(root.ledger ?? {}).sort((a, b) => b[1].ts - a[1].ts)
  return (
    <>
      <Card title="加減幣">
        <div className="flex flex-wrap gap-2">
          <button className="btn text-sm" onClick={() => setSel(team('red'))}>紅隊</button><button className="btn text-sm" onClick={() => setSel(team('white'))}>白隊</button>
          <button className="btn text-sm" onClick={() => setSel(players.map(([p]) => p))}>全部</button><button className="btn text-sm" onClick={() => setSel([])}>清除</button>
        </div>
        <PlayerGrid sel={sel} onTap={(p) => setSel(sel.includes(p) ? sel.filter((x) => x !== p) : [...sel, p])} />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button className="btn" onClick={() => { quick(40, '團隊賽贏'); setSel(team('red')) }}>紅隊贏 +40</button><button className="btn" onClick={() => { quick(40, '團隊賽贏'); setSel(team('white')) }}>白隊贏 +40</button>
          <button className="btn" onClick={() => quick(50, '第 I 名')}>第 I 名 +50</button><button className="btn" onClick={() => quick(30, '第 II 名')}>第 II 名 +30</button>
          <button className="btn" onClick={() => quick(20, '第 III 名')}>第 III 名 +20</button><button className="btn" onClick={() => quick(30, '獎項')}>獎項 +30</button>
          <button className={`btn ${dbl ? 'btn-on' : ''}`} aria-pressed={dbl} onClick={() => setDbl(!dbl)}>金色 ×2</button>
        </div>
        <div className="flex gap-2"><input className="field !w-28 shrink-0" aria-label="金額" placeholder="±金額" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^\d-]/g, ''))} />
          <button className="btn shrink-0" onClick={() => setAmt(amt.startsWith('-') ? amt.slice(1) : '-' + amt)}>±</button><input className="field" aria-label="原因" placeholder="原因" value={why} onChange={(e) => setWhy(e.target.value)} /></div>
        <button className="btn-gold w-full" disabled={!ok || busy} onClick={() => run(async () => {
          const c = await api.adjust(sel, n, why.trim() || 'MC 調整'); setSel([]); setAmt(''); setWhy(''); setDbl(false)
          say(c.length ? `已扣，但 ${c.join('、')} 唔夠幣，只扣到 0` : '搞掂', c.length > 0)
        })}>{ok ? `確認：${sel.length} 人各 ${n > 0 ? '+' : ''}${n}` : '揀人同金額'}</button>
      </Card>
      <Card title="交易記錄"><ul className="divide-y divide-line text-sm">
        {log.slice(0, all ? undefined : 30).map(([id, e]) => (
          <li key={id} className="flex items-center gap-2 py-2"><span className="text-ink3 text-xs w-11 shrink-0">{new Date(e.ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</span>
            <span className={`flex-1 min-w-0 ${e.undone ? 'line-through text-ink3' : ''}`}><b className="font-medium">{e.pid === 'mc' ? 'MC 銀包' : root.players?.[e.pid]?.name ?? '已刪除'}</b> {e.reason}</span>
            <span className="font-serif text-goldhi">{e.amount > 0 ? '+' : ''}{e.amount}</span>
            {!e.undone && !e.undoOf && e.pid !== 'mc' && e.kind !== 'note' && <button className="btn text-xs px-2" disabled={busy} onClick={() => ask(`撤回「${root.players?.[e.pid]?.name} ${e.reason} ${e.amount}」？`, () => api.undo(id), '已撤回')}>撤回</button>}</li>))}
      </ul>{log.length > 30 && !all && <button className="btn w-full" onClick={() => setAll(true)}>睇晒 {log.length} 條</button>}</Card>
    </>
  )
}

export function Players() {
  const { root } = useStore()
  const { run, busy } = useAdmin()
  const [names, setNames] = useState(''), [edit, setEdit] = useState<string | null>(null)
  const now = serverNow(), list = ranking(root, now), noTeam = list.some((x) => !x.p.team)
  return (
    <>
      <Card title={`玩家 ${list.length}`} right={<span className="text-xs text-ink2">紅 {list.filter(({ p }) => p.team === 'red').length} · 白 {list.filter(({ p }) => p.team === 'white').length}</span>}>
        {!list.length && <p className="text-ink2">未有玩家。可以預先加名單，佢哋打返同一個名就入到。</p>}
        <ul className="divide-y divide-line">{list.map(({ pid, p, rank }) => {
          const on = !!root.presence?.[pid], g = giftOf(root, pid), w = wonGift(root, pid)
          return <li key={pid} className="py-3 flex flex-wrap items-center gap-2">
            <span className="font-serif text-goldhi w-8 text-center">{roman(rank)}</span><Avatar p={p} size={34} dim={!on} />
            <div className="flex-1 min-w-[120px]"><p>{p.name} <Coin n={shownBalance(root, pid, serverNow())} className="text-sm" />{bag(p).length > 0 && <span className="text-xs text-ink2 ml-2">{bag(p).length} 卡</span>}</p><p className="text-xs text-ink2">{on ? '● 在線' : p.deviceUid ? '○ 離線' : '○ 未登入'} · {g ? `禮物 #${g[0]}` : '未登記禮物'}{w ? ` · 投得 #${w[0]}` : ''}</p></div>
            {(['red', 'white'] as Team[]).map((t) => <button key={t} aria-pressed={p.team === t} disabled={busy} onClick={() => run(() => api.setTeam(pid, p.team === t ? null : t))} className={`btn px-3 ${p.team === t ? (t === 'red' ? '!bg-redbg !text-redfg' : '!bg-whitebg !text-whitefg') : 'text-ink3'}`}>{t === 'red' ? '紅' : '白'}</button>)}
            <button className="btn text-sm px-3" onClick={() => setEdit(pid)}>編輯</button></li>
        })}</ul>
        {noTeam && list.length > 1 && <button className="btn w-full text-sm" disabled={busy} onClick={() => run(() => api.autoTeam(), '分好隊')}>未分隊嘅人隨機分隊</button>}
      </Card>
      <Card title="預先加玩家"><textarea className="field py-2" rows={3} placeholder="一行一個名，或者用逗號分開" value={names} onChange={(e) => setNames(e.target.value)} />
        <button className="btn w-full" disabled={!names.trim() || busy} onClick={() => run(async () => { await api.addPlayers(names.split(/[\n,，、]/)); setNames('') }, '加咗')}>加入名單</button></Card>
      {edit && root.players?.[edit] && <PlayerEditor pid={edit} p={root.players[edit]} onClose={() => setEdit(null)} />}
    </>
  )
}
function PlayerEditor({ pid, p, onClose }: { pid: string; p: Player; onClose: () => void }) {
  const { root } = useStore()
  const { run, ask, busy } = useAdmin()
  const g = giftOf(root, pid)
  const [name, setName] = useState(p.name), [adj, setAdj] = useState(g?.[1].adjectives ?? []), [idx, setIdx] = useState(g?.[1].catalogIdx ?? 0)
  return (
    <Sheet onClose={onClose}><div className="space-y-4">
      <div className="flex gap-2"><input className="field" aria-label="名" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn shrink-0" disabled={busy} onClick={() => run(() => api.rename(pid, name), '改咗名')}>改名</button></div>
      {g && <div className="space-y-2"><p className="text-sm text-ink2">禮物 #{g[0]} 形容詞（圓點 = 目錄）</p>
        {adj.map((a, i) => <div key={i} className="flex gap-3 items-center"><input type="radio" name="cat" aria-label={`目錄用第 ${i + 1} 個`} checked={idx === i} onChange={() => setIdx(i)} /><input className="field" value={a} onChange={(e) => setAdj(adj.map((x, j) => (j === i ? e.target.value : x)))} /></div>)}
        <button className="btn w-full" disabled={busy} onClick={() => run(() => api.editGift(g[0], adj, idx), '改咗形容詞')}>儲存形容詞</button></div>}
      <div className="grid grid-cols-2 gap-2"><button className="btn" disabled={!p.deviceUid} onClick={() => { onClose(); ask(`解除「${p.name}」嘅裝置綁定？佢要再打名登入。`, () => api.unbind(pid)) }}>解除裝置</button>
        <button className="btn-red" onClick={() => { onClose(); ask(`刪除「${p.name}」？佢嘅幣同禮物登記會一齊刪走，還原唔到。`, () => api.deletePlayer(pid), '刪咗') }}>刪除玩家</button></div>
      <PlayerLog pid={pid} />
      <button className="btn w-full" onClick={onClose}>完成</button>
    </div></Sheet>
  )
}

/** 詳細記錄：卡、2 選 1、錢包。 */
function PlayerLog({ pid }: { pid: string }) {
  const { root, config } = useStore()
  const [open, setOpen] = useState(false), p = root.players?.[pid]
  if (!open) return <button className="btn w-full" onClick={() => setOpen(true)}>睇詳細記錄（卡、2 選 1、錢包）</button>
  const log = Object.entries(root.ledger ?? {}).filter(([, e]) => e.pid === pid).sort((a, b) => b[1].ts - a[1].ts)
  return <div className="space-y-4 text-sm">
    <p><span className="text-ink2">特權卡：</span>{bag(p).map(([, c]) => CARDS[c.cardId].name).join('、') || '冇'}{p?.activeMultiplier && `（×${p.activeMultiplier.value} 生效緊）`}</p>
    <p><span className="text-ink2">用過：</span>{Object.values(root.cardUses ?? {}).filter((u) => u.pid === pid && u.status === 'done').map((u) => CARDS[u.cardId].name).join('、') || '冇'}</p>
    <ul>{[1, 2, 3].map((n) => { const c = root.choices?.[`c${n}`], o = c?.result?.options?.[pid] ?? c?.picks?.[pid]?.option, v = c?.result?.payouts?.[pid]; return <li key={n} className="flex justify-between py-1"><span className="text-ink2">2 選 1 #{n}</span><span>{o ? choiceText(n, config.choice2Threshold)[o].title : '—'} {v !== undefined && <span className="font-serif text-goldhi">{v > 0 ? '+' : ''}{v}</span>}</span></li> })}</ul>
    <ul className="divide-y divide-line">{log.map(([id, e]) => <li key={id} className={`flex justify-between gap-3 py-1.5 ${e.undone ? 'line-through text-ink3' : ''}`}><span>{e.reason}</span><span className="font-serif text-goldhi">{e.amount > 0 ? '+' : ''}{e.amount}</span></li>)}</ul></div>
}

export function Settings() {
  const { root, config } = useStore()
  const { run, ask, busy } = useAdmin()
  const [c, setC] = useState({ playerCount: config.playerCount, startCoins: config.startCoins, choice2Threshold: config.choice2Threshold }), [word, setWord] = useState('')
  const num = (k: keyof typeof c, label: string, min: number) => <label className="text-sm text-ink2">{label}<input className="field" type="number" min={min} value={c[k]} onChange={(e) => setC({ ...c, [k]: Math.max(min, Math.floor(+e.target.value) || 0) })} /></label>
  const dl = () => {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([JSON.stringify(root, null, 2)], { type: 'application/json' }))
    a.href = url; a.download = `jingle-bid-night-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return (
    <>
      <Card title="設定"><div className="grid grid-cols-3 gap-2 items-end">{num('playerCount', '玩家數 N', 1)}{num('startCoins', '開局幣', 0)}{num('choice2Threshold', '#2 公共門檻', 1)}</div>
        <button className="btn w-full" disabled={busy} onClick={() => run(() => api.setConfig(c), '已儲存')}>儲存</button>
        <p className="text-xs text-ink3">開局幣只影響之後加入嘅玩家；想套用到所有人，用下面「重置進度」。</p></Card>
      <Card title="備份"><button className="btn w-full" onClick={dl}>匯出全部資料 JSON</button></Card>
      <Card title="重置">
        <button className="btn w-full" onClick={() => ask('重置進度？\n幣、特權卡、買咗嘅裝扮、2 選 1、拍賣結果全部清走，賣咗嘅卡會補返庫存；玩家、隊伍同禮物登記保留。', () => api.resetProgress(), '已重置')}>重置進度（綵排後用）</button>
        <button className="btn w-full" onClick={() => ask('重置號碼池？\n所有人要重新登記禮物同貼過號碼。', () => api.resetGifts(), '已重置')}>重置號碼池</button>
        <div className="flex gap-2"><input className="field" aria-label="確認清空" placeholder="打「清空」先撳得" value={word} onChange={(e) => setWord(e.target.value)} />
          <button className="btn-red shrink-0" disabled={word !== '清空'} onClick={() => ask('清空全部資料？\n玩家都會登出，還原唔到。', async () => { await api.wipe(); setWord('') }, '已清空')}>清空資料</button></div>
      </Card>
    </>
  )
}
