import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { PHASES, phaseInfo } from '../lib/defaults'
import { activeKind, choiceStatus } from '../lib/logic'
import { api, serverNow, useNow, useStore, useWakeLock } from '../lib/store'
import { Msg, Sheet, useRun } from '../lib/ui'
import { Auction, Choices, Sealed, Unwrap } from './AdminBids'
import { Flow, Players, Settings, Wallet } from './AdminCore'
import { Games } from './AdminGames'
import McGate from './McGate'
import { useAutoCash } from '../player/Games'

interface Ctx { run: (f: () => unknown, ok?: string) => Promise<boolean>; busy: boolean; ask: (text: string, f: () => unknown, ok?: string) => void; say: (t: string, bad?: boolean) => void }
const C = createContext<Ctx>(null as any)
export const useAdmin = () => useContext(C)
export const Card = ({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) => (
  <section className="card p-4 space-y-3">{title && <div className="flex items-center justify-between gap-2"><h2 className="font-serif text-lg text-goldhi">{title}</h2>{right}</div>}{children}</section>
)

const TABS = [['flow', '流程'], ['game', '遊戲'], ['wallet', '錢包'], ['auction', '明拍'], ['choice', '2 選 1'], ['sealed', '暗拍'], ['unwrap', '拆禮物'], ['players', '玩家'], ['settings', '設定']] as const
type Tab = (typeof TABS)[number][0]
export default function Admin() {
  return <McGate><Panel /></McGate>
}

function Panel() {
  const { root, state } = useStore()
  const { run, busy, msg, setMsg } = useRun()
  const [tab, setTab] = useState<Tab>('flow')
  const [ask, setAsk] = useState<{ text: string; f: () => unknown; ok?: string } | null>(null)
  useWakeLock()
  const inited = !!root.config
  useEffect(() => { if (!inited) api.ensureInit().catch(() => {}) }, [inited])
  const now = useNow(500), i = PHASES.findIndex((p) => p.id === state.phase), game = state.gameId ? root.games?.[state.gameId] : null
  const reqs = Object.entries(root.deviceRequests ?? {}).filter(([pid]) => root.players?.[pid])
  // 轉 phase 前提醒未完成嘅嘢
  const cid = ({ choice1_reveal: 1, choice2: 2, choice3: 3 } as Record<string, number>)[state.phase]
  const rd = state.sealedRound ? root.sealed?.[state.sealedRound] : undefined
  const pending = cid && choiceStatus(root.choices?.[`c${cid}`], now) !== 'revealed' ? `2 選 1 #${cid} 未揭曉` : rd && (rd.status === 'bidding' || rd.status === 'tie') ? '暗拍今輪未完' : ''
  const step = (d: 1 | -1) => {
    const go = () => api.stepPhase(d)
    if (pending && d > 0) setAsk({ text: `${pending}，照去下一步？`, f: go }); else run(go)
  }
  const jump: Partial<Record<string, Tab>> = { choice1: 'choice', choice1_reveal: 'choice', choice2: 'choice', choice3: 'choice', swap: 'auction', chaos_auction: 'auction', sealed: 'sealed', unwrap: 'unwrap' }
  const hint = activeKind(root) !== 'none' ? 'game' : jump[state.phase]
  return (
    <C.Provider value={{ run, busy, ask: (text, f, ok) => setAsk({ text, f, ok }), say: (text, bad = false) => setMsg({ text, bad }) }}>
      <AutoSettle />
      <header className="sticky top-0 z-30 bg-bg border-b border-line">
        <div className="mx-auto max-w-4xl px-3 pt-3 flex items-center gap-2">
          <button className="btn shrink-0" disabled={i <= 0 || busy} onClick={() => step(-1)}>上一步</button>
          <div className="flex-1 min-w-0 text-center"><p className="font-serif text-lg truncate">{i + 1}. {phaseInfo(state.phase).name}</p><p className="text-xs text-ink2 truncate">{(state.phase === 'individual' || state.phase === 'team') && game ? game.name : phaseInfo(state.phase).sub}</p></div>
          <button className="btn btn-on shrink-0" disabled={i >= PHASES.length - 1 || busy} onClick={() => step(1)}>下一步</button>
        </div>
        <nav className="mx-auto max-w-4xl grid grid-cols-5 sm:grid-cols-10 px-2 py-2">
          {TABS.map(([id, name]) => <button key={id} aria-current={tab === id} onClick={() => setTab(id)} className={`min-h-[40px] text-sm border-b-2 ${tab === id ? 'border-gold text-goldhi' : 'border-transparent text-ink2'}`}>{name}{hint === id && tab !== id ? ' ✦' : ''}</button>)}
          <a href="/test" target="_blank" rel="noreferrer" className="min-h-[40px] text-sm flex items-center justify-center text-ink2">試玩 ↗</a>
        </nav>
      </header>
      {reqs.map(([pid]) => (
        <div key={pid} role="alert" className="bg-redbg text-redfg px-4 py-3 flex items-center justify-center gap-3 flex-wrap">
          <span>「{root.players![pid].name}」想用新裝置登入</span>
          <button className="btn border-redfg text-redfg" disabled={busy} onClick={() => run(() => api.approveDevice(pid), '已批准')}>批准</button>
          <button className="btn text-redfg" disabled={busy} onClick={() => run(() => api.cancelRequest(pid))}>拒絕</button>
        </div>))}
      <main className="mx-auto max-w-4xl p-3 pb-24 space-y-3">
        {{ flow: <Flow />, game: <Games />, wallet: <Wallet />, auction: <Auction />, choice: <Choices />, sealed: <Sealed />, unwrap: <Unwrap />, players: <Players />, settings: <Settings /> }[tab]}
      </main>
      {ask && <Sheet onClose={() => setAsk(null)}><div className="space-y-5 text-center"><p className="font-serif text-xl whitespace-pre-line">{ask.text}</p>
        <button className="btn-gold w-full" onClick={() => { const a = ask; setAsk(null); run(a.f, a.ok) }}>確認</button><button className="btn w-full" onClick={() => setAsk(null)}>取消</button></div></Sheet>}
      <Msg msg={msg} />
    </C.Provider>
  )
}

/** 暗拍倒數完自動判定。喺邊個分頁都會行；重複觸發由 database rules 擋。 */
function AutoSettle() {
  const { root, state, connected } = useStore()
  const id = state.sealedRound, rd = id ? root.sealed?.[id] : undefined
  const last = useRef(0)
  const now = useNow(300)
  useAutoCash(null, now)
  useEffect(() => {
    if (!id || !connected || rd?.status !== 'bidding' || !rd.deadline || now < rd.deadline + 1100) return
    if (serverNow() - last.current < 2000) return
    last.current = serverNow()
    api.settle(id).catch(() => {})
  }, [id, rd, now, connected])
  return null
}
