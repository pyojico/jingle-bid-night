/** 純計算，唔掂 Firebase，方便測試。 */
import type { Choice, Game, GameKind, Gift, Map, Opt, Phase, Player, QrItem, QrType, Root } from './types'

export const nameKey = (s: string) => s.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
export const cleanName = (s: string) => s.trim().replace(/\s+/g, ' ')
export const roman = (n: number) =>
  ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'][n] ?? String(n)
export const giftNoOf = (key: string) => Number(key.slice(1))
export const phaseChoice = (p: Phase): 1 | 2 | 3 | null =>
  p === 'choice1' || p === 'choice1_reveal' ? 1 : p === 'choice2' ? 2 : p === 'choice3' ? 3 : null

export const sortedPlayers = (r: Root): [string, Player][] =>
  Object.entries(r.players ?? {}).sort((a, b) => a[1].createdAt - b[1].createdAt || (a[0] < b[0] ? -1 : 1))
export const giftOf = (r: Root, pid: string): [number, Gift] | null => {
  const e = Object.entries(r.gifts ?? {}).find(([, g]) => g.ownerPid === pid)
  return e ? [giftNoOf(e[0]), e[1]] : null
}
export const wonGift = (r: Root, pid: string): [number, Gift] | null => {
  const e = Object.entries(r.gifts ?? {}).find(([, g]) => g.winnerPid === pid)
  return e ? [giftNoOf(e[0]), e[1]] : null
}
/** 扣走未到時間公佈嘅交易，手機先唔會早過大螢幕劇透。 */
export function shownBalance(r: Root, pid: string, now: number): number {
  let b = r.players?.[pid]?.balance ?? 0
  for (const e of Object.values(r.ledger ?? {})) if (e.pid === pid && e.ts > now) b -= e.amount
  return Math.max(0, b)
}
export function ranking(r: Root, now: number): { pid: string; p: Player; rank: number }[] {
  const rows = sortedPlayers(r).map(([pid, p]) => ({ pid, p, b: shownBalance(r, pid, now) })).sort((a, b) => b.b - a.b)
  return rows.map((x) => ({ pid: x.pid, p: x.p, rank: rows.findIndex((y) => y.b === x.b) + 1 }))
}
/** 個人賽賺幣（唔計 noRank 嘅 game），俾 MC 參考揀頭 3 / 尾 3。 */
export function soloScores(r: Root): Map<number> {
  const out: Map<number> = {}
  for (const e of Object.values(r.ledger ?? {})) {
    const g = e.gameId ? r.games?.[e.gameId] : undefined
    if (g?.type === 'individual' && !g.noRank && e.kind !== 'win' && !e.undone && !e.undoOf) out[e.pid] = (out[e.pid] ?? 0) + e.amount
  }
  return out
}

export function choiceStatus(c: Choice | undefined, now: number): 'idle' | 'open' | 'closed' | 'revealed' {
  if (c?.result) return 'revealed'
  if (!c?.openedAt) return 'idle'
  return c.closesAt && now >= c.closesAt ? 'closed' : 'open'
}

export const CHANCE_CARDS = ['×2', '×1.5', '+80', '+30', '÷2', '歸零'] as const
export function chanceDelta(card: string, balance: number): number {
  switch (card) {
    case '×2': return balance
    case '×1.5': return Math.floor(balance * 1.5) - balance
    case '+80': return 80
    case '+30': return 30
    case '÷2': return Math.floor(balance / 2) - balance
    default: return 30 - balance // 歸零，保底 30
  }
}
export function settleChoice(
  n: number, players: Map<Player>, picks: NonNullable<Choice['picks']>,
  o: { top: string[]; bottom: string[]; threshold: number }, rand = Math.random,
) {
  const pids = Object.keys(players)
  const options: Map<Opt> = {}, payouts: Map<number> = {}, cards: Map<string> = {}
  let outcome = ''
  if (n === 1) {
    for (const p of pids) {
      const pick = picks[p]?.option
      if (pick) options[p] = pick
      payouts[p] = pick === 'A' && o.top.includes(p) ? 40 : pick === 'B' && o.bottom.includes(p) ? 60 : 10
    }
    outcome = `押中 ${pids.filter((p) => payouts[p] > 10).length} 人`
  } else if (n === 2) {
    for (const p of pids) options[p] = picks[p]?.option ?? 'B'
    const pub = pids.filter((p) => options[p] === 'A').length
    const all = pub === pids.length, pass = pub >= o.threshold
    for (const p of pids) payouts[p] = all ? 100 : options[p] === 'A' ? (pass ? 40 : 0) : pass ? 70 : 20
    outcome = `公共 ${pub} 人 · ${all ? '全員齊心，人人 +100' : pass ? '公共成功' : '公共失敗'}`
  } else {
    for (const p of pids) {
      options[p] = picks[p]?.option ?? 'B'
      if (options[p] === 'A') {
        cards[p] = CHANCE_CARDS[Math.floor(rand() * CHANCE_CARDS.length)]
        payouts[p] = chanceDelta(cards[p], players[p].balance)
      } else payouts[p] = 30
    }
    outcome = `機會 ${Object.keys(cards).length} 人 · 命運 ${pids.length - Object.keys(cards).length} 人`
  }
  return { options, payouts, cards, outcome }
}

/** 今輪可以投嘅人：未有禮物，又唔係送禮人。 */
export function eligible(r: Root, giftNo: number): string[] {
  const owner = r.gifts?.[`g${giftNo}`]?.ownerPid
  return sortedPlayers(r).map(([pid]) => pid).filter((pid) => pid !== owner && !wonGift(r, pid))
}
export function judge(bids: Map<{ amount: number }> | undefined, allowed: string[]) {
  const ordered = Object.entries(bids ?? {})
    .filter(([pid, b]) => b.amount > 0 && allowed.includes(pid))
    .map(([pid, b]) => ({ pid, amount: b.amount })).sort((a, b) => a.amount - b.amount)
  const price = ordered.length ? ordered[ordered.length - 1].amount : 0
  return { ordered, price, top: ordered.filter((x) => x.amount === price).map((x) => x.pid) }
}

export type Plan =
  | { kind: 'done' } | { kind: 'next'; giftNo: number }
  | { kind: 'auto'; giftNo: number; pid: string }
  | { kind: 'swap'; giftNo: number; pid: string; withGift: number; withPid: string }
  | { kind: 'stuck' }
export function sealedPlan(r: Root, rand = Math.random): Plan {
  const left = Object.entries(r.gifts ?? {}).filter(([, g]) => g.status !== 'sold')
  const need = sortedPlayers(r).map(([pid]) => pid).filter((pid) => !wonGift(r, pid))
  if (!left.length || !need.length) return { kind: 'done' }
  if (left.length === 1 && need.length === 1) {
    const giftNo = giftNoOf(left[0][0]), pid = need[0]
    if (left[0][1].ownerPid !== pid) return { kind: 'auto', giftNo, pid }
    const prev = Object.entries(r.gifts ?? {}).filter(([, g]) => g.status === 'sold' && g.winnerPid)
      .sort((a, b) => (b[1].soldAt ?? 0) - (a[1].soldAt ?? 0))[0]
    return prev ? { kind: 'swap', giftNo, pid, withGift: giftNoOf(prev[0]), withPid: prev[1].winnerPid! } : { kind: 'stuck' }
  }
  const ok = left.filter(([k]) => eligible(r, giftNoOf(k)).length)
  const open = ok.filter(([, g]) => g.status === 'open')
  if (open.length) return { kind: 'next', giftNo: giftNoOf(open[Math.floor(rand() * open.length)][0]) }
  const q = ok.sort((a, b) => (a[1].queuedAt ?? 0) - (b[1].queuedAt ?? 0))[0]
  return q ? { kind: 'next', giftNo: giftNoOf(q[0]) } : { kind: 'stuck' }
}

// ── 網站 game ──
/** 真資料庫嘅 game 列表可能係 M1 寫入，冇 kind；預設嗰兩個用 id 認。 */
export const gameKind = (id: string | null | undefined, g: Game | undefined): GameKind =>
  !g ? 'none' : g.kind ?? (id === 'i1' ? 'reaction' : id === 'i5' ? 'hunt' : 'none')
export const activeKind = (r: Root): GameKind =>
  r.state?.phase === 'individual' ? gameKind(r.state.gameId, r.games?.[r.state.gameId ?? '']) : 'none'

export const MISS = 999
export const REACT_WINDOW = 3000 // 轉綠後幾耐收回合
export function reactionDone(r: Root, now: number): boolean {
  const x = r.reaction
  if (!x) return false
  return now > x.greenAt + REACT_WINDOW || Object.keys(r.players ?? {}).every((p) => x.times?.[x.key]?.[p] !== undefined)
}
/** 已完成回合嘅平均；冇撳當 999。完全冇玩過嘅人 played = false，唔派幣。 */
export function reactionBoard(r: Root, now: number) {
  const x = r.reaction
  const n = !x ? 0 : reactionDone(r, now) ? x.round : x.round - 1
  const rows = sortedPlayers(r).map(([pid, p]) => {
    const times = Array.from({ length: n }, (_, i) => x!.times?.[`r${i + 1}`]?.[pid])
    const avg = n ? Math.round(times.reduce<number>((s, t) => s + (t ?? MISS), 0) / n) : MISS
    return { pid, p, times, avg, played: times.some((t) => t !== undefined && t < MISS) }
  }).sort((a, b) => a.avg - b.avg)
  return rows.map((a) => ({ ...a, rank: rows.filter((b) => b.avg < a.avg).length + 1 }))
}

export const QR_SET: [QrType, number, number][] = [
  ['coin', 10, 4], ['coin', 20, 3], ['coin', 50, 2], ['double', 0, 1], ['card', 0, 1], ['bomb', 0, 3], ['empty', 0, 1],
]
export function makeQr(token: () => string, rand = Math.random): Map<QrItem> {
  const all = QR_SET.flatMap(([type, value, n]) => Array.from({ length: n }, () => ({ type, value })))
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]] }
  return Object.fromEntries(all.map((x, i) => [token(), { no: i + 1, ...x }]))
}
export const qrLabel = (q?: QrItem) =>
  !q ? '?' : q.type === 'coin' ? `+${q.value}` : { double: '獎金池 ×2', card: '特權卡', bomb: '炸彈', empty: '空' }[q.type]
export const tokenOf = (url: string) => /\/q\/([A-Za-z0-9]{6,})/.exec(url)?.[1] ?? null
export function huntStatus(r: Root, now: number): 'idle' | 'live' | 'over' {
  return !r.hunt ? 'idle' : now < r.hunt.endsAt ? 'live' : 'over'
}
export const bombsLeft = (r: Root) => Object.entries(r.qr ?? {}).filter(([t, q]) => q.type === 'bomb' && !r.hunt?.claims?.[t]).length
