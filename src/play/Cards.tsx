import { useRef } from 'react'
import { qrLabel } from '../lib/logic'
import { serverNow, useStore } from '../lib/store'
import { ME, mix } from './sandbox'

/** 代替實體 QR：15 張蓋住嘅卡，撳一張 = 掃一張。 */
export function Cards({ go }: { go: (tok: string) => void }) {
  const { root } = useStore()
  const list = Object.entries(root.qr ?? {}).sort((a, b) => a[1].no - b[1].no), order = useRef<string[]>([])
  if (!order.current.length) order.current = mix(list.map(([k]) => k))
  if ((root.hunt?.pool?.[ME]?.status ?? 'in') !== 'in' || root.hunt!.endsAt <= serverNow()) return null
  return (
    <section className="px-5 pb-6 space-y-3"><p className="text-center text-sm text-ink2">撳一張當掃到，或者用「掃 QR」對住任何 QR</p>
      <div className="grid grid-cols-5 gap-2">{order.current.map((k) => {
        const c = root.hunt?.claims?.[k]
        return <button key={k} disabled={!!c} aria-label={c ? qrLabel(root.qr![k]) : '未開嘅卡'} onClick={() => go(k)} className={`card aspect-square flex flex-col items-center justify-center text-xs p-1 ${c ? 'text-ink3' : 'text-goldhi text-xl'}`}>{c ? <><span>{qrLabel(root.qr![k])}</span><span className="truncate max-w-full">{root.players?.[c.pid]?.name}</span></> : '✦'}</button>
      })}</div></section>
  )
}
