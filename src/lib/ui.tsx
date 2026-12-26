import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CARDS } from './cards'
import { useStore } from './store'
import type { CardId, Player, Team } from './types'

export const Divider = ({ className = '' }) => (
  <div aria-hidden className={`flex items-center justify-center gap-3 text-gold ${className}`}>
    <span className="h-px w-14 bg-line" />✦<span className="h-px w-14 bg-line" />
  </div>
)
export const Coin = ({ n, className = '' }: { n: ReactNode; className?: string }) => (
  <span className={`font-serif text-goldhi whitespace-nowrap tabular-nums ${className}`}>◈ {n}</span>
)
export const TeamTag = ({ team, className = 'text-xs px-2 py-0.5' }: { team?: Team | null; className?: string }) =>
  team ? <span className={`rounded font-serif ${className} ${team === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`}>{team === 'red' ? '紅' : '白'}</span> : null
/** 頭像邊框：圓心 (50,50)，頭像半徑 36。 */
const spin = (n: number, f: (i: number) => ReactNode) => Array.from({ length: n }, (_, i) => <g key={i} transform={`rotate(${(360 / n) * i} 50 50)`}>{f(i)}</g>)
const FrameArt: Record<string, ReactNode> = {
  gold: <><circle cx="50" cy="50" r="41" strokeWidth="3" /><circle cx="50" cy="50" r="46" strokeWidth="1" /></>,
  snow: <><circle cx="50" cy="50" r="40" strokeWidth="1" />{spin(8, () => <path d="M50 1v10M45.7 3.5l8.6 5M54.3 3.5l-8.6 5" strokeWidth="1.7" />)}</>,
  holly: <><circle cx="50" cy="50" r="40" strokeWidth="1.4" />{[-1, 1].map((d) => <path key={d} transform={d < 0 ? 'matrix(-1 0 0 1 100 0)' : undefined} d="M53 91c5-8 13-10 24-13-1 4 0 5 2 7-4 0-5 1-6 5-4-2-6-1-8 3-3-3-6-3-12-2z" fill="var(--success)" strokeWidth="1.4" />)}<circle cx="46" cy="92" r="4" fill="var(--red-fg)" stroke="none" /><circle cx="54" cy="92" r="4" fill="var(--red-fg)" stroke="none" /><circle cx="50" cy="86" r="4" fill="var(--red-fg)" stroke="none" /></>,
  star: <><circle cx="50" cy="50" r="39" strokeWidth="1" />{spin(12, (i) => <path d={i % 3 ? 'M50 4l1.6 6-1.6 3-1.6-3z' : 'M50 -1l2.6 8.5L50 14l-2.6-6.5z'} fill="currentColor" stroke="none" />)}</>,
  crown: <><circle cx="50" cy="52" r="39" strokeWidth="2" /><path d="M31 18L28 0l12 8L50-5l10 13L72 0l-3 18z" fill="var(--bg)" strokeWidth="2.4" strokeLinejoin="round" /><circle cx="50" cy="11" r="2.4" fill="currentColor" stroke="none" /></>,
}
export const Avatar = ({ p, size = 40, dim = false }: { p?: Pick<Player, 'avatar' | 'frame'>; size?: number; dim?: boolean }) => (
  <span style={{ width: size, height: size, fontSize: size * 0.55 }}
    className={`relative inline-flex shrink-0 items-center justify-center rounded-full border leading-none ${dim ? 'border-line text-ink3' : 'border-gold text-goldhi'}`}>
    {p?.avatar ?? '?'}
    {p?.frame && FrameArt[p.frame] && <svg aria-hidden viewBox="0 0 100 100" className="absolute pointer-events-none overflow-visible" style={{ inset: '-19.5%', width: '139%', height: '139%', maxWidth: 'none' }} fill="none" stroke="currentColor" strokeLinecap="round">{FrameArt[p.frame]}</svg>}
  </span>
)
/** VIP 貼圖：單線公仔。 */
const Art: Record<string, ReactNode> = {
  snowman: <><circle cx="50" cy="68" r="22" /><circle cx="50" cy="33" r="15" /><path d="M36 21h28M40 21V7h20v14M28 60L12 48M12 48l1-8M72 60l16-12M88 48l-1-8M50 34l9 3-9 2" /><path d="M45 29h.1M55 29h.1M50 60h.1M50 70h.1M50 80h.1" strokeWidth="5" /></>,
  deer: <><path d="M36 46c0 22 5 38 14 38s14-16 14-38c0-6-28-6-28 0zM36 48L22 41c2 9 7 13 14 13M64 48l14-7c-2 9-7 13-14 13M41 41C38 30 28 28 24 14M30 26l-12-3M36 33l2-14M59 41c3-11 13-13 17-27M70 26l12-3M64 33l-2-14" /><circle cx="50" cy="76" r="6" fill="currentColor" /><path d="M43 55h.1M57 55h.1" strokeWidth="5" /></>,
  hat: <><path d="M22 68C26 34 46 16 66 20c14 3 20 18 18 34-6-8-12-12-18-12 6 8 9 16 10 26" /><rect x="14" y="68" width="70" height="15" rx="7.5" /><circle cx="84" cy="60" r="7" /></>,
  gift: <><path d="M18 46h64v40H18zM12 32h76v14H12zM50 32v54M50 32c-6-18-28-20-26-8 1 7 14 8 26 8zM50 32c6-18 28-20 26-8-1 7-14 8-26 8z" /></>,
}
export const Sticker = ({ id, className = '' }: { id?: string | null; className?: string }) => id && Art[id] ? <svg aria-hidden viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className={`text-goldhi ${className}`}>{Art[id]}</svg> : null
/** 特權卡卡面：I 銅、II 銀、III 金。 */
export const TIER_COLOR = { I: '#A9714B', II: '#B9BDC4', III: 'var(--gold-hi)' }
export function CardFace({ id, children, className = '' }: { id: CardId; children?: ReactNode; className?: string }) {
  const c = CARDS[id], col = TIER_COLOR[c.tier]
  return (
    <div className={`rounded-card bg-card p-4 ${className}`} style={{ border: `2px solid ${col}` }}>
      <div className="flex items-baseline justify-between gap-3"><span className="font-serif text-xl">{c.name}</span><span className="font-serif text-sm shrink-0" style={{ color: col }}>{c.tier} 級</span></div>
      <p className="mt-1">{c.effect}</p>{children}
    </div>)
}
export const Sheet = ({ onClose, children }: { onClose?: () => void; children: ReactNode }) => (
  <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/70" onClick={onClose}>
    <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}
      className="a-sheet w-full max-w-lg max-h-[88dvh] overflow-y-auto bg-card border-t border-x border-line rounded-t-2xl p-6 pb-[max(24px,env(safe-area-inset-bottom))]">
      {children}
    </div>
  </div>
)

/** 包住寫入動作：防連撳、顯示錯誤。 */
export function useRun() {
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null)
  const lock = useRef(false)
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(null), msg.bad ? 5000 : 2500); return () => clearTimeout(t) }, [msg])
  const run = async (f: () => unknown, ok?: string) => {
    if (lock.current) return false
    lock.current = true; setBusy(true)
    try { await f(); if (ok) setMsg({ text: ok, bad: false }); return true }
    catch (e: any) {
      const denied = /permission|PERMISSION/.test(`${e?.code} ${e?.message}`)
      setMsg({ text: denied ? '伺服器唔接受（可能已經截止、處理咗或者餘額變咗），睇清楚再試' : e?.message ?? String(e), bad: true })
      return false
    } finally { lock.current = false; setBusy(false) }
  }
  return { run, busy, msg, setMsg }
}
export const Msg = ({ msg }: { msg: { text: string; bad: boolean } | null }) => msg && (
  <div role="status" className={`a-fade fixed left-1/2 -translate-x-1/2 bottom-5 z-50 w-max max-w-[92vw] rounded-card px-4 py-3 text-sm border ${msg.bad ? 'bg-redbg text-redfg border-redbg' : 'bg-ok text-ink border-ok'}`}>{msg.text}</div>
)

export function Gate({ children }: { children: ReactNode }) {
  const { loaded, connected, error } = useStore()
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (connected) return setSlow(false)
    const t = setTimeout(() => setSlow(true), 2500); return () => clearTimeout(t)
  }, [connected])
  if (!loaded) return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-4 text-ink2">
      <Divider /><p>(｡•́︿•̀｡) 等緊…</p>
      {(error || slow) && <p className="text-sm text-ink3 px-8 text-center">連唔到伺服器，檢查吓網絡{error ? `（${error}）` : ''}</p>}
    </div>
  )
  return <>{slow && <div role="alert" className="fixed top-0 inset-x-0 z-50 bg-redbg text-redfg text-center text-sm py-1">斷咗線，重連緊…</div>}{children}</>
}
export const secsLeft = (until: number | null | undefined, now: number) => until ? Math.max(0, Math.ceil((until - now) / 1000)) : 0
