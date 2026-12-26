/** 名牌裝扮：登入同「裝扮」頁共用。 */
import { useState } from 'react'
import { FRAMES, ownsFrame, ownsVip, STICKERS, THEMES } from '../lib/cards'
import { AVATARS } from '../lib/defaults'
import { api, useStore } from '../lib/store'
import type { Player } from '../lib/types'
import { Avatar, Msg, Sticker, useRun } from '../lib/ui'

/** 自己打嘅字：只要第一個，彩色 emoji 唔收。 */
export function oneChar(s: string): string {
  const t = s.trim(), Seg = (Intl as any).Segmenter, c: string = !t ? '' : Seg ? [...new Seg('zh-HK').segment(t)][0].segment : Array.from(t)[0]
  return /\p{Emoji_Presentation}|\uFE0F/u.test(c) ? '' : c
}
export function LookPicker({ avatar, frame, onAvatar, onFrame, p }: { avatar: string; frame: string; onAvatar: (a: string) => void; onFrame: (f: string) => void; p?: Player }) {
  const [own, setOwn] = useState(AVATARS.includes(avatar) ? '' : avatar)
  return (
    <div className="space-y-6">
      <div className="flex justify-center py-3"><Avatar p={{ avatar, frame }} size={84} /></div>
      <div className="space-y-2"><p className="text-sm text-ink2">頭像</p>
        <div className="grid grid-cols-6 gap-2">{AVATARS.map((a) => <button key={a} type="button" aria-label={`頭像 ${a}`} aria-pressed={a === avatar} onClick={() => { setOwn(''); onAvatar(a) }}
          className={`aspect-square rounded-full border text-2xl leading-none ${a === avatar ? 'border-goldhi text-goldhi bg-card' : 'border-line text-ink2'}`}>{a}</button>)}</div>
        <input className={`field text-center ${own ? '!border-gold' : ''}`} aria-label="自己打一個字做頭像" placeholder="或者自己打 1 個字" value={own} autoComplete="off"
          onChange={(e) => { const c = oneChar(e.target.value); setOwn((e.nativeEvent as InputEvent).isComposing ? e.target.value : c); if (c && !(e.nativeEvent as InputEvent).isComposing) onAvatar(c) }}
          onCompositionEnd={(e) => { const c = oneChar(e.currentTarget.value); setOwn(c); if (c) onAvatar(c) }} /></div>
      <div className="space-y-2"><p className="text-sm text-ink2">邊框</p>
        <div className="grid grid-cols-3 gap-2">{Object.entries(FRAMES).map(([id, f]) => { const ok = ownsFrame(p, id), on = frame === id
          return <button key={id} type="button" aria-pressed={on} disabled={!ok} onClick={() => onFrame(id)} className={`card pt-5 pb-3 flex flex-col items-center gap-4 disabled:opacity-60 ${on ? 'btn-on' : ''}`}><Avatar p={{ avatar, frame: id }} size={40} dim={!ok} /><span className="text-sm">{f.name}{!ok && <span className="block text-xs text-ink2"><Lock /> 商店 ◈ {f.price}</span>}</span></button> })}</div></div>
    </div>)
}
export const Lock = () => <svg aria-label="未解鎖" viewBox="0 0 24 24" className="inline w-3.5 h-3.5 -mt-0.5" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="9" rx="1.5" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>

export function LookPage({ pid, p, now, onClose, toShop }: { pid: string; p: Player; now: number; onClose: () => void; toShop: () => void }) {
  const { root } = useStore()
  const { run, busy, msg } = useRun()
  const vip = ownsVip(root, pid, now), set = (k: 'frame' | 'theme' | 'sticker', v: string | null) => run(() => api.setLook(pid, k, v))
  const opt = (k: 'theme' | 'sticker', id: string | null, name: string, art?: React.ReactNode) => <button key={id ?? 'none'} aria-pressed={(p[k] ?? null) === id} disabled={!vip || busy} onClick={() => set(k, id)} className={`card min-h-[72px] p-2 flex flex-col items-center justify-center gap-1.5 text-sm disabled:opacity-50 ${(p[k] ?? null) === id ? 'btn-on' : ''}`}>{art}{name}</button>
  return (
    <div className="space-y-7 a-fade"><button className="btn" onClick={onClose}>← 返去</button>
      <LookPicker avatar={p.avatar} frame={p.frame ?? 'none'} p={p} onAvatar={(a) => run(() => api.setAvatar(pid, a))} onFrame={(f) => set('frame', f === 'none' ? null : f)} />
      <section className="space-y-3"><h3 className="font-serif text-goldhi">VIP 主題 {!vip && <Lock />}</h3>
        <p className="text-sm text-ink2">{vip ? '只會改你自己手機嘅主畫面同個人卡片。' : '個人賽總排名頭 3 會自動解鎖，或者喺商店用 ◈ 80 買。'}</p>
        <div className="grid grid-cols-5 gap-2">{opt('theme', null, '無')}{Object.entries(THEMES).map(([id, t]) => opt('theme', id, t.name, <span className="w-7 h-7 rounded-full border border-line" style={{ background: t.bg }} />))}</div>
        <div className="grid grid-cols-5 gap-2">{opt('sticker', null, '無')}{Object.entries(STICKERS).map(([id, n]) => opt('sticker', id, n, <Sticker id={id} className="w-8 h-8" />))}</div>
        {!vip && <button className="btn w-full" onClick={toShop}>去商店</button>}</section>
      <Msg msg={msg} /></div>)
}
