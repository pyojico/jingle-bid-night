import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from './store'
import type { Player, Team } from './types'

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
export const Avatar = ({ p, size = 40, dim = false }: { p?: Player; size?: number; dim?: boolean }) => (
  <span style={{ width: size, height: size, fontSize: size * 0.55 }}
    className={`inline-flex shrink-0 items-center justify-center rounded-full border leading-none ${dim ? 'border-line text-ink3' : 'border-gold text-goldhi'}`}>
    {p?.avatar ?? '?'}
  </span>
)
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
