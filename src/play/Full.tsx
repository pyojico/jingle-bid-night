/** 全流程彩排：真 admin + 真手機 + 真大螢幕，三邊食同一份記憶體資料。 */
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { AutoSettle, Panel } from '../admin/Admin'
import { choiceStatus, huntStatus, phaseChoice } from '../lib/logic'
import { useNow, useStore } from '../lib/store'
import { Room } from '../player/PlayerApp'
import { Cards } from './Cards'
import { botAnswer, botBid, botHunt, botItems, botPick, botReact, botReady, botSound, botSpySound, botVote, ME } from './sandbox'

const Screen = lazy(() => import('../screen/Screen'))
type View = 'mc' | 'phone' | 'screen'
const WIDE = '(min-width: 1100px)'
/** transform 令入面嘅 position: fixed 跟住個框，三個畫面先可以並排。 */
const Frame = ({ children, className = '' }: { children: ReactNode; className?: string }) => (
  <div className={`relative overflow-hidden border border-line rounded-card ${className}`} style={{ transform: 'translateZ(0)' }}><div className="h-full overflow-y-auto">{children}</div></div>
)

export default function Full({ back, again }: { back: () => void; again: () => void }) {
  const { root, state } = useStore()
  const now = useNow(300)
  const [view, setView] = useState<View>('mc'), [wide, setWide] = useState(() => matchMedia(WIDE).matches)
  useEffect(() => { const m = matchMedia(WIDE), f = () => setWide(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [])
  const x = root.reaction, q = root.quiz, h = root.hunt, sp = root.spy, ph = root.photo, rid = state.sealedRound ?? '', bidding = root.sealed?.[rid]?.status === 'bidding'
  const it = root.itemDrop
  useEffect(() => (it ? botItems() : undefined), [it?.run])
  const n = phaseChoice(state.phase) ?? 0, c = root.choices?.[`c${n}`], picking = !!n && choiceStatus(c, now) === 'open'
  useEffect(() => (state.rulesOpen ? botReady() : undefined), [state.rulesOpen, state.gameId])
  useEffect(() => (x ? botReact() : undefined), [x?.startedAt])
  useEffect(() => { if (q) botSound() }, [q?.run])
  useEffect(() => (q?.startAt ? botAnswer() : undefined), [q?.startAt])
  useEffect(() => (h ? botHunt() : undefined), [h?.run])
  useEffect(() => { if (sp) botSpySound() }, [sp?.run])
  useEffect(() => (sp?.endsAt ? botVote() : undefined), [sp?.key, sp?.endsAt])
  useEffect(() => (picking ? botPick(n) : undefined), [n, picking])
  useEffect(() => (bidding ? botBid() : undefined), [rid, bidding])
  // 手機上：MC 撳開始而你要即刻玩，就自動轉去玩家畫面
  const cue = [state.rulesOpen && `r${state.gameId}`, x?.startedAt, q?.run, q?.startAt, h?.run, it?.run, sp && `s${sp.run}${sp.key}`, sp?.startAt, ph?.startAt, picking && `c${n}`, bidding && rid].filter(Boolean).join()
  const last = useRef(cue)
  useEffect(() => { if (cue.length && cue !== last.current && cue.length >= last.current.length) { setView('phone'); scrollTo(0, 0) } last.current = cue }, [cue])

  const me = root.players?.[ME]
  const phone = me ? <div className="mx-auto max-w-md min-h-dvh flex flex-col pb-24"><Room pid={ME} p={me} extra={h && huntStatus(root, now) === 'live' ? (go) => <Cards go={go} /> : undefined} /></div>
    : <p className="p-10 text-center text-ink2">你個角色已經刪走咗。撳「重新開始」。</p>
  const screen = <Suspense fallback={null}><Screen /></Suspense>
  const tools = <><button className="btn px-3 text-sm" onClick={back}>離開</button><button className="btn px-3 text-sm" onClick={again}>重新開始</button></>

  if (wide) return (
    <div className="h-dvh p-3 grid gap-3" style={{ gridTemplateColumns: '390px minmax(0, 1fr)', gridTemplateRows: 'auto minmax(0, 1fr)' }}>
      <AutoSettle />
      <div className="col-span-2 flex items-center gap-3"><p className="font-serif text-lg mr-auto">全流程彩排 <span className="text-sm text-ink2 ml-2">左：你部手機 · 右上：大螢幕 · 右下：MC 控制台</span></p>{tools}</div>
      <Frame>{phone}</Frame>
      <div className="min-w-0 min-h-0 grid gap-3" style={{ gridTemplateRows: 'auto minmax(0, 1fr)' }}><Mini>{screen}</Mini><Frame><Panel /></Frame></div>
    </div>)
  const TABS: [View, string][] = [['mc', 'MC'], ['phone', '玩家手機'], ['screen', '大螢幕']]
  return (
    <>
      <AutoSettle />
      {view === 'mc' ? <div className="pb-20"><Panel /></div> : view === 'phone' ? phone : screen}
      <div className="fixed z-20 inset-x-0 bottom-0 bg-bg border-t border-line p-2 pb-[max(8px,env(safe-area-inset-bottom))]"><div className="mx-auto max-w-md grid grid-cols-[1fr_1.3fr_1fr_auto] gap-2 text-sm">
        {TABS.map(([v, t]) => <button key={v} aria-pressed={view === v} className={`btn px-1 ${view === v ? 'btn-on' : ''}`} onClick={() => { setView(v); scrollTo(0, 0) }}>{t}</button>)}
        <button className="btn px-3 text-ink2" onClick={back}>離開</button></div></div>
    </>
  )
}
/** 大螢幕用 vw / vh 排版，所以成個縮細，唔係改闊度。 */
function Mini({ children }: { children: ReactNode }) {
  const [w, setW] = useState(0), [win, setWin] = useState({ w: innerWidth, h: innerHeight }), box = useRef<HTMLDivElement>(null)
  useEffect(() => { const f = () => { setWin({ w: innerWidth, h: innerHeight }); setW(box.current?.clientWidth ?? 0) }; f(); addEventListener('resize', f); return () => removeEventListener('resize', f) }, [])
  const k = Math.min(w / win.w, (win.h * 0.42) / win.h)
  return <div ref={box} className="relative overflow-hidden border border-line rounded-card" style={{ height: win.h * k }}><div style={{ width: win.w, height: win.h, transform: `translateX(${(w - win.w * k) / 2}px) scale(${k})`, transformOrigin: '0 0' }}>{children}</div></div>
}
