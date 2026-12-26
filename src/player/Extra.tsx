/** 道具降臨、排行榜、個人卡片。 */
import { useState } from 'react'
import { CARDS, itemCount, ITEM_MAX, itemPhase, themeBg } from '../lib/cards'
import { choiceText } from '../lib/defaults'
import { earned, gamesOf, giftOf, ranking, roman, wonGift } from '../lib/logic'
import { api, useStore } from '../lib/store'
import type { Player } from '../lib/types'
import { Avatar, Divider, Msg, secsLeft, Sticker, TeamTag, TIER_COLOR, useRun } from '../lib/ui'

export function ItemDropPage({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const d = root.itemDrop!, ph = itemPhase(root, now), mine = itemCount(root, pid), left = secsLeft(d.deadline, now)
  const { msg, setMsg } = useRun(), [wait, setWait] = useState<string[]>([])
  // 唔用 run：佢會鎖住第二下撳，搶卡要可以連撳
  const tap = (k: string) => { setWait((w) => [...w, k]); api.claimItem(pid, k).catch((e: Error) => setMsg({ text: /permission/i.test(e.message) ? '再撳一次' : e.message, bad: true })).finally(() => setWait((w) => w.filter((x) => x !== k))) }
  if (ph === 'ready') return <div className="my-auto text-center space-y-6"><p className="en text-xs text-gold">Item Drop</p><h2 className="font-serif text-3xl">突發！道具降臨</h2><p className="a-pop font-serif text-goldhi" key={secsLeft(d.startAt, now)} style={{ fontSize: 112, lineHeight: 1 }}>{secsLeft(d.startAt, now)}</p><p className="text-ink2">撳邊張就攞邊張，每人最多 {ITEM_MAX} 張</p></div>
  const got = Object.values(d.slots).filter((s) => s.pid === pid)
  if (ph === 'over') return <div className="my-auto text-center space-y-5"><p className="en text-xs text-gold">Item Drop</p><h2 className="font-serif text-3xl">{got.length ? `你執到 ${got.length} 張` : '今次冇執到'}</h2><Divider />
    {got.map((s, i) => <p key={i} className="font-serif text-xl" style={{ color: TIER_COLOR[CARDS[s.cardId].tier] }}>{CARDS[s.cardId].name}</p>)}{got.length > 0 && <p className="text-ink2">撳右上角嘅幣，入錢包睇同使用</p>}</div>
  return (
    <div className="my-auto space-y-4">
      <div className="flex items-end justify-between"><p className="font-serif text-xl">已攞 <span className="text-goldhi">{mine} / {ITEM_MAX}</span></p><p role="timer" className={`font-serif text-4xl tabular-nums ${left <= 5 ? 'text-redfg' : 'text-goldhi'}`}>{left}</p></div>
      <div className="grid grid-cols-5 gap-2">{Array.from({ length: Object.keys(d.slots).length }, (_, i) => { const k = `s${i}`, s = d.slots[k], me = s.pid === pid, c = CARDS[s.cardId]
        return <button key={k} aria-label={s.pid ? `第 ${i + 1} 張，已攞` : `第 ${i + 1} 張`} disabled={!!s.pid || mine >= ITEM_MAX || wait.includes(k)} onClick={() => tap(k)}
          className={`aspect-[3/4] rounded-card flex items-center justify-center text-center leading-tight disabled:opacity-100 ${s.pid ? (me ? 'a-flip bg-card' : 'opacity-60') : wait.includes(k) ? 'a-shuffle card' : mine >= ITEM_MAX ? 'card text-ink3' : 'card text-gold !border-gold'}`} style={me ? { border: `2px solid ${TIER_COLOR[c.tier]}` } : undefined}>
          {me ? <span className="font-serif text-sm px-1">{c.name}</span> : s.pid ? <Avatar p={root.players?.[s.pid]} size={30} dim /> : <span className="text-2xl">✦</span>}</button> })}</div>
      <p className="text-center text-ink2">{mine >= ITEM_MAX ? '(￣^￣)ゞ 攞夠 3 張！' : '快啲撳！'}</p><Msg msg={msg} />
    </div>)
}

/** 只顯示名次，唔顯示幣數。reveal = 由尾到頭逐個彈出。 */
export function RankList({ pid, now, reveal, final }: { pid: string; now: number; reveal?: boolean; final?: boolean }) {
  const { root } = useStore()
  const rows = ranking(root, now, final ? earned : undefined)
  return <ol className="card divide-y divide-line">{rows.map((x, i) => <li key={x.pid} className={`flex items-center gap-4 px-4 py-3 ${reveal ? 'a-fade' : ''} ${x.pid === pid ? 'btn-on' : ''}`} style={reveal ? { animationDelay: `${(rows.length - 1 - i) * 350}ms` } : undefined}>
    <span className="font-serif text-goldhi w-10 text-center">{roman(x.rank)}</span><Avatar p={x.p} size={32} dim={x.rank > 3} /><span className="font-serif text-lg truncate">{x.p.name}</span><TeamTag team={x.p.team} className="ml-auto text-xs px-2 py-0.5" /></li>)}</ol>
}
export function RankPage({ pid, now, title, reveal }: { pid: string; now: number; title: string; reveal?: boolean }) {
  const me = ranking(useStore().root, now).find((x) => x.pid === pid)
  return <div className="my-auto space-y-5"><div className="text-center space-y-2"><p className="en text-xs text-gold">Ranking</p><h2 className="font-serif text-3xl">{title}</h2><p className="text-ink2">你而家第 <span className="font-serif text-goldhi text-xl">{roman(me?.rank ?? 0)}</span> 名</p></div><RankList pid={pid} now={now} reveal={reveal} /></div>
}

export function PersonalCard({ pid, p, now }: { pid: string; p: Player; now: number }) {
  const { root, config } = useStore()
  const rank = ranking(root, now, earned).find((x) => x.pid === pid)?.rank ?? 0, w = wonGift(root, pid), g = giftOf(root, pid)
  const wins = gamesOf(root, 'individual').filter(([id]) => root.results?.[id]?.win?.[pid]).map(([id, x]) => `${x.name} ${roman(root.results![id].win![pid])}`)
  const awards = Object.values(root.awards ?? {}).filter((a) => a.openAt && now >= a.openAt && a.ids?.[pid]).map((a) => a.name)
  const picks = [1, 2, 3].map((n) => { const o = root.choices?.[`c${n}`]?.result?.options?.[pid]; return o ? choiceText(n, config.choice2Threshold)[o].title : null }).filter(Boolean)
  const row = (k: string, v?: string | false | null) => v && <div className="flex gap-4 py-3"><dt className="text-ink2 w-20 shrink-0 text-sm pt-0.5">{k}</dt><dd className="flex-1">{v}</dd></div>
  return (
    <div className="my-auto a-fade relative overflow-hidden rounded-card border border-gold p-6 space-y-6 bg-card" style={themeBg(p)}>
      <Sticker id={p.sticker} className="absolute -right-3 -top-2 w-32 h-32 opacity-40" />
      <p className="en text-xs text-gold">Jingle Bid Night</p>
      <div className="flex items-center gap-6 pl-3"><Avatar p={p} size={72} /><div className="min-w-0"><p className="font-serif text-3xl truncate">{p.name}</p><TeamTag team={p.team} /></div></div>
      <div className="text-center"><p className="text-ink2 text-sm">全場排名</p><p className="font-serif text-goldhi leading-none" style={{ fontSize: 84 }}>{roman(rank)}</p></div><Divider />
      <dl className="divide-y divide-line">
        {row('個人賽', wins.join('、'))}{row('獎項', awards.join('、'))}{row('2 選 1', picks.join('、'))}
        {row('我投得', w && now >= (w[1].soldAt ?? 0) && `#${w[0]} ${w[1].adjectives.join(' · ')}${w[1].unwrapped ? `，${root.players?.[w[1].ownerPid]?.name ?? '?'} 送` : ''}`)}
        {row('我送出', !!g && `#${g[0]} ${g[1].adjectives.join(' · ')}`)}</dl>
    </div>)
}
