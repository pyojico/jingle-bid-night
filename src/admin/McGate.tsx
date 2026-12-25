import { useState, type FormEvent, type ReactNode } from 'react'
import { hash } from '../lib/hash'
import { Divider } from '../lib/ui'

declare const __ADMIN_HASH__: string
const store = { get: () => { try { return localStorage.getItem('admin') } catch { return null } }, set: (v: string) => { try { localStorage.setItem('admin', v) } catch { /* 私隱模式 */ } } }

/** /admin 同 /test 共用嘅密碼頁；入過一次就記住。 */
export default function McGate({ children }: { children: ReactNode }) {
  const [ok, setOk] = useState(() => store.get() === __ADMIN_HASH__)
  const [v, setV] = useState(''), [bad, setBad] = useState(false)
  if (ok) return <>{children}</>
  const go = (e: FormEvent) => { e.preventDefault(); if (hash(v) === __ADMIN_HASH__) { store.set(__ADMIN_HASH__); setOk(true) } else setBad(true) }
  return (
    <form onSubmit={go} className="min-h-dvh mx-auto max-w-xs flex flex-col justify-center gap-5 p-6 text-center">
      <h1 className="en text-xl">MC Only</h1><Divider />
      <input className="field text-center" type="password" aria-label="Passcode" placeholder="Passcode" value={v} onChange={(e) => { setV(e.target.value); setBad(false) }} />
      {bad && <p className="text-redfg text-sm">唔啱，再試</p>}<button className="btn-gold">入場</button>
    </form>
  )
}
