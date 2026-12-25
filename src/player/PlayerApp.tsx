import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AVATARS, phaseInfo } from '../lib/defaults'
import { activeKind, giftOf, phaseChoice, photoPhase, quizPhase, reactionDone, shownBalance, spyPhase } from '../lib/logic'
import { api, serverNow, useNow, usePresence, useStore, useWakeLock } from '../lib/store'
import type { Ledger, Player } from '../lib/types'
import { Avatar, Coin, Divider, Msg, Sheet, TeamTag, useRun } from '../lib/ui'
import { ChoicePage, SealedPage } from './Bidding'
import { ClaimPop, HuntPage, ReactionPage, useAutoCash, useClaim } from './Games'
import { DrawPop, PhotoPage, SpyPage, TeamPage } from './Party'
import Profile from './Profile'
import QuizPage from './Quiz'

export default function PlayerApp() {
  const { root, uid, connected } = useStore()
  const me = Object.entries(root.players ?? {}).find(([, p]) => p.deviceUid === uid)
  usePresence(me?.[0] ?? null, connected)
  useWakeLock()
  return <div className="mx-auto max-w-md min-h-dvh flex flex-col">{me ? <Room key={me[0]} pid={me[0]} p={me[1]} /> : <Login />}</div>
}

export function AvatarPicker({ value, onChange }: { value: string; onChange: (a: string) => void }) {
  return (
    <div className="grid grid-cols-6 gap-2">
      {AVATARS.map((a) => (
        <button key={a} type="button" aria-label={`頭像 ${a}`} aria-pressed={a === value} onClick={() => onChange(a)}
          className={`aspect-square rounded-full border text-2xl leading-none ${a === value ? 'border-goldhi text-goldhi bg-card' : 'border-line text-ink2'}`}>{a}</button>
      ))}
    </div>
  )
}

function Login() {
  const { root, uid } = useStore()
  const [name, setName] = useState('')
  const [avatar, setAvatar] = useState(AVATARS[0])
  const { run, busy, msg } = useRun()
  const pending = Object.entries(root.deviceRequests ?? {}).find(([, q]) => q.uid === uid)
  return (
    <main className="flex-1 flex flex-col justify-center gap-8 p-7">
      <header className="text-center space-y-3">
        <p className="en text-xs text-gold">27 December</p>
        <h1 className="en text-3xl leading-snug">Jingle<br />Bid Night</h1>
        <Divider />
      </header>
      {pending ? (
        <div className="card p-6 text-center space-y-4">
          <p className="font-serif text-xl">等 MC 批准 ☾</p>
          <p className="text-sm text-ink2">「{root.players?.[pending[0]]?.name}」已經喺另一部裝置登入，叫 MC 撳批准。</p>
          <button className="btn" onClick={() => run(() => api.cancelRequest(pending[0]))}>唔係我，改名</button>
        </div>
      ) : (
        <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); run(() => api.login(name, avatar, uid!)) }}>
          <label className="block space-y-2"><span className="text-sm text-ink2">你個名</span>
            <input className="field text-center font-serif" style={{ fontSize: 20 }} value={name} maxLength={16} autoComplete="off" onChange={(e) => setName(e.target.value)} placeholder="例如 Bev" /></label>
          <div className="space-y-2"><p className="text-sm text-ink2">揀個頭像</p><AvatarPicker value={avatar} onChange={setAvatar} /></div>
          <button className="btn-gold w-full" disabled={busy || !name.trim()}>{busy ? '入緊…' : '入房'}</button>
        </form>
      )}
      <Msg msg={msg} />
    </main>
  )
}

/** extra：試玩頁喺畫面底加嘢用。 */
export function Room({ pid, p, extra }: { pid: string; p: Player; extra?: (go: (tok: string) => void) => ReactNode }) {
  const { root, state } = useStore()
  const now = useNow()
  const [profile, setProfile] = useState(false)
  const gift = giftOf(root, pid)
  const [justGot, setJustGot] = useState<number | null>(null)
  const choice = phaseChoice(state.phase), kind = state.rulesOpen ? 'none' : activeKind(root)
  // 用緊問答就留喺題目頁（唔好拆走，否則會停咗首歌）
  const quiz = kind === 'quiz' && !!root.quiz && root.quiz.gameId === state.gameId, qp = quizPhase(root, now)
  const settled = !!root.results?.[state.gameId ?? '']?.ts
  const spy = kind === 'spy' && root.spy?.gameId === state.gameId && !settled, sp = spyPhase(root, now)
  const photo = kind === 'photo' && root.photo?.gameId === state.gameId && !settled, pp = photoPhase(root, now)
  const { claim, go, close } = useClaim(pid)
  useAutoCash(pid, now)
  return (
    <>
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-bg border-b border-line px-4 py-3">
        <button className="flex items-center gap-3 min-w-0" aria-label="個人檔案" onClick={() => setProfile(!profile)}>
          <Avatar p={p} /><span className="font-serif text-lg truncate">{p.name}</span><TeamTag team={p.team} />
        </button>
        <Coin n={<Bump n={shownBalance(root, pid, now)} />} className="ml-auto text-xl" />
      </header>
      <main className="flex-1 flex flex-col p-5">
        {/* 反應力回合開始就即刻彈出，就算開緊個人檔案 */}
        {gift && kind === 'reaction' && root.reaction && !reactionDone(root, now) ? <ReactionPage pid={pid} now={now} />
          : gift && quiz && (qp === 'ready' || qp === 'open') ? <QuizPage pid={pid} now={now} />
          : gift && spy && (sp === 'ready' || sp === 'dance' || sp === 'vote') ? <SpyPage pid={pid} now={now} />
          : gift && photo && (pp === 'ready' || pp === 'open') ? <PhotoPage pid={pid} now={now} />
          : profile ? <Profile pid={pid} p={p} now={now} onClose={() => setProfile(false)} />
          : !gift ? <Register pid={pid} onDone={setJustGot} />
          : justGot ? <GotNumber no={justGot} onClose={() => setJustGot(null)} />
          : choice ? <ChoicePage key={choice} n={choice} pid={pid} now={now} />
          : state.phase === 'sealed' && state.sealedRound ? <SealedPage key={state.sealedRound} pid={pid} now={now} />
          : kind === 'reaction' && root.reaction ? <ReactionPage pid={pid} now={now} />
          : quiz ? <QuizPage pid={pid} now={now} />
          : kind === 'hunt' && root.hunt ? <HuntPage pid={pid} now={now} go={go} />
          : spy ? <SpyPage pid={pid} now={now} />
          : photo ? <PhotoPage pid={pid} now={now} />
          : state.phase === 'team' && root.games?.[state.gameId ?? ''] ? <TeamPage pid={pid} now={now} />
          : <Home />}
      </main>
      {extra?.(go)}
      <RulesPopup pid={pid} />
      <Toasts pid={pid} now={now} />
      <DrawPop pid={pid} now={now} />
      <TeamPop pid={pid} p={p} />
      {claim && <ClaimPop claim={claim} onClose={close} />}
    </>
  )
}
const Bump = ({ n }: { n: number }) => <span key={n} className="a-pop inline-block">{n}</span>

function Register({ pid, onDone }: { pid: string; onDone: (n: number) => void }) {
  const [adj, setAdj] = useState(['', '', ''])
  const [idx, setIdx] = useState(0)
  const [check, setCheck] = useState(false)
  const { run, busy, msg } = useRun()
  const full = adj.every((a) => a.trim())
  return (
    <form className="space-y-6 my-auto" onSubmit={(e) => { e.preventDefault(); if (full) setCheck(true) }}>
      <div className="text-center space-y-2"><h2 className="font-serif text-2xl">登記你份禮物</h2>
        <p className="text-sm text-ink2">用 3 個形容詞形容佢，唔好講明係咩。<br />再揀 1 個放上拍賣目錄，另外 2 個到拍賣先揭開。</p></div>
      {adj.map((a, i) => (
        <div key={i} className="flex gap-2">
          <input className="field" aria-label={`形容詞 ${i + 1}`} value={a} maxLength={10} placeholder={['例如：閃亮', '例如：細細粒', '例如：實用'][i]} onChange={(e) => setAdj(adj.map((x, j) => (j === i ? e.target.value : x)))} />
          <button type="button" aria-pressed={idx === i} onClick={() => setIdx(i)} className={`btn shrink-0 ${idx === i ? 'btn-on' : 'text-ink3'}`}>{idx === i ? '✦ 目錄' : '目錄'}</button>
        </div>
      ))}
      <button className="btn-gold w-full" disabled={!full}>提交</button>
      {check && (
        <Sheet onClose={() => setCheck(false)}>
          <div className="text-center space-y-5">
            <p className="font-serif text-xl">提交後改唔到</p>
            <p className="font-serif text-2xl">{adj.map((a, i) => <span key={i} className={i === idx ? 'text-goldhi' : ''}>{i > 0 && ' · '}{a.trim()}</span>)}</p>
            <p className="text-sm text-ink2">目錄會顯示「{adj[idx].trim()}」</p>
            <button type="button" className="btn-gold w-full" disabled={busy} onClick={() => run(async () => onDone(await api.registerGift(pid, adj, idx)))}>確認，抽號碼</button>
            <button type="button" className="btn w-full" onClick={() => setCheck(false)}>返去改</button>
          </div>
        </Sheet>
      )}
      <Msg msg={msg} />
    </form>
  )
}
const GotNumber = ({ no, onClose }: { no: number; onClose: () => void }) => (
  <div className="my-auto text-center space-y-6">
    <p className="font-serif text-xl">你嘅禮物係</p>
    <p className="a-pop font-serif text-goldhi leading-none" style={{ fontSize: 128 }}>#{no}</p>
    <p className="text-ink2">記得貼喺包裝上</p><Divider />
    <button className="btn-gold w-full" onClick={onClose}>貼好喇</button>
  </div>
)

function Home() {
  const { root, state } = useStore()
  const [open, setOpen] = useState(false)
  const info = phaseInfo(state.phase)
  const solo = state.phase === 'individual' || state.phase === 'team'
  const game = solo && state.gameId ? root.games?.[state.gameId] : undefined
  const list = Object.entries(root.games ?? {}).filter(([, g]) => g.type === game?.type).sort((a, b) => a[1].order - b[1].order)
  const rules = game?.ruleText ?? info.rules
  const waiting = state.phase === 'lobby'
  return (
    <div className="my-auto text-center space-y-6 a-fade" key={state.phase + state.gameId}>
      <p className="en text-xs text-gold">{waiting ? 'Welcome' : 'Now Playing'}</p>
      <h2 className="font-serif font-semibold text-4xl leading-tight">{waiting ? '等開始' : game?.name ?? info.name}</h2>
      <p className="text-ink2">{waiting ? '(｡•́︿•̀｡) 等緊…' : game ? `${info.name} · 第 ${list.findIndex(([id]) => id === state.gameId) + 1} / ${list.length} 局` : info.sub}</p>
      {game && game.rounds > 1 && <p className="text-sm text-ink3">第 {state.roundNo} / {game.rounds} 回合</p>}
      <Divider />
      {rules && <button className="btn px-8" onClick={() => setOpen(true)}>◈ 睇規則</button>}
      {open && rules && <Sheet onClose={() => setOpen(false)}><Rules name={game?.name ?? info.name} text={rules} /><button className="btn w-full mt-6" onClick={() => setOpen(false)}>收埋</button></Sheet>}
    </div>
  )
}
const Rules = ({ name, text }: { name: string; text: string }) => (
  <div className="text-left space-y-4"><h3 className="font-serif text-2xl text-center">{name}</h3><Divider /><p className="whitespace-pre-line leading-loose">{text}</p></div>
)
function RulesPopup({ pid }: { pid: string }) {
  const { root, state } = useStore()
  const { run, busy, msg } = useRun()
  const g = state.gameId ? root.games?.[state.gameId] : undefined
  if (!state.rulesOpen || state.phase !== 'individual' || g?.type !== 'individual') return null
  const ready = root.ready?.[pid]
  return (
    <Sheet>
      <Rules name={g.name} text={g.ruleText} />
      <button className="btn-gold w-full mt-6 en" disabled={busy || ready} onClick={() => run(() => api.setReady(pid))}>{ready ? '✦ Ready' : 'Ready'}</button>
      {ready && <p className="text-center text-ink2 mt-3 text-sm">(￣^￣)ゞ 鎖定！等埋其他人</p>}
      <Msg msg={msg} />
    </Sheet>
  )
}

/** toast 直接由 ledger 產生：ts 到咗先彈，重開網頁唔會重播舊嘢。 */
function Toasts({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const seen = useRef<Set<string> | null>(null)
  const [queue, setQueue] = useState<Ledger[]>([])
  const rows = Object.entries(root.ledger ?? {})
  if (!seen.current) seen.current = new Set(rows.filter(([, e]) => e.ts <= serverNow() - 3000).map(([id]) => id))
  useEffect(() => {
    const fresh = rows.filter(([id, e]) => e.pid === pid && e.ts <= now && !seen.current!.has(id)).sort((a, b) => a[1].ts - b[1].ts)
    if (!fresh.length) return
    fresh.forEach(([id]) => seen.current!.add(id))
    const show = fresh.map(([, e]) => e).filter((e) => !e.undone && (e.amount || e.kind === 'win'))
    if (show.length) setQueue((q) => [...q, ...show].slice(-3))
  })
  const cur = queue[0]
  useEffect(() => { if (!cur) return; const t = setTimeout(() => setQueue((q) => q.slice(1)), 3000); return () => clearTimeout(t) }, [cur])
  if (!cur) return null
  const win = cur.kind === 'win', plus = cur.amount > 0
  return (
    <div role="status" className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none p-8">
      <div key={cur.nonce + cur.ts} className="a-pop card border-gold px-7 py-6 text-center space-y-2 shadow-2xl shadow-black">
        <p className="text-xl text-goldhi">{win ? 'ヽ(°〇°)ﾉ SOLD！' : plus ? '٩(◕‿◕)۶' : '(╥﹏╥)'}</p>
        <p className="font-serif text-3xl">{win ? cur.reason : `${plus ? '+' : '−'}${Math.abs(cur.amount)}`}</p>
        <p className="text-ink2">{win ? `−${Math.abs(cur.amount)} 幣` : cur.reason}</p>
      </div>
    </div>
  )
}
function TeamPop({ pid, p }: { pid: string; p: Player }) {
  const k = `team_${pid}`
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(k) } catch { return null } })
  if (!p.team || seen === p.team) return null
  const close = () => { try { localStorage.setItem(k, p.team!) } catch { /* 私隱模式 */ } setSeen(p.team!) }
  return (
    <button onClick={close} className={`a-fade fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 ${p.team === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`}>
      <span className="en text-sm">{p.team === 'red' ? 'Team Red' : 'Team White'}</span>
      <span className="a-pop font-serif font-semibold text-5xl">你係{p.team === 'red' ? '紅' : '白'}隊</span>
      <span className="text-sm">撳一下繼續</span>
    </button>
  )
}
