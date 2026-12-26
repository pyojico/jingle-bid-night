import { useState } from 'react'
import { quizBoard, quizPhase, roman, sortedPlayers } from '../lib/logic'
import { isUnlocked, testSound, useQuizAudio } from '../lib/sound'
import { useStore } from '../lib/store'
import { Divider, secsLeft } from '../lib/ui'
import { LETTERS } from '../player/Quiz'
import { Av, En, T, vw } from './Screen'

export function QuizScreen({ now }: { now: number }) {
  const { root } = useStore()
  const q = root.quiz!, ph = quizPhase(root, now), item = q.items[q.key], here = q.where !== 'phone'
  const { blocked, resume } = useQuizAudio(here, now)
  const [, poke] = useState(0)
  const songs = Object.values(q.items).some((i) => i.type === 'song'), ans = q.answers?.[q.key] ?? {}, all = sortedPlayers(root)
  const sound = here && songs && (blocked || (ph === 'lobby' && !isUnlocked())) && (
    <button className="btn-gold fixed" style={{ right: vw(3), bottom: vw(3), fontSize: vw(1.8), padding: vw(1) }} onClick={() => (blocked ? resume() : testSound().then(() => poke((x) => x + 1)).catch(() => {}))}>◈ 撳一下開聲</button>)
  const faces = (on: (pid: string) => boolean) => <div className="flex flex-wrap justify-center" style={{ gap: vw(1.6) }}>{all.map(([pid, p]) => <div key={pid} className="flex flex-col items-center" style={{ gap: vw(0.4) }}><Av p={p} s={4} dim={!on(pid)} /><T s={1.2} className={on(pid) ? 'text-goldhi' : 'text-ink3'}>{p.name}</T></div>)}</div>
  const wrap = 'h-full flex flex-col items-center justify-center text-center'

  if (ph === 'lobby') return (
    <div className={wrap} style={{ gap: vw(2.4) }}><En>{q.total} Questions</En><T s={7} className="font-serif font-semibold">{root.games?.[q.gameId ?? '']?.name ?? '問答'}</T><Divider />
      {songs && q.where === 'screen' ? <T s={2.2} className="text-ink2">望住呢個芒，用手機答</T> : songs ? <><T s={2.4}>喺手機撳「測試聲音」，調大音量</T>{faces((p) => !!q.sound?.[p])}</> : <T s={2.2} className="text-ink2">用手機答，越快越高分</T>}{sound}</div>)
  if (ph === 'ready') return <div className={wrap} style={{ gap: vw(2.4) }}><En>Question {roman(q.idx)} / {roman(q.total)}</En><T s={4.4} className="font-serif">{item.text}</T><T s={14} className="font-serif text-goldhi"><span key={secsLeft(q.startAt, now)} className="a-pop inline-block">{secsLeft(q.startAt, now)}</span></T>{sound}</div>

  const done = ph === 'reveal', count = (i: number) => Object.values(ans).filter((a) => a.option === i).length, left = secsLeft(q.endsAt, now)
  const board = done ? quizBoard(root, now) : [], end = done && q.idx >= q.total
  return (
    <div className="h-full flex flex-col justify-center" style={{ gap: vw(2) }}>
      <div className="flex items-center justify-between"><En>Question {roman(q.idx)} / {roman(q.total)}</En>{!done && <T s={6} className={`font-serif tabular-nums ${left <= 5 ? 'text-redfg' : 'text-goldhi'}`}>{left}</T>}</div>
      <div className="flex items-center justify-center" style={{ gap: vw(3) }}>
        {item.image && <img src={item.image} alt="" className="rounded-card" style={{ height: vw(done ? 11 : 18) }} />}
        {done && item.song?.art && <img src={item.song.art} alt="" className="a-flip rounded-card" style={{ width: vw(11), height: vw(11) }} />}
        <div className={done && item.song ? 'text-left' : 'text-center'}><T s={3.8} className="font-serif">{done && item.song ? item.song.title : item.text}</T>{done && item.song && <T s={2.2} className="text-ink2">{item.song.artist}</T>}</div></div>
      <div className="grid grid-cols-2" style={{ gap: vw(1.4) }}>{item.options.map((o, i) => { const ok = done && i === item.answer; return <div key={i} className={`card flex items-center ${ok ? '!bg-ok !border-gold' : done ? 'opacity-40' : ''}`} style={{ padding: `${vw(1.3)} ${vw(2)}`, gap: vw(1.6) }}><T s={2.4} className="font-serif text-goldhi">{LETTERS[i]}</T><T s={2.5} className="font-serif flex-1 min-w-0">{o}</T>{done && <T s={2.2} className="font-serif">{count(i)} 人</T>}</div> })}</div>
      {!done ? faces((p) => !!ans[p]) : (
        <div className="space-y-[1vw]"><En>{end ? 'Final Ranking' : 'Ranking'}</En><div className="grid grid-cols-5" style={{ gap: vw(1.2) }}>{board.slice(0, end ? 10 : 5).map((b) => <div key={b.pid} className={`card flex items-center ${end && b.rank <= 3 && b.score ? 'btn-on' : ''}`} style={{ padding: vw(0.9), gap: vw(0.8) }}><T s={1.7} className="font-serif text-goldhi">{roman(b.rank)}</T><Av p={b.p} s={2.8} /><div className="min-w-0"><T s={1.4} className="font-serif truncate">{b.p.name}</T><T s={1.5} className="font-serif text-goldhi">{b.score}</T></div></div>)}</div></div>)}
      {sound}
    </div>
  )
}
