/** 純計算，唔掂 Firebase，方便測試。 */
import type { Choice, Draw, Game, GameKind, Gift, Map, Opt, Phase, Player, QrItem, QrType, Question, QuizItem, Root, SpyTopic, Team } from './types'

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
/** 總共賺過幾多：唔扣拍賣同買嘢。最後嘅全場排名用呢個，費事投得禮物嘅人跌到尾。 */
export function earned(r: Root, pid: string, now: number): number {
  let b = shownBalance(r, pid, now)
  for (const e of Object.values(r.ledger ?? {})) if (e.pid === pid && e.ts <= now && !e.undone && !e.undoOf && (e.kind === 'win' || e.refId?.startsWith('buy:'))) b -= e.amount
  return b
}
export function ranking(r: Root, now: number, value: (r: Root, pid: string, now: number) => number = shownBalance): { pid: string; p: Player; rank: number }[] {
  const rows = sortedPlayers(r).map(([pid, p]) => ({ pid, p, b: value(r, pid, now) })).sort((a, b) => b.b - a.b)
  return rows.map((x) => ({ pid: x.pid, p: x.p, rank: rows.findIndex((y) => y.b === x.b) + 1 }))
}
/** 個人賽賺幣（唔計 noRank 嘅 game），俾 MC 參考揀頭 3 / 尾 3。倍數卡唔計，費事買卡買到名次。 */
export function soloScores(r: Root): Map<number> {
  const out: Map<number> = {}
  for (const e of Object.values(r.ledger ?? {})) {
    const g = e.gameId ? r.games?.[e.gameId] : undefined
    if (g?.type === 'individual' && !g.noRank && e.kind !== 'win' && !e.undone && !e.undoOf) out[e.pid] = (out[e.pid] ?? 0) + e.amount / (e.mult?.value ?? 1)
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
/** want = 主導權指定嗰份。 */
export function sealedPlan(r: Root, rand = Math.random, want?: number | null): Plan {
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
  if (want && ok.some(([k]) => giftNoOf(k) === want)) return { kind: 'next', giftNo: want }
  const open = ok.filter(([, g]) => g.status === 'open')
  if (open.length) return { kind: 'next', giftNo: giftNoOf(open[Math.floor(rand() * open.length)][0]) }
  const q = ok.sort((a, b) => (a[1].queuedAt ?? 0) - (b[1].queuedAt ?? 0))[0]
  return q ? { kind: 'next', giftNo: giftNoOf(q[0]) } : { kind: 'stuck' }
}

// ── 網站 game ──
/** 真資料庫嘅 game 列表可能係 M1 寫入，冇 kind；預設嗰幾個用 id 認。 */
export const gameKind = (id: string | null | undefined, g: Game | undefined): GameKind =>
  !g ? 'none' : g.kind ?? (id === 'i1' ? 'reaction' : id === 'i2' ? 'quiz' : id === 'i3' ? 'photo' : id === 'i4' ? 'spy' : id === 'i5' ? 'hunt' : 'none')
export const activeKind = (r: Root): GameKind =>
  r.state?.phase === 'bonus' ? 'hunt' : r.state?.phase === 'individual' ? gameKind(r.state.gameId, r.games?.[r.state.gameId ?? '']) : 'none'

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

// ── 問答 / 估歌王 ──
const shuffle = <T,>(a: T[], rand: () => number): T[] => {
  const o = [...a]
  for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [o[i], o[j]] = [o[j], o[i]] }
  return o
}
export const sortedQuestions = (r: Root): [string, Question][] =>
  Object.entries(r.questions ?? {}).sort((a, b) => a[1].order - b[1].order || (a[0] < b[0] ? -1 : 1))
export const makeItem = (q: Question, rand = Math.random): QuizItem => {
  const options = shuffle([q.answer, ...q.wrong], rand)
  return { type: q.type, text: q.text, options, answer: options.indexOf(q.answer), ...(q.song ? { song: q.song } : {}), ...(q.image ? { image: q.image } : {}) }
}
/** 去走 (Live)、- Remastered 呢啲尾巴，用嚟顯示同分辨係咪同一首。 */
export const cleanTitle = (s: string) => s.replace(/\s*[([（【].*?[)\]）】]/g, '').replace(/\s+[-–—]\s+.*$/, '').trim() || s.trim()
export const titleKey = (s: string) => cleanTitle(s).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
export function quizPhase(r: Root, now: number): 'none' | 'lobby' | 'ready' | 'open' | 'reveal' {
  const q = r.quiz
  if (!q) return 'none'
  if (!q.idx || !q.startAt || !q.endsAt) return 'lobby'
  if (now < q.startAt) return 'ready'
  const all = Object.keys(r.players ?? {})
  // 鎖答案後等 0.6 秒先揭，最後一個人先睇到自己鎖定
  return now > q.endsAt + 600 || (all.length > 0 && all.every((p) => q.answers?.[q.key]?.[p])) ? 'reveal' : 'open'
}
/** 答啱 500–1000 分，越快越高；答錯或者冇答 0 分。 */
export const quizPoints = (ok: boolean, ms: number, limitSec: number) =>
  ok ? Math.round(1000 - 500 * Math.min(1, Math.max(0, ms / (limitSec * 1000)))) : 0
export function quizBoard(r: Root, now: number) {
  const q = r.quiz, n = !q ? 0 : quizPhase(r, now) === 'reveal' ? q.idx : Math.max(0, q.idx - 1)
  const rows = sortedPlayers(r).map(([pid, p]) => {
    let score = 0, right = 0, last = 0
    for (let i = 1; i <= n; i++) {
      const a = q!.answers?.[`q${i}`]?.[pid], ok = !!a && a.option === q!.items[`q${i}`]?.answer
      last = quizPoints(ok, a?.ms ?? 0, q!.limit); score += last; if (ok) right++
    }
    return { pid, p, score, right, last }
  }).sort((a, b) => b.score - a.score)
  return rows.map((a) => ({ ...a, rank: rows.filter((b) => b.score > a.score).length + 1 }))
}

// ── 團隊賽抽人 ──
/** 真資料庫嘅 game 冇 draw 呢欄，預設嗰兩個用 id 認。 */
export const usesDraw = (id: string | null | undefined, g: Game | undefined) => g?.type === 'team' && (g.draw ?? (id === 't2' || id === 't6'))
export const teamOf = (r: Root, t: Team) => sortedPlayers(r).filter(([, p]) => p.team === t).map(([pid]) => pid)
/** 未抽過嘅人先入圍；全隊都抽過（人少過回合）就由抽得最少嗰啲再抽。重抽唔會再中同一個。 */
export function drawOne(members: string[], draws: Map<Draw> | undefined, round: number, team: Team, rand = Math.random): string | undefined {
  const cur = draws?.[`r${round}`]?.[team], times = (p: string) => Object.entries(draws ?? {}).filter(([k, d]) => k !== `r${round}` && d[team] === p).length
  const pool = members.length > 1 ? members.filter((p) => p !== cur) : members, min = Math.min(...pool.map(times)), ok = pool.filter((p) => times(p) === min)
  return ok[Math.floor(rand() * ok.length)]
}

// ── 誰是臥底音樂版 ──
export const DANCE_SEC = 28, VOTE_SEC = 30, SPY_LEAD = 5000
export const sortedTopics = (r: Root): [string, SpyTopic][] =>
  Object.entries(r.spyTopics ?? {}).sort((a, b) => a[1].order - b[1].order || (a[0] < b[0] ? -1 : 1))
/** 隨機分兩批，人人跳一次。 */
export function spyGroups(pids: string[], rand = Math.random): [string[], string[]] {
  const l = shuffle(pids, rand), n = Math.ceil(l.length / 2)
  return [l.slice(0, n), l.slice(n)]
}
export const spyVoters = (r: Root, key: string) => sortedPlayers(r).map(([p]) => p).filter((p) => !r.spy?.rounds?.[key]?.dancers?.[p])
export function spyPhase(r: Root, now: number): 'none' | 'lobby' | 'ready' | 'dance' | 'vote' | 'reveal' {
  const s = r.spy
  if (!s) return 'none'
  if (!s.startAt || !s.endsAt || !s.voteEndsAt) return 'lobby'
  if (now < s.startAt) return 'ready'
  if (now < s.endsAt) return 'dance'
  const v = spyVoters(r, s.key)
  return now > s.voteEndsAt + 600 || (v.length > 0 && v.every((p) => s.votes?.[s.key]?.[p])) ? 'reveal' : 'vote'
}
/** 得票最多先算被捉；平手當走甩。 */
export function spyTally(r: Root, key: string) {
  const s = r.spy, spy = s?.rounds?.[key]?.spy, count: Map<number> = {}
  for (const v of Object.values(s?.votes?.[key] ?? {})) count[v.pid] = (count[v.pid] ?? 0) + 1
  const mine = spy ? count[spy] ?? 0 : 0
  return { spy, count, caught: mine > 0 && Object.entries(count).every(([p, n]) => p === spy || n < mine) }
}
/** 投中 +2；捉到臥底，其他舞者 +1；臥底走甩 +3。同分就睇邊個投中得快。 */
export function spyBoard(r: Root, now: number) {
  const s = r.spy, done = !s ? 0 : spyPhase(r, now) === 'reveal' ? s.round : s.round - 1
  const rows = sortedPlayers(r).map(([pid, p]) => {
    let score = 0, last = 0, ms = Infinity
    for (let i = 1; i <= done; i++) {
      const k = `r${i}`, t = spyTally(r, k), v = s!.votes?.[k]?.[pid]
      last = 0
      if (!t.spy) continue
      if (s!.rounds[k].dancers?.[pid]) last = pid === t.spy ? (t.caught ? 0 : 3) : t.caught ? 1 : 0
      else if (v?.pid === t.spy) { last = 2; ms = Math.min(ms, v.ms) }
      score += last
    }
    return { pid, p, score, last, ms }
  })
  return ranked(rows)
}
type Scored = { score: number; ms: number }
function ranked<X extends Scored>(rows: X[]): (X & { rank: number })[] {
  const above = (a: Scored, b: Scored) => a.score > b.score || (a.score === b.score && a.ms < b.ms)
  return rows.map((x) => ({ ...x, rank: rows.filter((y) => above(y, x)).length + 1 })).sort((a, b) => a.rank - b.rank)
}
/** 頭 3 名，用嚟預先填好派幣畫面。 */
export const podium = (rows: { pid: string; score: number; rank: number }[]): Map<number> =>
  Object.fromEntries(rows.filter((x) => x.score > 0 && x.rank <= 3).map((x) => [x.pid, x.rank]))

// ── 影相任務 ──
export const promptList = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean)
export function photoPhase(r: Root, now: number): 'none' | 'lobby' | 'ready' | 'open' | 'over' {
  const x = r.photo
  if (!x) return 'none'
  if (!x.idx || !x.startAt || !x.endsAt) return 'lobby'
  return now < x.startAt ? 'ready' : now < x.endsAt ? 'open' : 'over'
}
/** 每條最快 3、2、1 分。 */
export function photoBoard(r: Root) {
  return ranked(sortedPlayers(r).map(([pid, p]) => {
    const got = Object.values(r.photo?.wins ?? {}).map((w) => w[pid]).filter(Boolean)
    return { pid, p, score: got.reduce((s, k) => s + 4 - k, 0), ms: 0 }
  }))
}

// ── 每局結果同獎項 ──
/** 獎金賽有自己嘅環節，唔算入個人賽 5 個 game。 */
export const isHunt = (id: string, g: Game) => gameKind(id, g) === 'hunt'
export const huntGame = (r: Root) => Object.entries(r.games ?? {}).find(([id, g]) => isHunt(id, g))?.[0] ?? null
export const gamesOf = (r: Root, type: Game['type'] | null): [string, Game][] =>
  Object.entries(r.games ?? {}).filter(([id, g]) => g.type === type && !isHunt(id, g)).sort((a, b) => a[1].order - b[1].order)
export const isGolden = (id: string, g?: Game) => id === 'i3' || /金色回合/.test(g?.name ?? '')
/** 獎金賽冇「派幣」呢步，時間到就當玩完。 */
export const gameDone = (r: Root, id: string, now: number) =>
  !!r.results?.[id]?.ts || (gameKind(id, r.games?.[id]) === 'hunt' && huntStatus(r, now) === 'over')
export function teamWins(r: Root): Record<Team, number> {
  const w = { red: 0, white: 0 }
  for (const [id, g] of gamesOf(r, 'team')) { void g; const t = r.results?.[id]?.team; if (t === 'red' || t === 'white') w[t]++ }
  return w
}
/** 系統計到嘅人選，只係提議，最後由 MC 揀。 */
export function awardHint(r: Root, id: string, now: number): string[] {
  const top = (rows: [string, number][]) => { const m = Math.max(...rows.map(([, v]) => v)); return rows.length && m > 0 ? rows.filter(([, v]) => v === m).map(([p]) => p) : [] }
  const here = (l: string[]) => l.filter((p) => r.players?.[p])
  if (id === 'a1') return here(top(Object.entries(soloScores(r))))
  if (id === 'h2') return r.reaction ? here(top(reactionBoard(r, now).filter((b) => b.played).map((b) => [b.pid, b.avg]))) : []
  if (id === 'h3') return here(Object.entries(r.choices?.c2?.picks ?? {}).filter(([, p]) => p.option === 'A').map(([p]) => p))
  return []
}
