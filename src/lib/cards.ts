/** 特權卡、跌落同商店嘅純計算。寫入喺 api.ts。 */
import { eligible, gameKind, gamesOf, gameDone, giftNoOf, ranking, sealedPlan, soloScores } from './logic'
import type { CardCfg, CardId, Map, Player, Root, Tier, Weights } from './types'

export interface CardDef { tier: Tier; name: string; effect: string; when: string; target?: 'player' | 'gift' }
export const CARDS: Record<CardId, CardDef> = {
  double: { tier: 'I', name: '雙倍卡', effect: '下一次 game 派幣 ×2', when: 'MC 確認後生效' },
  minus_time: { tier: 'I', name: '減時卡', effect: '暗拍今輪倒數即刻剩 5 秒', when: '暗拍投標中先用得' },
  xray: { tier: 'I', name: '透視卡', effect: '睇到暗拍今輪幾多人出咗價，得你見到', when: '暗拍投標中先用得' },
  control: { tier: 'I', name: '主導權', effect: '指定下一份拍邊份禮物', when: '暗拍兩輪之間先用得', target: 'gift' },
  steal: { tier: 'II', name: '偷幣卡', effect: '偷一個人 30 幣，佢唔夠就攞晒', when: '投標同公佈期間唔用得', target: 'player' },
  plus_time: { tier: 'II', name: '加時卡', effect: '暗拍今輪多 10 秒', when: '暗拍投標中先用得' },
  robbery: { tier: 'II', name: '咪郁！打劫！', effect: '隨機搶一個人一張卡；佢冇卡就偷 20 幣', when: '投標同公佈期間唔用得', target: 'player' },
  triple: { tier: 'III', name: '三倍卡', effect: '下一次 game 派幣 ×3', when: 'MC 確認後生效' },
  priority: { tier: 'III', name: '優先特權', effect: '暗拍平手時自動贏', when: '平手嗰陣自動用，唔使撳' },
  robin_hood: { tier: 'III', name: '劫富濟貧', effect: '最有錢嗰個俾你 50 幣', when: '投標同公佈期間唔用得' },
}
export const CARD_IDS = Object.keys(CARDS) as CardId[]
export const TIERS: Tier[] = ['I', 'II', 'III']
export const cardsOf = (t: Tier) => CARD_IDS.filter((c) => CARDS[c].tier === t)
export const DEFAULT_CARDS = Object.fromEntries(CARD_IDS.map((c) => {
  const t = CARDS[c].tier
  return [c, { shopPrice: t === 'I' ? 40 : t === 'II' ? 70 : 0, shopStock: t === 'III' ? 0 : 2, blackStock: t === 'III' ? 1 : 2 }]
})) as Record<CardId, CardCfg>
export const DEFAULT_DROP: Record<Tier, number> = { I: 0.7, II: 0.25, III: 0.05 }
export const DEFAULT_DIST: Record<Tier, number> = { I: 18, II: 9, III: 3 }
export const ITEM_MAX = 3, ITEM_SEC = 30
export const cardCfg = (r: Root, c: CardId): CardCfg => ({ ...DEFAULT_CARDS[c], ...r.config?.cards?.[c] })

export function rollCard(table: Record<Tier, number>, rand = Math.random): CardId {
  const sum = TIERS.reduce((s, t) => s + (table[t] || 0), 0)
  let x = rand() * sum
  const tier = TIERS.find((t) => (x -= table[t] || 0) < 0) ?? 'I', l = cardsOf(tier)
  return l[Math.floor(rand() * l.length)]
}
/** 道具降臨：每級平均分卡款，再洗亂位置。 */
export function dealItems(dist: Record<Tier, number>, rand = Math.random): CardId[] {
  const mix = <T,>(a: T[]) => { const o = [...a]; for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [o[i], o[j]] = [o[j], o[i]] } return o }
  return mix(TIERS.flatMap((t) => { const l = mix(cardsOf(t)); return Array.from({ length: dist[t] }, (_, i) => l[i % l.length]) }))
}

export const bag = (p: Player | undefined) => Object.entries(p?.cards ?? {}).sort((a, b) => a[1].ts - b[1].ts)
export const isPending = (r: Root, iid: string) => r.cardUses?.[iid]?.status === 'pending'
export const holds = (r: Root, pid: string, id: CardId) => bag(r.players?.[pid]).find(([k, c]) => c.cardId === id && !isPending(r, k))?.[0]
export const pendingUses = (r: Root) => Object.entries(r.cardUses ?? {}).filter(([iid, u]) => u.status === 'pending' && r.players?.[u.pid]?.cards?.[iid]).sort((a, b) => a[1].ts - b[1].ts)
export const itemCount = (r: Root, pid: string) => Object.values(r.itemDrop?.slots ?? {}).filter((s) => s.pid === pid).length
export const itemPhase = (r: Root, now: number): 'idle' | 'ready' | 'open' | 'over' => {
  const d = r.itemDrop
  if (!d) return 'idle'
  if (now < d.startAt) return 'ready'
  return now >= d.deadline || Object.values(d.slots).every((s) => s.pid) ? 'over' : 'open'
}

/** 大螢幕公佈緊結果（暗拍開價、2 選 1 翻牌、揭獎）。 */
export const publishing = (r: Root, now: number) => {
  const x = r.sealed?.[r.state?.sealedRound ?? '']?.result
  return (r.state?.phase === 'sealed' && !!x && now < Math.max(x.soldAt ?? 0, x.revealAt + (x.ordered?.length ?? 0) * 900 + 900)) || Object.values(r.ledger ?? {}).some((e) => e.ts > now)
}
/** 投標緊或者平手未決：唔可以郁幣，否則出價可能大過餘額。 */
export function moneyBlock(r: Root, now: number): string | null {
  const s = r.sealed?.[r.state?.sealedRound ?? '']?.status
  if (r.state?.phase === 'sealed' && (s === 'bidding' || s === 'tie')) return '投標緊，等今輪完先'
  return publishing(r, now) ? '大螢幕公佈緊，等一等' : null
}
const NO_GAMES = ['results', 'choice3', 'sealed', 'chaos_auction', 'unwrap', 'card']
/** 而家用唔到嘅原因；null = 用得。 */
export function cardBlock(r: Root, pid: string, iid: string, now: number): string | null {
  const c = r.players?.[pid]?.cards?.[iid]
  if (!c) return '張卡已經唔喺度'
  if (isPending(r, iid)) return '等緊 MC 確認'
  if (publishing(r, now)) return '大螢幕公佈緊，等一等'
  const phase = r.state?.phase, rid = r.state?.sealedRound ?? '', rd = phase === 'sealed' ? r.sealed?.[rid] : undefined
  const live = rd?.status === 'bidding' && now < (rd.deadline ?? 0)
  switch (c.cardId) {
    case 'double': case 'triple':
      if (NO_GAMES.includes(phase ?? '')) return '之後冇 game 派幣喇'
      return r.players![pid].activeMultiplier || pendingUses(r).some(([, u]) => u.pid === pid) ? '一個 game 只可以用一張倍數卡' : null
    case 'minus_time': return !live ? '暗拍投標中先用得' : rd!.deadline! - now <= 5000 ? '已經剩返 5 秒以內' : null
    case 'plus_time': return live ? null : '暗拍投標中先用得'
    case 'xray': return !live ? '暗拍投標中先用得' : hasXray(r, pid) ? '今輪已經用咗' : null
    case 'control':
      if (phase !== 'sealed' || (rd && ['shown', 'bidding', 'tie'].includes(rd.status))) return '暗拍兩輪之間先用得'
      return r.state?.nextGift ? '已經有人指定咗下一份' : controlGifts(r).length ? null : '冇得揀，剩返最後一份'
    case 'priority': return '平手嗰陣會自動用'
    case 'robin_hood': return moneyBlock(r, now) ?? (richest(r, pid, now).length ? null : '你就係第 I 名')
    default: return moneyBlock(r, now)
  }
}
export const hasXray = (r: Root, pid: string) => Object.values(r.cardUses ?? {}).some((u) => u.pid === pid && u.cardId === 'xray' && u.round === r.state?.sealedRound)
export const controlGifts = (r: Root): number[] => sealedPlan(r).kind !== 'next' ? [] : Object.entries(r.gifts ?? {}).filter(([k, g]) => g.status !== 'sold' && eligible(r, giftNoOf(k)).length).map(([k]) => giftNoOf(k)).sort((a, b) => a - b)
/** 第 I 名；自己一個人排第一就冇得用，並列就俾另一個。 */
export const richest = (r: Root, pid: string, now: number) => ranking(r, now).filter((x) => x.rank === 1 && x.pid !== pid && x.p.balance > 0).map((x) => x.pid)

// ── 裝扮 ──
export interface Frame { name: string; price: number }
export const FRAMES: Record<string, Frame> = {
  none: { name: '無', price: 0 }, gold: { name: '金環', price: 0 }, snow: { name: '雪花', price: 20 },
  holly: { name: '冬青', price: 30 }, star: { name: '星芒', price: 40 }, crown: { name: '皇冠', price: 60 },
}
export const VIP_PRICE = 80
export const THEMES: Record<string, { name: string; bg: string }> = {
  wine: { name: '酒紅', bg: '#4A161B' }, forest: { name: '墨綠', bg: '#143A2D' }, night: { name: '夜藍', bg: '#172747' }, champagne: { name: '香檳', bg: '#4A3B22' },
}
export const STICKERS: Record<string, string> = { snowman: '雪人', deer: '麋鹿', hat: '聖誕帽', gift: '禮物盒' }
export const themeBg = (p?: Player) => (p?.theme && THEMES[p.theme] ? { background: `radial-gradient(130% 75% at 50% 0%, ${THEMES[p.theme].bg}, var(--bg) 78%)` } : undefined)
/** 個人賽全部玩完，總排名頭 3 自動解鎖主題。 */
export function soloTop3(r: Root, pid: string, now: number) {
  const l = gamesOf(r, 'individual').filter(([, g]) => !g.noRank)
  if (!l.length || !l.every(([id]) => gameDone(r, id, now))) return false
  const s = soloScores(r), mine = s[pid] ?? 0
  return mine > 0 && Object.values(s).filter((v) => v > mine).length < 3
}
export const ownsFrame = (p: Player | undefined, f: string) => FRAMES[f]?.price === 0 || !!p?.owned?.[f]
export const ownsVip = (r: Root, pid: string, now: number) => !!r.players?.[pid]?.owned?.vip || soloTop3(r, pid, now)

// ── 派幣權重 ──
export function weightsOf(r: Root, id: string): Weights {
  const g = r.games?.[id], team = g?.type === 'team'
  const base: Weights = { first: team ? 40 : 50, second: team ? 0 : 30, third: team ? 0 : 20, dropEnabled: gameKind(id, g) === 'quiz' || id === 't8', dropRate: 0.15 }
  return { ...base, ...r.config?.gameWeights?.[id] }
}
export const prize = (r: Root, id: string, rank: number) => { const w = weightsOf(r, id); return [w.first, w.second, w.third][rank - 1] ?? 0 }
/** 真正派咗幾多（計埋倍數卡）。 */
export const paidOf = (r: Root, ids: Map<string> | undefined, pid: string) => r.ledger?.[ids?.[pid] ?? '']?.amount
