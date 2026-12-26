import { useEffect, useState } from 'react'
import { quizBoard, quizPhase, roman } from '../lib/logic'
import { isUnlocked, testSound, useQuizAudio } from '../lib/sound'
import { api, serverNow, useStore } from '../lib/store'
import { Divider, Msg, secsLeft, useRun } from '../lib/ui'

export const LETTERS = ['A', 'B', 'C', 'D']
export default function QuizPage({ pid, now }: { pid: string; now: number }) {
  const { root } = useStore()
  const q = root.quiz!, ph = quizPhase(root, now), item = q.items[q.key], mine = q.answers?.[q.key]?.[pid]
  const phone = q.where !== 'screen', songs = phone && Object.values(q.items).some((i) => i.type === 'song')
  const { blocked, resume } = useQuizAudio(phone, now)
  const { run, busy, msg, setMsg } = useRun()
  const [sent, setSent] = useState<number | null>(null)
  useEffect(() => setSent(null), [q.key, q.startAt])
  const head = <p className="en text-xs text-gold">Question {roman(q.idx)} / {roman(q.total)}</p>

  if (ph === 'lobby') {
    const ok = q.sound?.[pid] && isUnlocked()
    return (
      <div className="my-auto text-center space-y-6"><p className="en text-xs text-gold">Get Ready</p>
        <h2 className="font-serif text-3xl">{root.games?.[q.gameId ?? '']?.name ?? '問答'}</h2><p className="text-ink2">{q.total} 題 · 每題 {q.limit} 秒<br />答啱先有分，越快越高分</p><Divider />
        {songs ? <>
          <button className={ok ? 'btn w-full' : 'btn-gold w-full !min-h-[64px] text-xl'} onClick={() => { testSound().then(() => api.soundOk(pid)).catch(() => setMsg({ text: '播唔到聲，調大音量再試', bad: true })) }}>{ok ? '再試多次' : '測試聲音'}</button>
          <p className="text-sm text-ink2">{ok ? '(￣^￣)ゞ 聽到「叮叮」就得' : '一定要撳，否則 iPhone 播唔到歌。記得調大音量。'}</p></>
          : <p className="text-ink2">(｡•́︿•̀｡) 等緊…</p>}
        <Msg msg={msg} /></div>)
  }
  if (ph === 'ready') return (
    <div className="my-auto text-center space-y-6">{head}<h2 className="font-serif text-2xl">{item.text}</h2><p key={secsLeft(q.startAt, now)} className="a-pop font-serif text-goldhi" style={{ fontSize: 96, lineHeight: 1 }}>{secsLeft(q.startAt, now)}</p></div>)

  const done = ph === 'reveal', me = done ? quizBoard(root, now).find((b) => b.pid === pid) : undefined
  const picked = mine?.option ?? sent, end = done && q.idx >= q.total, left = secsLeft(q.endsAt, now)
  return (
    <div className="my-auto text-center space-y-5">
      <div className="flex justify-between items-center">{head}{!done && <span role="timer" className={`font-serif text-3xl tabular-nums ${left <= 5 ? 'text-redfg' : 'text-goldhi'}`}>{left}</span>}</div>
      <h2 className="font-serif text-2xl">{item.text}</h2>
      {item.image && <img src={item.image} alt="題目圖" className="mx-auto max-h-[32dvh] rounded-card" />}
      {blocked && !done && <button className="btn-gold w-full" onClick={resume}>◈ 撳一下開聲</button>}
      <div className="space-y-3">{item.options.map((o, i) => {
        const right = done && i === item.answer, bad = done && picked === i && !right
        return <button key={i} aria-pressed={picked === i} disabled={done || picked !== null || busy || left <= 0}
          onClick={() => { const ms = serverNow() - q.startAt!; setSent(i); run(() => api.answer(q.key, pid, i, ms)).then((ok) => { if (!ok) setSent(null) }) }}
          className={`card w-full min-h-[64px] px-4 py-3 flex items-center gap-4 text-left disabled:opacity-100 ${right ? '!bg-ok !border-ok' : bad ? '!bg-redbg !text-redfg !border-redbg' : picked === i ? 'btn-on' : picked !== null || done ? 'text-ink3' : ''}`}>
          <span className="font-serif text-goldhi">{LETTERS[i]}</span><span className="font-serif text-xl flex-1">{o}</span>{right && <span>✦</span>}</button>
      })}</div>
      {!done && picked !== null && <p className="font-serif text-lg">(￣^￣)ゞ 鎖定！</p>}
      {done && me && <div className="space-y-1"><p className="text-xl">{me.last ? <>٩(◕‿◕)۶ <span className="font-serif text-goldhi">+{me.last} 分</span></> : mine ? '(╥﹏╥) 錯咗' : '(・_・;) 冇答'}</p>
        {item.song && <p className="text-sm text-ink2">{item.song.title} · {item.song.artist}</p>}
        <p className="text-ink2">{end ? '最終 ' : '而家 '}<span className="font-serif text-goldhi">{me.score}</span> 分 · 第 {roman(me.rank)} 名{end && me.rank === 1 && me.score ? ' (ง •̀_•́)ง' : ''}</p></div>}
      <Msg msg={msg} />
    </div>
  )
}
