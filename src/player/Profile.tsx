import { useState } from 'react'
import { choiceText } from '../lib/defaults'
import { giftOf, wonGift } from '../lib/logic'
import { useStore } from '../lib/store'
import type { Player } from '../lib/types'
import { FRAMES, STICKERS, THEMES } from '../lib/cards'
import { Avatar, Divider } from '../lib/ui'
import { RankList } from './Extra'

export default function Profile({ pid, p, now, onClose, toLook }: { pid: string; p: Player; now: number; onClose: () => void; toLook: () => void }) {
  const { root, state, config } = useStore()
  const [peek, setPeek] = useState(false)
  const gift = giftOf(root, pid), won = wonGift(root, pid)
  const H = ({ children }: { children: string }) => <h3 className="font-serif text-goldhi mb-3">{children}</h3>
  return (
    <div className="space-y-7 a-fade">
      <button className="btn" onClick={onClose}>← 返去</button>
      <section><H>裝扮</H><div className="card p-4 pl-6 flex items-center gap-6"><Avatar p={p} size={52} /><p className="flex-1 text-sm text-ink2">{FRAMES[p.frame ?? 'none']?.name ?? '無'}邊框<br />{p.theme ? `${THEMES[p.theme]?.name}主題` : '冇主題'}{p.sticker ? `、${STICKERS[p.sticker]}` : ''}</p><button className="btn" onClick={toLook}>改裝扮</button></div></section>
      {gift && <section><H>我送嘅禮物</H>
        <div className="card p-5 text-center space-y-3">
          <p className="font-serif text-4xl text-goldhi">#{gift[0]}</p>
          <p className="font-serif text-xl">{gift[1].adjectives.map((a, i) => <span key={i}>{i > 0 && ' · '}{i === gift[1].catalogIdx || peek ? a : '＊＊'}</span>)}</p>
          <button className="btn select-none" style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none', touchAction: 'none' }}
            onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setPeek(true) }} onPointerUp={() => setPeek(false)} onPointerCancel={() => setPeek(false)} onLostPointerCapture={() => setPeek(false)}
            onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && setPeek(true)} onKeyUp={() => setPeek(false)} onBlur={() => setPeek(false)}
            onContextMenu={(e) => e.preventDefault()}>撳住睇晒 3 個</button>
        </div></section>}
      {won && now >= (won[1].soldAt ?? 0) && <section><H>我投得</H><p className="card p-4 font-serif text-xl">#{won[0]} <span className="text-ink2">◈ {won[1].price}</span></p></section>}
      <section><H>2 選 1</H><ul className="card divide-y divide-line">
        {[1, 2, 3].map((n) => {
          const c = root.choices?.[`c${n}`], r = c?.result, done = r && now >= (r.flips?.[pid] ?? 0), o = (done ? r.options?.[pid] : undefined) ?? c?.picks?.[pid]?.option, v = r?.payouts?.[pid] ?? 0
          return <li key={n} className="flex justify-between p-3"><span className="text-ink2">#{n}</span><span>{o ? choiceText(n, config.choice2Threshold)[o].title : '—'}</span><span className="text-goldhi font-serif">{done ? `${v < 0 ? '−' : '+'}${Math.abs(v)}` : '未揭曉'}</span></li>
        })}</ul></section>
      {/* 暗拍期間唔顯示排名 */}
      {state.phase !== 'sealed' && <section><H>排行榜</H><RankList pid={pid} now={now} final={state.phase === 'card'} /></section>}
      <Divider className="pb-6" />
    </div>
  )
}
