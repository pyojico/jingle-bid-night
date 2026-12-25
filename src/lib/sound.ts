/**
 * 估歌王播放。iPhone 要喺用戶撳掣嗰下播過一次，之後同一個 <audio> 先可以由程式播，
 * 所以成個網站只用一個 element。
 */
import { useEffect, useRef, useState } from 'react'
import { quizPhase } from './logic'
import { serverNow, useStore } from './store'

let el: HTMLAudioElement | null = null
const audio = () => {
  if (!el) { el = new Audio(); el.preload = 'auto'; el.setAttribute('playsinline', '') }
  return el
}
let unlocked = false
/** 兩個音嘅提示聲，即場砌 WAV，唔使另外落檔。 */
function chime(): string {
  const rate = 22050, n = Math.floor(rate * 0.9), b = new DataView(new ArrayBuffer(44 + n * 2))
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true)
  b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) {
    const t = i / rate, k = t < 0.35 ? [880, t] : [1318.5, t - 0.35]
    b.setInt16(44 + i * 2, Math.sin(2 * Math.PI * k[0] * t) * Math.exp(-5 * k[1]) * 12000, true)
  }
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }))
}
let chimeUrl = ''
/** 一定要直接喺 click handler 入面叫。 */
export async function testSound() {
  const a = audio()
  a.src = chimeUrl ||= chime()
  await a.play()
  unlocked = true
}
export const isUnlocked = () => unlocked

/** 問答：跟住 /quiz 載入同準時播歌。 */
export function useQuizAudio(on: boolean, now: number) {
  const { root } = useStore()
  const q = root.quiz, ph = quizPhase(root, now), active = on && !!q
  // 揭曉同開場嗰陣預先載入下一首
  const idx = !q ? 0 : ph === 'reveal' || ph === 'lobby' ? q.idx + 1 : q.idx
  const url = active ? q!.items[`q${idx}`]?.song?.url ?? '' : ''
  return useTimedAudio(url, active && (ph === 'ready' || ph === 'open') && !!url, q?.startAt ?? 0)
}
/** 預先載入 url，live 期間喺 start 嗰刻播。blocked = 瀏覽器唔俾自動播，要用戶撳 resume()。 */
export function useTimedAudio(url: string, live: boolean, start: number) {
  const [blocked, setBlocked] = useState(false)
  const loaded = useRef('')
  const playNow = async () => {
    const a = audio()
    if (loaded.current !== url || a.src !== url) { a.src = url; loaded.current = url }
    const late = (serverNow() - start) / 1000
    if (late > 0.25) try { a.currentTime = Math.min(late, 28) } catch { /* 未有 metadata，由頭播 */ }
    try { await a.play(); unlocked = true; setBlocked(false) } catch (e: any) { if (e?.name === 'NotAllowedError') setBlocked(true) }
  }
  const play = useRef(playNow); play.current = playNow
  useEffect(() => {
    // 未解鎖前唔好換 src，費事蓋過「測試聲音」
    if (!url || !unlocked || loaded.current === url) return
    const a = audio()
    if (!a.paused && !live) { const t = setTimeout(() => { a.src = url; a.load(); loaded.current = url }, 1200); return () => clearTimeout(t) }
    a.src = url; a.load(); loaded.current = url
  }, [url, live])
  useEffect(() => {
    if (!live) return
    const t = setTimeout(() => play.current(), Math.max(0, start - serverNow()))
    return () => { clearTimeout(t); audio().pause(); setBlocked(false) }
  }, [live, start, url])
  return { blocked, resume: () => play.current() }
}
