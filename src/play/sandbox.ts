/** 試玩頁嘅假資料、開局同電腦對手。全部經 memdb，唔會寫入 Firebase。 */
import { AVATARS, DEFAULT_CONFIG, DEFAULT_GAMES, DEFAULT_STATE, SAMPLE_QUESTIONS, SPY_SAMPLES } from '../lib/defaults'
import { loadTopics, searchSongs, type Hit } from '../lib/itunes'
import { eligible, sortedTopics, spyVoters, titleKey } from '../lib/logic'
import { api, getRoot, resetSandbox, serverNow } from '../lib/store'
import type { Phase, Question, Root } from '../lib/types'

export type PlayId = 'reaction' | 'canto' | 'xmas' | 'trivia' | 'spy' | 'hunt' | 'choice1' | 'choice2' | 'choice3' | 'sealed'
export const ME = 'me'
const NAMES = ['你', 'Amy', 'Ben', 'Cat', 'Dan', 'Eva', 'Fay', 'Gus', 'Ivy', 'Jay']
const ADJ = ['閃亮', '細細粒', '實用', '香噴噴', '毛茸茸', '搞笑', '暖笠笠', '復古', '神秘', '治癒', '好食', '粉紅色', '有聲', '可愛', '重手']
export const mix = <T,>(a: T[]): T[] => a.map((x) => [Math.random(), x] as const).sort((p, q) => p[0] - q[0]).map(([, x]) => x)
const between = (a: number, b: number) => a + Math.random() * (b - a)

export function freshRoot(): Root {
  const t = serverNow() - 60000, nos = mix(NAMES.map((_, i) => i + 1))
  const pids = NAMES.map((_, i) => (i ? `bot${i}` : ME))
  const coins = pids.map((_, i) => (i ? 60 + 10 * Math.floor(Math.random() * 10) : 100))
  return {
    config: DEFAULT_CONFIG, state: { ...DEFAULT_STATE }, games: DEFAULT_GAMES,
    players: Object.fromEntries(pids.map((pid, i) => [pid, { name: NAMES[i], nameKey: NAMES[i].toLowerCase(), avatar: AVATARS[i], balance: coins[i], deviceUid: pid, createdAt: t + i }])),
    ledger: Object.fromEntries(pids.map((pid, i) => [`start_${pid}`, { pid, amount: coins[i], reason: '開局', ts: t, nonce: 'play', kind: 'coin' as const }])),
    gifts: Object.fromEntries(pids.map((pid, i) => [`g${nos[i]}`, { ownerPid: pid, adjectives: [0, 5, 10].map((k) => ADJ[(i + k) % 15]), catalogIdx: 0, status: 'open' as const }])),
  }
}

const ARTISTS = ['陳奕迅', '容祖兒', 'Twins', '楊千嬅', '張學友', '謝安琪', 'Eason Chan', 'Joey Yung']
const cache: Record<string, Hit[]> = {}
const find = async (t: string) => (cache[t] ??= await searchSongs(t))
/** 由一次搜尋結果砌題，唔使逐首再問 iTunes，費事撞到搜尋限制。 */
export function songDeck(hits: Hit[], n: number): Omit<Question, 'order'>[] {
  const uniq = [...new Map(hits.map((h) => [titleKey(h.title), h])).values()].filter((h) => titleKey(h.title))
  return mix(uniq).slice(0, n).map(({ artistId: _, ...song }) => ({
    type: 'song', text: '呢首係咩歌？', answer: song.title, song,
    wrong: mix(uniq.map((h) => h.title).filter((t) => t !== song.title)).slice(0, 3),
  }))
}
async function songs(id: 'canto' | 'xmas') {
  if (id === 'xmas') return songDeck(await find('Christmas Classics'), 5)
  const [a, b] = await Promise.all(mix(ARTISTS).slice(0, 2).map(find))
  return mix([...songDeck(a, 3), ...songDeck(b, 2)])
}

/** 開局：清走上一局，直接去到嗰個 game 可以玩嘅位。live() = 仲係呢一局先繼續。 */
export async function start(id: PlayId, live: () => boolean) {
  const deck = id === 'canto' || id === 'xmas' ? await songs(id) : null
  const topics = id === 'spy' ? await loadTopics(mix(SPY_SAMPLES).slice(0, 2), find) : []
  if (!live()) return
  if (id === 'spy' && topics.length < 2) throw new Error('搵唔夠歌，等一分鐘再試')
  if (deck && (deck.length < 3 || deck.some((q) => q.wrong.length < 3))) throw new Error('搵唔夠歌，再試一次')
  resetSandbox(freshRoot())
  if (id === 'reaction') { await api.setPhase('individual'); await api.startReaction(1, true) }
  else if (id === 'spy') { await api.setPhase('individual'); await api.setGame('i4'); await api.addTopics(topics); await api.openSpy(); botSpySound() }
  else if (id === 'trivia' || deck) {
    await api.setPhase('individual'); await api.setGame('i2')
    await api.addQuestions(deck ?? mix(SAMPLE_QUESTIONS).slice(0, 5))
    await api.openQuiz('all', 20, 'both')
    await Promise.all(bots().map((b) => api.soundOk(b)))
    if (!deck) await api.nextQuestion()
  } else if (id === 'hunt') { await api.setPhase('bonus'); await api.createQr(); await api.startHunt(90) }
  else if (id === 'sealed') {
    await api.setPhase('sealed'); await openGift()
    // 頭一份唔好撞正自己送嗰份，費事一開就冇得玩
    for (let i = 0; i < 40 && current()?.ownerPid === ME; i++) { resetSandbox(freshRoot()); await api.setPhase('sealed'); await openGift() }
  } else { const n = +id.slice(-1); await api.setPhase(id as Phase); await api.startChoice(n, 0) }
}
const bots = () => Object.keys(getRoot().players ?? {}).filter((p) => p !== ME)
const round = () => { const r = getRoot(), k = r.state?.sealedRound; return k ? { k, rd: r.sealed![k] } : null }
const current = () => { const x = round(); return x ? getRoot().gifts?.[`g${x.rd.giftNo}`] : undefined }
export async function openGift() {
  await api.nextGift()
  const x = round()
  if (x?.rd.status === 'shown') await api.startBidding(x.k, 20)
}
/** 揭曉 2 選 1。#1 要個人賽排名，試玩就隨機排；回傳你第幾。 */
export async function reveal(n: number): Promise<number> {
  const order = mix(Object.keys(getRoot().players ?? {}))
  await api.closeChoice(n)
  if (n === 1) await api.setPhase('choice1_reveal')
  await api.revealChoice(n, order.slice(0, 3), order.slice(-3))
  return order.indexOf(ME) + 1
}

/** 電腦對手：回傳 cleanup。 */
type Later = (at: number, f: () => unknown) => void
function timers(run: (later: Later) => void) {
  const ids = new Set<ReturnType<typeof setTimeout>>()
  run((at, f) => { const t = setTimeout(() => { ids.delete(t); Promise.resolve().then(f).catch(() => {}) }, Math.max(0, at - serverNow())); ids.add(t) })
  return () => ids.forEach(clearTimeout)
}
export const botReact = () => timers((later) => {
  const x = getRoot().reaction!
  for (const b of bots()) { const ms = Math.random() < 0.06 ? 999 : Math.round(between(230, 520)); later(x.greenAt + ms, () => api.tapReaction(x.key, b, ms)) }
})
export const botAnswer = () => timers((later) => {
  const q = getRoot().quiz!, item = q.items[q.key]
  for (const b of bots()) {
    const ms = Math.round(between(1800, 9000)), opt = Math.random() < 0.55 ? item.answer : Math.floor(Math.random() * 4)
    later(q.startAt! + ms, () => api.answer(q.key, b, opt, ms))
  }
})
export const botPick = (n: number) => timers((later) => { for (const b of bots()) later(serverNow() + between(600, 4000), () => api.pick(n, b, Math.random() < 0.5 ? 'A' : 'B')) })
export const botBid = () => timers((later) => {
  const { k, rd } = round()!, r = getRoot()
  for (const b of eligible(r, rd.giftNo).filter((p) => p !== ME)) {
    const max = Math.min(r.players![b].balance, 90), amount = Math.random() < 0.15 ? 0 : Math.floor(between(5, max + 1))
    later(serverNow() + between(1500, 9000), () => api.bid(k, b, amount))
  }
})
/** 每 7 秒有個對手搵到一張；留返最少 5 張俾你。 */
export const botHunt = () => timers((later) => {
  const end = getRoot().hunt!.endsAt
  for (let t = serverNow() + 5000; t < end; t += 7000) later(t, async () => {
    const r = getRoot(), free = Object.keys(r.qr ?? {}).filter((k) => !r.hunt?.claims?.[k])
    const inn = bots().filter((b) => (r.hunt?.pool?.[b]?.status ?? 'in') === 'in')
    if (serverNow() >= (r.hunt?.endsAt ?? 0) || free.length <= 5 || !inn.length) return
    const b = mix(inn)[0]
    if ((r.hunt?.pool?.[b]?.amount ?? 0) >= 30 && Math.random() < 0.5) return api.cashOut(b)
    await api.claimQr(b, mix(free)[0])
  })
})
/** 試玩掃咩 QR 都得：唔係現有嗰 15 張就當掃中其中一張未開嘅。 */
const claim = api.claimQr
export function anyQr() {
  api.claimQr = (pid, tok) => {
    const r = getRoot(), free = Object.keys(r.qr ?? {}).filter((k) => !r.hunt?.claims?.[k])
    return claim(pid, r.qr?.[tok] ? tok : mix(free)[0] ?? tok)
  }
}

/** 全流程彩排：人齊、分好隊、登記好禮物，由大廳開始。搵唔到歌就淨係用知識題，唔阻住行流程。 */
export async function startFull(live: () => boolean) {
  const [deck, topics] = await Promise.all([songs('canto').catch(() => []), loadTopics(mix(SPY_SAMPLES).slice(0, 3), find)])
  if (!live()) return
  const r = freshRoot()
  Object.values(r.players!).forEach((p, i) => { p.team = i % 2 ? 'white' : 'red' })
  // 彩排由正式開局幣開始，先睇到真實嘅幣值走勢
  for (const pid in r.players) { r.players[pid].balance = 100; r.ledger![`start_${pid}`].amount = 100 }
  r.presence = Object.fromEntries(Object.keys(r.players!).map((p) => [p, { x: true as const }]))
  // 俾你兩張卡試用
  r.players![ME].cards = { demo1: { cardId: 'double', source: 'admin', ts: serverNow() - 60000 }, demo2: { cardId: 'steal', source: 'admin', ts: serverNow() - 60000 } }
  resetSandbox(r)
  await api.addQuestions([...deck.filter((q) => q.wrong.length === 3), ...mix(SAMPLE_QUESTIONS).slice(0, 5)])
  if (topics.length) await api.addTopics(topics)
  await api.createQr()
}
export const botReady = () => timers((later) => { for (const b of bots()) later(serverNow() + between(400, 2500), () => api.setReady(b)) })
/** 搶道具：開始後 1 秒起，每人搶 0–3 張。 */
export const botItems = () => timers((later) => { const d = getRoot().itemDrop!; for (const b of bots()) for (let i = 0; i < 3; i++) later(d.startAt + between(1200, 14000), async () => { const free = Object.entries(getRoot().itemDrop?.slots ?? {}).filter(([, s]) => !s.pid).map(([k]) => k); if (free.length > 4 && Math.random() < 0.85) await api.claimItem(b, mix(free)[0]) }) })
export const botSound = () => { bots().forEach((b) => { void api.soundOk(b) }) }
export const botSpySound = () => { bots().forEach((b) => { void api.soundSpy(b) }) }
/** 停歌之後先投；一半機會投中。 */
export const botVote = () => timers((later) => {
  const s = getRoot().spy!, k = s.key, rd = s.rounds[k], ds = Object.keys(rd.dancers ?? {})
  for (const b of spyVoters(getRoot(), k).filter((p) => p !== ME)) { const ms = between(1500, 9000); later(s.endsAt! + ms, () => api.voteSpy(k, b, Math.random() < 0.5 ? rd.spy! : mix(ds)[0], ms)) }
})
/** 今輪用邊條題目：順次序。 */
export const nextTopic = () => { const r = getRoot(), l = sortedTopics(r); return l[(r.spy!.round - 1) % l.length][0] }
