import { cleanTitle, titleKey } from './logic'
import type { Question, Song } from './types'

interface Row { trackId: number; artistId: number; trackName: string; artistName: string; previewUrl?: string; artworkUrl100?: string; wrapperType?: string }
export interface Hit extends Song { artistId: number }
async function call(path: string, q: Record<string, string>): Promise<Row[]> {
  const r = await fetch(`https://itunes.apple.com/${path}?${new URLSearchParams({ country: 'hk', ...q })}`)
  if (!r.ok) throw new Error(r.status === 403 || r.status === 429 ? 'iTunes 話搜得太密，等一分鐘再試' : 'iTunes 搜尋唔到，再試一次')
  return (await r.json()).results ?? []
}
export async function searchSongs(term: string): Promise<Hit[]> {
  const rows = await call('search', { media: 'music', entity: 'song', limit: '30', term })
  const seen = new Set<string>()
  return rows.filter((r) => {
    const k = titleKey(r.trackName ?? '') + r.artistId
    if (!r.previewUrl || seen.has(k)) return false
    seen.add(k); return true
  }).map((r) => ({ trackId: r.trackId, artistId: r.artistId, title: cleanTitle(r.trackName), artist: r.artistName, url: r.previewUrl!, art: r.artworkUrl100?.replace('100x100', '400x400') }))
}
/** 錯答案：優先用同一個歌手嘅其他歌（難啲），唔夠就用搜尋結果同題庫頂上。 */
export async function songQuestion(h: Hit, others: string[]): Promise<Omit<Question, 'order'>> {
  const mine = await call('lookup', { id: String(h.artistId), entity: 'song', limit: '40' }).catch(() => [] as Row[])
  const same = mine.filter((r) => r.trackName).map((r) => cleanTitle(r.trackName)).sort(() => Math.random() - 0.5)
  const seen = new Set([titleKey(h.title)]), wrong: string[] = []
  for (const t of [...same, ...others]) {
    const k = titleKey(t)
    if (!k || [...seen].some((s) => s === k || s.includes(k) || k.includes(s))) continue
    seen.add(k); wrong.push(t)
    if (wrong.length === 3) break
  }
  while (wrong.length < 3) wrong.push('')
  const { artistId: _, ...song } = h
  return { type: 'song', text: '呢首係咩歌？', answer: h.title, wrong, song: { trackId: song.trackId, title: song.title, artist: song.artist, url: song.url, ...(song.art ? { art: song.art } : {}) } }
}
