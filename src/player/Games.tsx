import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { huntStatus, MISS, reactionBoard, reactionDone, roman, tokenOf } from '../lib/logic'
import { api, sandbox, serverNow, useStore } from '../lib/store'
import type { QrItem } from '../lib/types'
import { Coin, Divider, Msg, secsLeft, Sheet, useRun } from '../lib/ui'

const Scanner = lazy(() => import('./Scanner'))

// ── 神經反應力 ──
export function ReactionPage({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const x = root.reaction!, mine = x.times?.[x.key]?.[pid], done = reactionDone(root, now)
  if (!done && mine === undefined) return <Pad key={x.key + x.startedAt} pid={pid} />
  const me = reactionBoard(root, now).find((b) => b.pid === pid)
  const total = root.games?.[root.state?.gameId ?? '']?.rounds ?? 5, end = done && x.round >= total
  return (
    <div className="my-auto text-center space-y-6">
      <p className="en text-xs text-gold">Round {roman(x.round)}</p>
      {mine === undefined ? <p className="font-serif text-2xl">今回合冇撳到，當 999</p>
        : mine >= MISS ? <p className="font-serif text-2xl">(╥﹏╥) 999ms</p>
        : <p className="a-pop font-serif text-goldhi text-6xl">{mine}<span className="text-2xl"> ms</span></p>}
      <Divider />
      {done && me ? <><p className="text-ink2">{end ? '最終' : ''}平均 <span className="font-serif text-goldhi text-xl">{me.avg}</span> ms</p>{end && <p className="font-serif text-2xl">第 {roman(me.rank)} 名{me.rank === 1 && me.played ? ' (ง •̀_•́)ง' : ''}</p>}</>
        : <p className="text-ink2">等埋其他人…</p>}
      {done && !end && <p className="text-sm text-ink3">望實個芒，下一回合就嚟</p>}
    </div>
  )
}
/** 轉色同計時都喺本機做，網絡快慢唔影響成績。 */
function Pad({ pid }: { pid: string }) {
  const { root } = useStore()
  const x = useRef(root.reaction!).current
  const [phase, setPhase] = useState<'red' | 'green' | 'late' | 'sent'>('red')
  const shown = useRef(0), hit = useRef(false)
  const { run, msg } = useRun()
  useEffect(() => {
    let f = 0
    const loop = () => {
      const t = serverNow()
      if (t < x.greenAt) { f = requestAnimationFrame(loop); return }
      // 鎖機 / 遲入嚟先見到綠燈就唔計，費事重新計時着數咗
      if (t > x.greenAt + 1500) return setPhase('late')
      setPhase('green')
      f = requestAnimationFrame(() => { shown.current = performance.now() })
    }
    f = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(f)
  }, [x])
  const tap = (at: number) => {
    if (hit.current || phase === 'late' || phase === 'sent') return
    hit.current = true
    const early = phase === 'red' || !shown.current
    setPhase('sent')
    run(() => api.tapReaction(x.key, pid, early ? MISS : at - shown.current))
  }
  const green = phase === 'green'
  return (
    <button autoFocus style={{ background: green ? '#1FA36F' : phase === 'red' ? '#8E1F26' : 'var(--bg)', touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
      onPointerDown={(e) => tap(e.timeStamp > 0 && Math.abs(e.timeStamp - performance.now()) < 1000 ? e.timeStamp : performance.now())}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && tap(performance.now())} onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-30 flex flex-col items-center justify-center gap-4 text-white">
      <span className="en text-sm">Round {roman(x.round)}</span>
      <span className="font-serif font-semibold text-6xl">{green ? '撳！' : phase === 'red' ? '等…' : phase === 'late' ? '今回合趕唔切' : '…'}</span>
      {phase === 'red' && <span>轉綠先好撳，偷步 999</span>}
      <Msg msg={msg} />
    </button>
  )
}

// ── 獎金賽 ──
export interface Claim { item?: QrItem; pool?: number; err?: string }
/** 用手機相機開 /q/<token>：登入咗就即刻領，之後轉返主頁。 */
export function useClaim(pid: string) {
  const loc = useLocation(), nav = useNavigate()
  const [claim, setClaim] = useState<Claim | null>(null)
  const last = useRef('')
  const go = async (tok: string) => {
    try { setClaim(await api.claimQr(pid, tok)) } catch (e: any) {
      setClaim({ err: /permission/i.test(`${e?.code} ${e?.message}`) ? '獎金賽已經完咗' : e?.message ?? '再 scan 一次' })
    }
  }
  useEffect(() => {
    const tok = tokenOf(loc.pathname)
    if (!tok || last.current === loc.key) return
    last.current = loc.key
    nav('/', { replace: true })
    go(tok)
  }, [loc.key])
  return { claim, go, close: () => setClaim(null) }
}
export function ClaimPop({ claim, onClose }: { claim: Claim; onClose: () => void }) {
  const t = claim.item?.type, bad = t === 'bomb'
  const [face, big, sub] = claim.err ? ['(・_・;)', claim.err, '']
    : t === 'coin' ? ['٩(◕‿◕)۶', `+${claim.item!.value}`, `獎金池 ◈ ${claim.pool}`]
    : t === 'double' ? ['ヽ(°〇°)ﾉ', '獎金池 ×2', `獎金池 ◈ ${claim.pool}`]
    : t === 'card' ? ['ヽ(°〇°)ﾉ', '特權卡！', '搵 MC 攞']
    : bad ? ['(╥﹏╥)', '踩中炸彈！', '獎金池清零，出局'] : ['(・_・;)', '空嘅…', '繼續搵']
  return (
    <button onClick={onClose} className={`a-fade fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 p-8 text-center ${bad ? 'bg-redbg text-redfg' : 'bg-bg'}`}>
      <span className="text-2xl">{face}</span><span className={`a-pop font-serif font-semibold ${claim.err ? 'text-2xl' : 'text-5xl'} ${bad ? '' : 'text-goldhi'}`}>{big}</span>
      {sub && <span className="text-lg">{sub}</span>}<span className="text-sm opacity-70">撳一下繼續</span>
    </button>
  )
}
export function HuntPage({ pid, now, go }: { pid: string; now: number; go: (t: string) => void }) {
  const { root } = useStore()
  const h = root.hunt!, me = h.pool?.[pid] ?? { amount: 0, status: 'in' as const, at: 0 }, live = huntStatus(root, now) === 'live'
  const [scan, setScan] = useState(false), [ask, setAsk] = useState(false)
  const { run, busy, msg } = useRun()
  const left = secsLeft(h.endsAt, now)
  return (
    <div className="my-auto text-center space-y-6">
      <p className="en text-xs text-gold">Bonus Hunt</p>
      <p role="timer" className={`font-serif text-5xl tabular-nums ${live && left <= 15 ? 'text-redfg' : ''}`}>{live ? `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : '時間到'}</p><Divider />
      {me.status === 'bust' ? <p className="text-xl">(╥﹏╥) 踩中炸彈，出局<br /><span className="text-sm text-ink2">獎金池清零</span></p>
        : <div className="space-y-1"><p className="text-ink2">{me.status === 'out' ? '已經入咗錢包' : '獎金池'}</p><Coin n={me.amount} className="text-5xl" /></div>}
      {live && me.status === 'in' && <div className="space-y-3">
        <button className="btn-gold w-full !min-h-[64px] text-xl" onClick={() => setScan(true)}>掃 QR</button>
        <button className="btn w-full" disabled={!me.amount || busy} onClick={() => setAsk(true)}>收手，入錢包</button>
        <p className="text-sm text-ink3">踩中炸彈會清零。時間到自動入錢包。</p></div>}
      {scan && live && me.status === 'in' && <Suspense fallback={null}><Scanner onClose={() => setScan(false)} onText={(s) => { const t = tokenOf(s) ?? (sandbox ? 'any' : null); if (!t) return false; setScan(false); go(t); return true }} /></Suspense>}
      {ask && live && me.status === 'in' && <Sheet onClose={() => setAsk(false)}><div className="space-y-5"><p className="font-serif text-xl">攞 ◈ {me.amount} 收手？</p><p className="text-sm text-ink2">收手之後唔可以再掃</p>
        <button className="btn-gold w-full" disabled={busy} onClick={() => { setAsk(false); run(() => api.cashOut(pid)) }}>收手</button><button className="btn w-full" onClick={() => setAsk(false)}>繼續搵</button></div></Sheet>}
      <Msg msg={msg} />
    </div>
  )
}
/** 時間到自動入錢包；server 重複入唔到。 */
export function useAutoCash(pid: string | null, now: number) {
  const { root, connected } = useStore()
  const h = root.hunt, last = useRef(0)
  useEffect(() => {
    if (!h || !connected || now < h.endsAt + (pid ? 2500 : 1300) || serverNow() - last.current < 3000) return
    const todo = Object.entries(h.pool ?? {}).filter(([p, x]) => x.status === 'in' && (!pid || p === pid) && root.players?.[p])
    if (!todo.length) return
    last.current = serverNow()
    todo.forEach(([p]) => api.cashOut(p).catch(() => {}))
  }, [h, now, connected, pid])
}
