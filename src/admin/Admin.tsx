import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { PHASES, phaseInfo } from '../lib/defaults'
import { itemPhase } from '../lib/cards'
import { choiceStatus, gameDone, gamesOf, huntStatus, quizPhase } from '../lib/logic'
import { api, sandbox, serverNow, useNow, useStore, useWakeLock } from '../lib/store'
import { Msg, Sheet, useRun } from '../lib/ui'
import { Auction, Choices, Sealed, Unwrap } from './AdminBids'
import { Bank, CardSettings, PendingUses } from './AdminCards'
import { Flow, Players, Settings } from './AdminCore'
import { HuntPanel } from './AdminGames'
import { PhotoPrompts, SpyTopics } from './AdminParty'
import { Backup, QuestionBank, Words } from './AdminQuiz'
import McGate from './McGate'
import { Now } from './Now'
import { useAutoCash } from '../player/Games'

interface Ctx { run: (f: () => unknown, ok?: string) => Promise<boolean>; busy: boolean; ask: (text: string, f: () => unknown, ok?: string) => void; say: (t: string, bad?: boolean) => void }
export const C = createContext<Ctx>(null as any)
export const useAdmin = () => useContext(C)
export const Card = ({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) => (
  <section className="card p-4 space-y-3">{title && <div className="flex items-center justify-between gap-2"><h2 className="font-serif text-lg text-goldhi">{title}</h2>{right}</div>}{children}</section>
)

const TABS = [['now', '而家'], ['wallet', '銀行'], ['players', '玩家'], ['more', '更多']] as const
type Tab = (typeof TABS)[number][0]
type More = 'flow' | 'bank' | 'spy' | 'photo' | 'qr' | 'auction' | 'choice' | 'sealed' | 'unwrap' | 'settings' | 'cards' | 'words' | 'json'
const MORE: { title: string; items: [More, string, string][] }[] = [
  { title: '派對前準備', items: [['bank', '題庫', '文字、圖片同試聽題'], ['spy', '臥底歌單', '每條題目兩首歌'], ['photo', '影相題目', '一行一條'], ['words', '詞語題庫', '形聲形色、記憶畫畫'], ['json', '題庫匯入匯出', 'JSON 檔'], ['qr', '獎金賽 QR', '生成、列印、對照表'], ['flow', '環節同 game', '跳環節、改名、改規則'], ['cards', '特權卡設定', '價錢、數量、跌落表'], ['settings', '設定同備份', '玩家數、重置、匯出']] },
  { title: '翻查同補救', items: [['choice', '2 選 1', '睇結果、撤回揭曉'], ['auction', '明拍', '成交列表、取消成交'], ['sealed', '暗拍', '成交列表、手動派'], ['unwrap', '拆禮物', '邊份未揭']] },
]

export default function Admin() {
  return <McGate><Panel /></McGate>
}

export function Panel() {
  const { root, state } = useStore()
  const { run, busy, msg, setMsg } = useRun()
  const [tab, setTab] = useState<Tab>('now'), [more, setMore] = useState<More | null>(null)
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
  const left = state.phase === 'individual' || state.phase === 'team' ? gamesOf(root, state.phase).filter(([id]) => !gameDone(root, id, now)).length : 0
  const unsold = state.phase === 'sealed' ? Object.values(root.gifts ?? {}).filter((g) => g.status !== 'sold').length : 0
  const drop = state.phase === 'bonus' && huntStatus(root, now) !== 'over' ? '獎金賽未玩完' : state.phase === 'item_drop' && itemPhase(root, now) !== 'over' ? '道具降臨未完' : ''
  const warn = pending || drop || (left ? `仲有 ${left} 個 game 未有結果` : unsold ? `仲有 ${unsold} 份禮物未拍出` : '')
  const step = (d: 1 | -1) => {
    const go = async () => { await api.stepPhase(d); setTab('now'); scrollTo(0, 0) }, to = PHASES[i + d]?.name
    if (d < 0) setAsk({ text: `返去「${to}」？`, f: go }); else if (warn) setAsk({ text: `${warn}，照去「${to}」？`, f: go }); else run(go)
  }
  return (
    <C.Provider value={{ run, busy, ask: (text, f, ok) => setAsk({ text, f, ok }), say: (text, bad = false) => setMsg({ text, bad }) }}>
      <AutoSettle />
      <header className="sticky top-0 z-30 bg-bg border-b border-line">
        <div className="mx-auto max-w-4xl px-3 pt-3 flex items-center gap-2">
          <button className="btn shrink-0" disabled={i <= 0 || busy} onClick={() => step(-1)}>‹ 上環節</button>
          <div className="flex-1 min-w-0 text-center"><p className="font-serif text-lg truncate">{i + 1}. {phaseInfo(state.phase).name}</p><p className="text-xs text-ink2 truncate">{(state.phase === 'individual' || state.phase === 'team') && game ? game.name : phaseInfo(state.phase).sub}</p></div>
          <button className="btn btn-on shrink-0" disabled={i >= PHASES.length - 1 || busy} onClick={() => step(1)}>下環節 ›</button>
        </div>
        <nav className="mx-auto max-w-4xl grid grid-cols-4 px-2 pt-2">
          {TABS.map(([id, name]) => <button key={id} aria-current={tab === id} onClick={() => { setTab(id); setMore(null) }} className={`min-h-[44px] border-b-2 ${tab === id ? 'border-gold text-goldhi' : 'border-transparent text-ink2'}`}>{name}</button>)}
        </nav>
      </header>
      {reqs.map(([pid]) => (
        <div key={pid} role="alert" className="bg-redbg text-redfg px-4 py-3 flex items-center justify-center gap-3 flex-wrap">
          <span>「{root.players![pid].name}」想用新裝置登入</span>
          <button className="btn border-redfg text-redfg" disabled={busy} onClick={() => run(() => api.approveDevice(pid), '已批准')}>批准</button>
          <button className="btn text-redfg" disabled={busy} onClick={() => run(() => api.cancelRequest(pid))}>拒絕</button>
        </div>))}
      <PendingUses />
      <main className="mx-auto max-w-4xl p-3 pb-24 space-y-3">
        {tab === 'now' ? <Now toPlayers={() => setTab('players')} /> : tab === 'wallet' ? <Bank /> : tab === 'players' ? <Players />
          : more ? <><button className="btn" onClick={() => setMore(null)}>‹ 更多</button>{{ flow: <Flow />, bank: <QuestionBank />, spy: <SpyTopics />, photo: <PhotoPrompts />, words: <Words />, json: <Backup />, cards: <CardSettings />, qr: <HuntPanel part="qr" />, auction: <Auction />, choice: <Choices />, sealed: <Sealed />, unwrap: <Unwrap />, settings: <Settings /> }[more]}</>
          : <>{MORE.map((m) => <Card key={m.title} title={m.title}><ul className="divide-y divide-line">{m.items.map(([id, name, sub]) => <li key={id}><button className="w-full min-h-[56px] py-2 flex items-center justify-between gap-3 text-left" onClick={() => { setMore(id); scrollTo(0, 0) }}><span><span className="block">{name}</span><span className="block text-xs text-ink2">{sub}</span></span><span className="text-ink3">›</span></button></li>)}</ul></Card>)}
            {!sandbox && <a href="/test" target="_blank" rel="noreferrer" className="btn w-full flex items-center justify-center">試玩同全流程彩排 ↗</a>}</>}
      </main>
      {ask && <Sheet onClose={() => setAsk(null)}><div className="space-y-5 text-center"><p className="font-serif text-xl whitespace-pre-line">{ask.text}</p>
        <button className="btn-gold w-full" onClick={() => { const a = ask; setAsk(null); run(a.f, a.ok) }}>確認</button><button className="btn w-full" onClick={() => setAsk(null)}>取消</button></div></Sheet>}
      <Msg msg={msg} />
    </C.Provider>
  )
}

/** 暗拍倒數完自動判定。喺邊個分頁都會行；重複觸發由 database rules 擋。 */
export function AutoSettle() {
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
  // 每題完咗抽一次跌落
  const q = root.quiz, qk = q?.key ?? '', reveal = !!q?.idx && connected && !q.drops?.[qk] && quizPhase(root, now) === 'reveal'
  useEffect(() => { if (reveal) api.quizDrop(qk).catch(() => {}) }, [reveal, qk])
  // 道具降臨：有人攞咗卡但部手機斷咗線，3 秒後幫佢入背包
  const late = Object.entries(root.itemDrop?.slots ?? {}).filter(([, s]) => s.pid && !s.given && now > (s.at ?? 0) + 3000).map(([k]) => k).join()
  useEffect(() => { if (late && connected) late.split(',').forEach((k) => { api.creditItem(k).catch(() => {}) }) }, [late, connected])
  return null
}
