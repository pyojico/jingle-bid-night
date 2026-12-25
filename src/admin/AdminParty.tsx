/** 誰是臥底音樂版、影相任務嘅 MC 控制，同埋佢哋嘅題目。 */
import { useEffect, useRef, useState } from 'react'
import { PHOTO_PROMPTS, SPY_SAMPLES } from '../lib/defaults'
import { loadTopics, searchSongs, toSong, type Hit } from '../lib/itunes'
import { photoBoard, photoPhase, promptList, roman, sortedTopics, spyBoard, spyPhase, spyTally, spyVoters } from '../lib/logic'
import { api, useNow, useStore } from '../lib/store'
import type { Song } from '../lib/types'
import { secsLeft } from '../lib/ui'
import { Card, useAdmin } from './Admin'
import { PlayerGrid } from './AdminCore'

const Board = ({ rows }: { rows: { pid: string; p: { name: string }; score: number; rank: number }[] }) => (
  <ul className="divide-y divide-line text-sm">{rows.map((b) => <li key={b.pid} className="flex gap-2 py-1.5"><span className="w-8 font-serif text-goldhi">{roman(b.rank)}</span><span className="flex-1 truncate">{b.p.name}</span><span className="font-serif text-goldhi">{b.score} 分</span></li>)}</ul>
)

export function SpyPanel() {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const s = root.spy && root.spy.gameId === (state.gameId ?? null) ? root.spy : undefined, ph = s ? spyPhase(root, now) : 'none'
  const topics = sortedTopics(root), used = Object.values(s?.rounds ?? {}).map((r) => r.topicId)
  const [pick, setPick] = useState<string | null>(null)
  const topic = topics.find(([id]) => id === pick)?.[0] ?? topics.find(([id]) => !used.includes(id))?.[0] ?? topics[0]?.[0]
  const nm = (p?: string) => root.players?.[p ?? '']?.name ?? '?'
  if (!s) return (
    <Card title="誰是臥底音樂版"><p className="text-sm text-ink2">{topics.length ? `有 ${topics.length} 條題目。開場會隨機分兩批，人人跳一次。` : '未有題目，去「更多 → 臥底歌單」加。'}</p>
      <button className="btn-gold w-full" disabled={busy || !topics.length} onClick={() => run(() => { setPick(null); return api.openSpy() })}>開場，分組</button></Card>)
  const rd = s.rounds[s.key], dancers = Object.keys(rd.dancers ?? {}), quiet = dancers.filter((p) => !s.sound?.[p]), voters = spyVoters(root, s.key), wait = voters.filter((p) => !s.votes?.[s.key]?.[p]), total = Object.keys(s.rounds).length, t = spyTally(root, s.key)
  return (
    <Card title={`第 ${s.round} / ${total} 輪`} right={rd.topic && ph !== 'lobby' ? <span className="text-sm text-ink2 truncate">{rd.topic}</span> : undefined}>
      <p className="text-sm">跳舞：{dancers.map(nm).join('、')}</p>
      {ph === 'lobby' && <>
        <p className="text-sm text-ink2">已測試聲音 {dancers.length - quiet.length} / {dancers.length}{quiet.length > 0 && `，等緊：${quiet.map(nm).join('、')}`}</p>
        <div className="space-y-2"><p className="text-sm text-ink2">揀題目</p>{topics.map(([id, x]) => <button key={id} aria-pressed={id === topic} onClick={() => setPick(id)} className={`btn w-full py-2 text-left ${id === topic ? 'btn-on' : ''}`}><span className="block">{x.name}{used.includes(id) && <span className="text-xs text-ink3 ml-2">用過</span>}</span><span className="block text-xs text-ink2 truncate">{x.a.title} / {x.b.title}</span></button>)}</div>
        <button className="btn-gold w-full" disabled={busy || !topic} onClick={() => run(async () => { await api.startSpy(topic!); setPick(null) })}>派歌，倒數開始</button>
        {s.round === 1 && <button className="btn w-full text-sm" disabled={busy} onClick={() => run(() => api.openSpy())}>重新分組</button>}</>}
      {(ph === 'ready' || ph === 'dance' || ph === 'vote') && <p className="text-center font-serif text-4xl text-goldhi">{secsLeft(ph === 'ready' ? s.startAt : ph === 'dance' ? s.endsAt : s.voteEndsAt, now)}</p>}
      {ph === 'dance' && <button className="btn w-full" disabled={busy} onClick={() => run(() => api.stopDance())}>停歌，即刻投票</button>}
      {ph === 'vote' && <><p className="text-sm">已投 {voters.length - wait.length} / {voters.length}{wait.length > 0 && `，等緊：${wait.map(nm).join('、')}`}</p><button className="btn w-full" disabled={busy} onClick={() => run(() => api.closeVote())}>即刻揭曉</button></>}
      {ph === 'reveal' && <><p className="font-serif text-xl">臥底：<span className="text-goldhi">{nm(t.spy)}</span>，{t.caught ? '捉到' : '走甩'}</p><p className="text-sm text-ink2">大隊 {rd.a?.title} · 臥底 {rd.b?.title}</p>
        {s.round < total && <button className="btn-gold w-full" disabled={busy} onClick={() => run(() => api.spyRound(s.round + 1))}>第 {s.round + 1} 輪</button>}</>}
      {ph !== 'lobby' && <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('重玩今輪？今輪投票會清走，可以轉題目。', () => api.spyRound(s.round))}>重玩今輪</button>}
      {(ph === 'reveal' || s.round > 1) && <Board rows={spyBoard(root, now)} />}
      <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('收場？兩輪分數都會清走。', () => api.closeSpy())}>收場</button>
    </Card>
  )
}

export function PhotoPanel() {
  const { root, state } = useStore()
  const { run, busy, ask } = useAdmin()
  const now = useNow()
  const x = root.photo && root.photo.gameId === (state.gameId ?? null) ? root.photo : undefined, ph = x ? photoPhase(root, now) : 'none'
  const list = promptList(root.photoPrompts ?? PHOTO_PROMPTS)
  const [limit, setLimit] = useState(60)
  const lim = Math.min(300, Math.max(10, limit || 60))
  if (!x) return (
    <Card title="影相任務"><ol className="text-sm text-ink2 list-decimal pl-5 space-y-1">{list.map((p, i) => <li key={i}>{p}</li>)}</ol>
      <label className="text-sm text-ink2 flex items-center gap-2">每題秒數<input className="field !w-24" type="number" min={10} max={300} value={limit} onChange={(e) => setLimit(+e.target.value || 0)} onBlur={() => setLimit(lim)} /></label>
      <button className="btn-gold w-full" disabled={busy || !list.length} onClick={() => run(() => api.openPhoto(list, lim))}>{list.length ? `開場（${list.length} 題）` : '未有題目，去「更多 → 影相題目」加'}</button></Card>)
  const w = x.wins?.[x.key] ?? {}, order = Object.keys(w).sort((a, b) => w[a] - w[b])
  const tap = (p: string) => run(() => api.markPhoto(x.key, order.includes(p) ? order.filter((q) => q !== p) : [...order, p]))
  return (
    <Card title={x.idx ? `第 ${x.idx} / ${x.total} 題` : '準備出題'} right={ph === 'open' || ph === 'ready' ? <span className="font-serif text-2xl text-goldhi">{secsLeft(ph === 'ready' ? x.startAt : x.endsAt, now)}</span> : undefined}>
      {x.idx > 0 && <p className="font-serif text-xl">{x.prompts[x.key]}</p>}
      {(ph === 'open' || ph === 'over') && <><p className="text-sm text-ink2">睇住 WhatsApp group，按次序撳頭 3 個啱嘅；再撳就取消。</p><PlayerGrid sel={order} onTap={tap} mark={(p) => (w[p] ? roman(w[p]) : undefined)} /></>}
      {ph === 'open' && <button className="btn w-full" disabled={busy} onClick={() => run(() => api.stopPhoto())}>即刻截止</button>}
      {(ph === 'lobby' || ph === 'over') && x.idx < x.total && <button className="btn-gold w-full" disabled={busy} onClick={() => (x.idx && !order.length ? ask('今題未撳得主，照出下一題？', () => api.nextPhoto()) : run(() => api.nextPhoto()))}>出第 {x.idx + 1} 題</button>}
      {x.idx > 0 && ph === 'over' && <Board rows={photoBoard(root)} />}
      <button className="btn w-full text-sm" disabled={busy} onClick={() => ask('收場？分數會清走。', () => api.closePhoto())}>收場</button>
    </Card>
  )
}

export function SpyTopics() {
  const { root } = useStore()
  const { run, busy, ask, say } = useAdmin()
  const list = sortedTopics(root), missing = SPY_SAMPLES.filter(([n]) => !list.some(([, t]) => t.name === n))
  const [name, setName] = useState(''), [a, setA] = useState<Song | null>(null), [b, setB] = useState<Song | null>(null), [term, setTerm] = useState(''), [hits, setHits] = useState<Hit[] | null>(null), [wait, setWait] = useState(false)
  const el = useRef<HTMLAudioElement | null>(null), [on, setOn] = useState('')
  const stop = () => { el.current?.pause(); setOn('') }
  useEffect(() => () => { el.current?.pause() }, [])
  const listen = (url: string) => {
    if (on === url) return stop()
    el.current ??= new Audio(); el.current.src = url; el.current.onended = () => setOn(''); setOn(url)
    el.current.play().catch(() => { setOn(''); say('播唔到試聽', true) })
  }
  const play = (s: Song) => <button type="button" className={`btn px-3 shrink-0 ${on === s.url ? 'btn-on' : ''}`} aria-label={`試聽 ${s.title}`} onClick={() => listen(s.url)}>{on === s.url ? '■' : '▶\uFE0E'}</button>
  const search = async () => { if (!term.trim() || wait) return; setWait(true); stop(); try { setHits(await searchSongs(term.trim())) } catch (e: any) { say(e.message, true) } finally { setWait(false) } }
  const samples = () => run(async () => {
    const got = await loadTopics(missing)
    if (!got.length) throw new Error('iTunes 搵唔到歌，等一分鐘再試')
    await api.addTopics(got); say(got.length < missing.length ? `加咗 ${got.length} 條，有 ${missing.length - got.length} 條搵唔到，等陣再撳` : `加咗 ${got.length} 條`)
  })
  return (
    <>
      <Card title={`臥底歌單 ${list.length} 條`}>
        <p className="text-sm text-ink2">一條題目兩首歌，開始嗰下先抽邊首係臥底歌。兩輪最少要 2 條；節奏相近先難捉。</p>
        {missing.length > 0 && <button className="btn w-full" disabled={busy} onClick={samples}>{busy ? '搵緊歌…' : `加入 ${missing.length} 條樣本`}</button>}
        <ul className="divide-y divide-line">{list.map(([id, t]) => <li key={id} className="py-3 space-y-2"><div className="flex items-center gap-2"><span className="flex-1 font-serif">{t.name}</span><button className="btn text-sm" disabled={busy} onClick={() => ask(`刪除「${t.name}」？`, () => api.deleteTopic(id))}>刪除</button></div>
          {[t.a, t.b].map((s) => <div key={s.trackId} className="flex items-center gap-3">{play(s)}<span className="min-w-0 text-sm"><span className="block truncate">{s.title}</span><span className="block truncate text-xs text-ink2">{s.artist}</span></span></div>)}</li>)}</ul>
      </Card>
      <Card title="自己加題目">
        <input className="field" aria-label="題目名" placeholder="題目名，例如：聖誕金曲" value={name} onChange={(e) => setName(e.target.value)} />
        {([['歌 A', a, setA], ['歌 B', b, setB]] as const).map(([l, s, set]) => <p key={l} className="flex items-center gap-3 text-sm min-h-[44px]"><span className="text-goldhi shrink-0">{l}</span><span className="flex-1 min-w-0 truncate">{s ? `${s.title} · ${s.artist}` : <span className="text-ink3">喺下面搜尋再揀</span>}</span>{s && <button className="btn text-sm" onClick={() => set(null)}>清除</button>}</p>)}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); search() }}><input className="field" aria-label="搜歌" placeholder="歌名或者歌手" value={term} onChange={(e) => setTerm(e.target.value)} /><button className="btn shrink-0" disabled={wait || !term.trim()}>{wait ? '搜緊…' : '搜尋'}</button></form>
        {hits && (hits.length ? <ul className="divide-y divide-line max-h-[45vh] overflow-y-auto">{hits.map((h) => <li key={h.trackId} className="flex items-center gap-2 py-2">{play(h)}<span className="flex-1 min-w-0"><span className="block truncate">{h.title}</span><span className="block truncate text-xs text-ink2">{h.artist}</span></span><button className="btn px-3 text-sm" onClick={() => setA(toSong(h))}>A</button><button className="btn px-3 text-sm" onClick={() => setB(toSong(h))}>B</button></li>)}</ul> : <p className="text-ink3">搵唔到有試聽嘅歌</p>)}
        <button className="btn-gold w-full" disabled={busy || !name.trim() || !a || !b || a.trackId === b.trackId} onClick={() => run(async () => { await api.addTopics([{ name: name.trim(), a: a!, b: b! }]); setName(''); setA(null); setB(null) }, '加咗')}>加入歌單</button>
      </Card>
    </>
  )
}
export function PhotoPrompts() {
  const { root } = useStore()
  const { run, busy } = useAdmin()
  const [t, setT] = useState(root.photoPrompts ?? PHOTO_PROMPTS)
  return <Card title={`影相題目 ${promptList(t).length} 條`}><p className="text-sm text-ink2">一行一條，順次序出題。改完要儲存；已經開場嗰局唔受影響。</p>
    <textarea className="field py-2 leading-loose" aria-label="影相題目" rows={10} value={t} onChange={(e) => setT(e.target.value)} />
    <button className="btn-gold w-full" disabled={busy || !promptList(t).length} onClick={() => run(() => api.savePrompts(promptList(t).join('\n')), '已儲存')}>儲存</button></Card>
}
