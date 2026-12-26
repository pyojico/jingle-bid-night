/** 誰是臥底音樂版、影相任務、團隊賽規則／待機。 */
import { useEffect, useState } from 'react'
import { paidOf, prize } from '../lib/cards'
import { TEAM_INFO } from '../lib/defaults'
import { gamesOf, photoBoard, photoPhase, roman, sortedPlayers, spyBoard, spyPhase, spyTally } from '../lib/logic'
import { isUnlocked, testSound, useTimedAudio } from '../lib/sound'
import { api, serverNow, useStore } from '../lib/store'
import { Avatar, Divider, Msg, secsLeft, TeamTag, useRun } from '../lib/ui'

const Left = ({ n }: { n: number }) => <p role="timer" className={`font-serif text-6xl tabular-nums ${n <= 5 ? 'text-redfg' : 'text-goldhi'}`}>{n}</p>

export function SpyPage({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const s = root.spy!, ph = spyPhase(root, now), rd = s.rounds[s.key], dancer = !!rd.dancers?.[pid], mine = s.votes?.[s.key]?.[pid]
  const { run, busy, msg, setMsg } = useRun()
  const [pick, setPick] = useState<string | null>(null)
  useEffect(() => setPick(null), [s.key, s.startAt])
  const song = dancer ? (rd.spy === pid ? rd.b : rd.a) : undefined
  const { blocked, resume } = useTimedAudio(song?.url ?? '', (ph === 'ready' || ph === 'dance') && !!song, s.startAt ?? 0)
  const head = <p className="en text-xs text-gold">Round {roman(s.round)} / {roman(Object.keys(s.rounds).length)}</p>
  const dancers = sortedPlayers(root).filter(([p]) => rd.dancers?.[p])
  const nm = (p?: string) => root.players?.[p ?? '']?.name ?? '?'

  if (ph === 'lobby') {
    const ok = s.sound?.[pid] && isUnlocked()
    return (
      <div className="my-auto text-center space-y-6">{head}
        <h2 className="font-serif text-4xl">{dancer ? '今輪你跳' : '今輪你捉臥底'}</h2>
        <p className="text-ink2">{dancer ? <>戴耳機，跟住你聽到首歌跳。<br />有一個人聽緊另一首歌，可能就係你。</> : <>睇住佢哋跳，搵出聽錯歌嗰個。<br />{s.round === 1 && '下一輪就到你跳。'}</>}</p><Divider />
        {/* 兩批人都喺度測試，第 2 輪就唔使再等 */}
        <button className={ok ? 'btn w-full' : 'btn-gold w-full !min-h-[64px] text-xl'} onClick={() => { testSound().then(() => api.soundSpy(pid)).catch(() => setMsg({ text: '播唔到聲，調大音量再試', bad: true })) }}>{ok ? '再試多次' : '戴耳機，測試聲音'}</button>
        <p className="text-sm text-ink2">{ok ? '(￣^￣)ゞ 聽到「叮叮」就得' : '一定要撳，否則 iPhone 播唔到歌。'}</p><Msg msg={msg} /></div>)
  }
  if (ph === 'ready') return <div className="my-auto text-center space-y-8">{head}<h2 className="font-serif text-3xl">{dancer ? '戴好耳機' : '睇住佢哋'}</h2><p key={secsLeft(s.startAt, now)} className="a-pop font-serif text-goldhi leading-none" style={{ fontSize: 128 }}>{secsLeft(s.startAt, now)}</p>{blocked && <button className="btn-gold w-full" onClick={resume}>◈ 撳一下開聲</button>}</div>
  if (ph === 'dance') return (
    <div className="my-auto text-center space-y-6">{head}<h2 className="font-serif text-4xl">{dancer ? '跳！' : '邊個唔同拍？'}</h2><Left n={secsLeft(s.endsAt, now)} />
      {dancer ? <>{blocked && <button className="btn-gold w-full" onClick={resume}>◈ 撳一下開聲</button>}<p className="text-ink2">唔好唱出聲，唔好俾人睇到部手機。</p></>
        : <div className="flex flex-wrap justify-center gap-4">{dancers.map(([p, x]) => <span key={p} className="flex flex-col items-center gap-1 text-sm"><Avatar p={x} size={52} />{x.name}</span>)}</div>}</div>)
  if (ph === 'vote') return dancer || mine ? (
    <div className="my-auto text-center space-y-6">{head}<h2 className="font-serif text-3xl">{dancer ? '停！等佢哋投票' : `你投咗 ${nm(mine!.pid)}`}</h2><Left n={secsLeft(s.voteEndsAt, now)} /><p className="text-ink2">{dancer ? '(・_・;) 唔好講自己聽咩歌' : '(￣^￣)ゞ 鎖定！'}</p></div>
  ) : (
    <div className="my-auto text-center space-y-5">{head}<div className="flex items-center justify-between"><h2 className="font-serif text-3xl">邊個係臥底？</h2><Left n={secsLeft(s.voteEndsAt, now)} /></div>
      <div className="space-y-3">{dancers.map(([p, x]) => <button key={p} aria-pressed={pick === p} onClick={() => setPick(p)} className={`card w-full min-h-[60px] px-4 flex items-center gap-4 text-left ${pick === p ? 'btn-on' : ''}`}><Avatar p={x} /><span className="font-serif text-xl">{x.name}</span></button>)}</div>
      <button className="btn-gold w-full" disabled={!pick || busy} onClick={() => run(() => api.voteSpy(s.key, pid, pick!, serverNow() - s.endsAt!))}>確認</button><Msg msg={msg} /></div>)
  const t = spyTally(root, s.key), me = spyBoard(root, now).find((b) => b.pid === pid)
  return (
    <div className="my-auto text-center space-y-5">{head}<p className="text-ink2">臥底係</p><h2 className="a-pop font-serif text-5xl text-goldhi">{t.spy === pid ? '你！' : nm(t.spy)}</h2><p className="text-xl">{t.caught ? '捉到！' : '走甩咗！'}</p><Divider />
      <p className="text-sm text-ink2">大隊：{rd.a?.title} · {rd.a?.artist}<br />臥底：{rd.b?.title} · {rd.b?.artist}</p>
      {me && <p className="font-serif text-2xl text-goldhi">{me.last ? `٩(◕‿◕)۶ +${me.last} 分` : '今輪 0 分'}<span className="block text-sm text-ink2 mt-2">總共 {me.score} 分</span></p>}</div>)
}

export function PhotoPage({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const x = root.photo!, ph = photoPhase(root, now), k = x.wins?.[x.key]?.[pid], me = photoBoard(root).find((b) => b.pid === pid)
  const head = <p className="en text-xs text-gold">Photo {roman(x.idx)} / {roman(x.total)}</p>
  if (ph === 'lobby') return <div className="my-auto text-center space-y-6"><p className="en text-xs text-gold">Get Ready</p><h2 className="font-serif text-3xl">開定相機同 WhatsApp</h2><Divider /><p className="text-ink2">{x.total} 條題目，每條 {x.limit} 秒。<br />影完即刻 send 去派對 group，最快頭 3 個有分。</p></div>
  if (ph === 'ready') return <div className="my-auto text-center space-y-8">{head}<h2 className="font-serif text-3xl">準備…</h2><p key={secsLeft(x.startAt, now)} className="a-pop font-serif text-goldhi leading-none" style={{ fontSize: 128 }}>{secsLeft(x.startAt, now)}</p></div>
  return (
    <div className="my-auto text-center space-y-6">{head}<h2 className="a-pop font-serif text-4xl leading-snug">{x.prompts[x.key]}</h2>
      {ph === 'open' ? <><Left n={secsLeft(x.endsAt, now)} /><p className="text-ink2">影完即刻 send 去 WhatsApp group</p></> : <p className="text-xl">時間到</p>}
      {k && <p className="a-pop font-serif text-2xl text-goldhi">٩(◕‿◕)۶ 第 {roman(k)} 名 +{4 - k} 分</p>}
      {ph === 'over' && <p className="text-ink2">總共 <span className="font-serif text-goldhi">{me?.score ?? 0}</span> 分</p>}</div>)
}

/** ruleText 每行「玩法：…」拆開標題同內容，MC 改咗字都跟到。 */
export const ruleRows = (t: string): [string, string][] => t.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => { const m = /^([^：:]{1,4})[：:]\s*(.+)$/.exec(l); return m ? [m[1], m[2]] : ['', l] })
/** 抽中自己：就算開緊個人檔案都彈出嚟。 */
export function DrawPop({ pid, now }: { pid: string; now: number }) {
  const { root, state } = useStore()
  const [seen, setSeen] = useState(0)
  const d = state.phase === 'team' && state.playing ? root.draws?.[state.gameId ?? '']?.[`r${state.roundNo}`] : undefined, team = d?.red === pid ? 'red' : d?.white === pid ? 'white' : null
  // 45 秒後唔再彈，費事重新整理網頁又見到舊嘢
  if (!d || !team || now < d.at || now > d.at + 45000 || seen === d.at) return null
  const vs = root.players?.[d[team === 'red' ? 'white' : 'red'] ?? '']?.name ?? '?'
  return (
    <button onClick={() => setSeen(d.at)} className={`a-fade fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 ${team === 'red' ? 'bg-redbg text-redfg' : 'bg-whitebg text-whitefg'}`}>
      <span className="en text-sm">Round {roman(state.roundNo)}</span><span className="a-pop font-serif font-semibold text-5xl">抽中你！</span><span className="font-serif text-2xl">對手：{vs}</span><span className="text-sm">出去準備，撳一下收埋</span></button>
  )
}
export function TeamPage({ pid, now }: { pid: string; now: number }) {
  const { root, state } = useStore()
  const id = state.gameId!, g = root.games![id], list = gamesOf(root, 'team'), team = root.players?.[pid]?.team, d = root.draws?.[id]?.[`r${state.roundNo}`], res = root.results?.[id], info = TEAM_INFO[id]
  const [open, setOpen] = useState(false)
  useEffect(() => setOpen(false), [id, state.playing])
  const head = <><p className="en text-xs text-gold">Team Battle {roman(list.findIndex(([x]) => x === id) + 1)} / {roman(list.length)}</p><h2 className="font-serif font-semibold text-4xl leading-tight">{g.name}</h2></>
  const rows = <dl className="text-left divide-y divide-line">{[...ruleRows(g.ruleText), ...(info ? [['出場', info.who], ['準備', info.prep]] : [])].map(([k, v], i) => <div key={i} className="flex gap-4 py-3"><dt className="font-serif text-goldhi w-12 shrink-0">{k}</dt><dd className="flex-1 leading-relaxed">{v}</dd></div>)}</dl>
  if (res?.ts) return (
    <div className="my-auto text-center space-y-6 a-fade" key={`${id}r`}>{head}<Divider />
      <p className="a-pop font-serif text-3xl">{res.team === 'tie' ? '打和' : res.team === team ? <span className="text-goldhi">你隊贏！+{paidOf(root, res.ids, pid) ?? prize(root, id, 1)}</span> : `${res.team === 'red' ? '紅' : '白'}隊贏`}</p>
      <p className="text-ink2">{res.team === 'tie' ? '今局冇派幣' : res.team === team ? '٩(◕‿◕)۶' : '下一局追返'}</p></div>)
  if (state.playing) return (
    <div className="my-auto text-center space-y-6 a-fade" key={`${id}p`}>{head}<p className="a-pop font-serif text-3xl text-goldhi">進行中</p>
      {g.rounds > 1 && <p className="text-ink2">第 {state.roundNo} / {g.rounds} 回合</p>}{d && (now < d.at ? <p className="a-shuffle text-2xl text-goldhi">抽緊…</p> : <p className="font-serif text-2xl flex items-center justify-center gap-3"><TeamTag team="red" />{root.players?.[d.red ?? '']?.name ?? '?'}<span className="text-ink3 text-base">對</span>{root.players?.[d.white ?? '']?.name ?? '?'}<TeamTag team="white" /></p>)}<Divider /><p className="text-xl flex items-center justify-center gap-2">為 <TeamTag team={team} className="text-base px-3 py-1" /> 隊打氣！</p>
      <button className="btn w-full" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? '收埋規則' : '◈ 睇規則'}</button>{open && rows}</div>)
  return (
    <div className="my-auto text-center space-y-5 a-fade" key={id}>{head}
      <p className="flex items-center justify-center gap-2 text-ink2">{team ? <>你係 <TeamTag team={team} className="text-base px-3 py-1" /> 隊 · 贏咗每人 +{prize(root, id, 1)}</> : '等 MC 分隊'}</p><Divider />{rows}
      <p className="text-ink2 text-sm">等 MC 叫開始</p></div>)
}
