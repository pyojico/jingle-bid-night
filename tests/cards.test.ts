/** 特權卡、商店、道具降臨：全部經真 database rules。 */
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, goOffline, goOnline, onValue, ref, set } from 'firebase/database'
import { createApi, type Api } from '../src/lib/api'
import { bag, cardBlock, CARDS, dealItems, DEFAULT_DIST, DEFAULT_DROP, rollCard, soloTop3, TIERS, weightsOf } from '../src/lib/cards'
import { SAMPLE_QUESTIONS } from '../src/lib/defaults'
import { earned, eligible, gamesOf, ranking, soloScores, sortedPlayers } from '../src/lib/logic'
import type { CardId, Root } from '../src/lib/types'

const NS = `cards-${Date.now()}`
interface Client { app: FirebaseApp; api: Api; uid: string; root: () => Root; db: any; skew: number }
const clients: Client[] = []
async function client(name: string): Promise<Client> {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-xmas', databaseURL: `http://127.0.0.1:9000?ns=${NS}` }, name)
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = getDatabase(app); connectDatabaseEmulator(db, '127.0.0.1', 9000)
  const uid = (await signInAnonymously(auth)).user.uid
  let root: Root = {}
  await new Promise<void>((ok) => onValue(ref(db), (s) => { root = s.val() ?? {}; ok() }))
  const c: Client = { app, uid, db, root: () => root, skew: 0, api: null as any }
  c.api = createApi(db, () => root, () => Date.now() + c.skew)
  clients.push(c); return c
}
const until = async (f: () => unknown) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 25)) } throw new Error('timeout: ' + f) }
let mc: Client, ph: Client[], P: string[]
const bal = (i: number) => mc.root().players![P[i]].balance, all = () => P.map((_, i) => bal(i))
const synced = async () => { await set(ref(mc.db, 'ping'), Math.random()); const v = (mc.root() as any).ping; await until(() => clients.every((c) => (c.root() as any).ping === v)) }
const cards = (i: number) => bag(mc.root().players![P[i]]), names = (i: number) => cards(i).map(([, c]) => c.cardId)
const give = async (i: number, c: CardId) => { await mc.api.giveCard(P[i], c); await synced(); return cards(i).find(([, x]) => x.cardId === c)![0] }
const ok = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === 'fulfilled').length
const skewAll = (ms: number) => clients.forEach((c) => { c.skew = ms })

beforeAll(async () => { mc = await client('mc'); ph = await Promise.all([0, 1, 2, 3].map((i) => client('p' + i))) })
afterAll(() => Promise.all(clients.map((c) => deleteApp(c.app))))
beforeEach(async () => {
  skewAll(0); await mc.api.wipe(); await mc.api.setConfig({ playerCount: 4 }); await synced()
  for (let i = 0; i < 4; i++) await ph[i].api.login('P' + i, '✦', ph[i].uid)
  await synced(); P = sortedPlayers(mc.root()).map(([p]) => p)
  await Promise.all(ph.map((c, i) => c.api.registerGift(P[i], ['a' + i, 'b', 'c'], 0))); await synced()
})

test('商店：同時買最後一張唔會超賣；錢入 MC 銀包；撤回退返晒；MC 唔入排名', async () => {
  await expect(ph[0].api.buyCard(P[0], 'double')).rejects.toThrow('休息中')
  await mc.api.setShop(true); await mc.api.setCardCfg('double', 'shopStock', 1); await synced()
  expect(ok(await Promise.allSettled([0, 1, 2, 3].map((i) => ph[i].api.buyCard(P[i], 'double'))))).toBe(1); await synced()
  expect(mc.root().config!.cards!.double.shopStock).toBe(0); expect(mc.root().bank!.balance).toBe(40); expect(all().reduce((a, b) => a + b)).toBe(360)
  await expect(ph[0].api.buyCard(P[0], 'double')).rejects.toThrow('SOLD OUT'); await expect(ph[0].api.buyCard(P[0], 'triple')).rejects.toThrow('金卡')
  expect(ranking(mc.root(), Date.now()).length).toBe(4)
  const buy = Object.entries(mc.root().ledger!).find(([, e]) => e.refId?.startsWith('buy:') && e.pid !== 'mc')!
  await mc.api.undo(buy[0]); await synced(); expect(all()).toEqual([100, 100, 100, 100]); expect(mc.root().bank!.balance).toBe(0); expect(mc.root().config!.cards!.double.shopStock).toBe(1); expect(P.flatMap((_, i) => names(i))).toEqual([])
  // 黑市：任何級數、自訂價；扣黑市庫存；玩家記錄唔寫係咩卡
  await mc.api.buyCard(P[1], 'triple', 90); await synced(); expect([bal(1), mc.root().bank!.balance, mc.root().config!.cards!.triple.blackStock]).toEqual([10, 90, 0])
  expect(Object.values(mc.root().ledger!).some((e) => e.pid === P[1] && e.reason === '黑市交易')).toBe(true)
  await expect(mc.api.buyCard(P[2], 'triple', 1)).rejects.toThrow('SOLD OUT'); await expect(mc.api.buyCard(P[1], 'priority', 50)).rejects.toThrow('唔夠幣')
  await mc.api.resetProgress(); await synced(); expect(mc.root().config!.cards!.triple.blackStock).toBe(1); expect([mc.root().bank, names(1)]).toEqual([undefined, []])
})
test('倍數卡：MC 確認先生效、只作用一次、獎項唔受影響、撤回會退返', async () => {
  await mc.api.setPhase('individual'); await mc.api.setGame('i3'); await synced()
  const d = await give(0, 'double'), t = await give(0, 'triple')
  await ph[0].api.useCard(P[0], d); await synced(); expect(names(0).length).toBe(2)
  await expect(ph[0].api.useCard(P[0], t)).rejects.toThrow('一張倍數卡')
  expect(ok(await Promise.allSettled([mc.api.approveUse(d), ph[1].api.approveUse(d)]))).toBe(1); await synced()
  expect(names(0)).toEqual(['triple']); expect(mc.root().players![P[0]].activeMultiplier!.value).toBe(2)
  await expect(ph[0].api.useCard(P[0], t)).rejects.toThrow('一張倍數卡')
  await mc.api.adjust([P[0]], 10, '手動'); await synced(); expect(bal(0)).toBe(110)
  await mc.api.settleGame({ [P[0]]: 1, [P[1]]: 2 }); await synced(); expect([bal(0), bal(1)]).toEqual([210, 130]); expect(mc.root().players![P[0]].activeMultiplier).toBeUndefined()
  expect(soloScores(mc.root())[P[0]]).toBe(60) // 名次參考唔計倍數
  await mc.api.undoGame('i3'); await synced(); expect([bal(0), bal(1)]).toEqual([110, 100]); expect(mc.root().players![P[0]].activeMultiplier!.value).toBe(2)
  await mc.api.setPhase('results'); await mc.api.giveAward('a1', 'X', [P[0]]); await synced(); expect(bal(0)).toBe(140); expect(mc.root().players![P[0]].activeMultiplier!.value).toBe(2)
  // 獎項公佈緊用唔到；播完先得。唔批：張卡退返，仲用得
  const e = await give(1, 'triple'); await expect(ph[1].api.useCard(P[1], e)).rejects.toThrow(); skewAll(30000)
  const x = await give(1, 'double'); await mc.api.setPhase('team'); await synced(); await ph[1].api.useCard(P[1], x); await synced(); await mc.api.rejectUse(x); await synced(); expect(cardBlock(mc.root(), P[1], x, Date.now() + 30000)).toBeNull()
})
test('偷幣、打劫、劫富濟貧：唔可以揀自己、唔夠就攞晒、同一張卡只用到一次', async () => {
  await mc.api.adjust([P[1]], -85, 'x'); await synced(); const s = await give(0, 'steal')
  await expect(ph[0].api.useCard(P[0], s, P[0])).rejects.toThrow('第二個')
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now()), two = [ph[0].api.useCard(P[0], s, P[1]), ph[2].api.useCard(P[0], s, P[1])]; clock.mockRestore()
  expect(ok(await Promise.allSettled(two))).toBe(1); await synced(); expect(all()).toEqual([115, 0, 100, 100]); expect(names(0)).toEqual([])
  const row = Object.entries(mc.root().ledger!).find(([k]) => k === `card_${s}_a`)!; await mc.api.undo(row[0]); await synced(); expect(all()).toEqual([100, 15, 100, 100])
  // 有卡就搶卡，等確認嗰張搶唔走；冇卡就偷 20
  await mc.api.setPhase('individual'); await synced()
  const pend = await give(2, 'double'); await ph[2].api.useCard(P[2], pend); await synced(); await give(2, 'xray')
  await ph[0].api.useCard(P[0], await give(0, 'robbery'), P[2]); await synced(); expect(names(0)).toEqual(['xray']); expect(names(2)).toEqual(['double']); expect(bal(2)).toBe(100)
  await ph[0].api.useCard(P[0], await give(0, 'robbery'), P[2]); await synced(); expect([bal(0), bal(2)]).toEqual([120, 80])
  await expect(ph[0].api.useCard(P[0], await give(0, 'robin_hood'))).rejects.toThrow('第 I 名')
  await ph[3].api.useCard(P[3], await give(3, 'robin_hood')); await synced(); expect([bal(0), bal(3)]).toEqual([70, 150])
  expect(mc.root().bank).toBeUndefined()
})
test('暗拍用卡：時機、減時加時、透視、主導權、優先特權、投標中唔可以郁幣', async () => {
  await mc.api.setPhase('sealed'); await synced(); const iid: Record<string, string> = {}
  for (const c of ['minus_time', 'plus_time', 'xray', 'control', 'steal'] as CardId[]) iid[c] = await give(0, c)
  await expect(ph[0].api.useCard(P[0], iid.xray)).rejects.toThrow('投標中')
  const g = Object.entries(mc.root().gifts!).find(([, x]) => x.ownerPid === P[0])![0].slice(1)
  await ph[0].api.useCard(P[0], iid.control, g); await synced(); await mc.api.nextGift(); await synced()
  const id = mc.root().state!.sealedRound!, rd = () => mc.root().sealed![id]; expect(rd().giftNo).toBe(+g); expect(mc.root().state!.nextGift).toBeUndefined()
  await expect(ph[0].api.useCard(P[0], await give(0, 'control'), g)).rejects.toThrow('兩輪之間')
  await mc.api.startBidding(id); await synced(); const was = rd().deadline!
  await ph[0].api.useCard(P[0], iid.plus_time); await synced(); expect(rd().deadline).toBe(was + 10000)
  await ph[0].api.useCard(P[0], iid.xray); await synced(); expect(mc.root().cardUses![iid.xray].round).toBe(id)
  await mc.api.setShop(true); await synced(); await expect(ph[0].api.useCard(P[0], iid.steal, P[1])).rejects.toThrow('投標緊'); await expect(ph[1].api.buyCard(P[1], 'xray')).rejects.toThrow('投標緊')
  await give(1, 'priority'); await ph[1].api.bid(id, P[1], 30); await ph[2].api.bid(id, P[2], 30); await ph[3].api.bid(id, P[3], 10)
  await ph[0].api.useCard(P[0], iid.minus_time); await synced(); expect(rd().deadline! - Date.now()).toBeLessThanOrEqual(5000)
  skewAll(6000); await mc.api.settle(id); await synced()
  expect([rd().status, rd().result!.winnerPid, rd().result!.priority, bal(1), names(1)]).toEqual(['sold', P[1], P[1], 70, []])
  await expect(ph[0].api.useCard(P[0], iid.steal, P[2])).rejects.toThrow('公佈緊')
  expect(earned(mc.root(), P[1], Date.now() + 60000)).toBe(100)
})
test('優先特權：兩個人都有就由 MC 喺佢哋之中揀', async () => {
  await mc.api.setPhase('sealed'); await mc.api.nextGift(); await synced(); const id = mc.root().state!.sealedRound!, el = eligible(mc.root(), mc.root().sealed![id].giftNo).map((p) => P.indexOf(p))
  await give(el[0], 'priority'); await give(el[1], 'priority'); await mc.api.startBidding(id); await synced(); for (const i of el) await ph[i].api.bid(id, P[i], 20)
  await synced(); await mc.api.settle(id); await synced(); expect(mc.root().sealed![id].result!.tie!.sort()).toEqual([P[el[0]], P[el[1]]].sort())
  await mc.api.breakTie(id, P[el[1]]); await synced(); expect([names(el[0]), names(el[1]), bal(el[1])]).toEqual([['priority'], [], 80])
})
test('道具降臨：30 張、同一張得一個人攞到、每人最多 3 張、卡會入背包', async () => {
  const l = dealItems(DEFAULT_DIST); expect(TIERS.map((t) => l.filter((c) => CARDS[c].tier === t).length)).toEqual([18, 9, 3])
  await mc.api.setPhase('item_drop'); await mc.api.startItemDrop(); await synced()
  await expect(ph[0].api.claimItem(P[0], 's0')).rejects.toThrow('倒數')
  skewAll(3500); expect(ok(await Promise.allSettled(ph.map((c, i) => c.api.claimItem(P[i], 's0'))))).toBe(1)
  // 四個人同時連撳 6 張
  const rs = await Promise.allSettled(ph.flatMap((c, i) => [1, 2, 3, 4, 5, 6].map((k) => c.api.claimItem(P[i], `s${i * 6 + k}`)))); await synced()
  expect(rs.filter((r) => r.status === 'rejected' && !/每人最多/.test(r.reason.message))).toEqual([]) // 冇人因為連撳而失咗張卡
  const slots = Object.entries(mc.root().itemDrop!.slots); expect(P.map((p) => slots.filter(([, s]) => s.pid === p).length)).toEqual([3, 3, 3, 3])
  for (const [k, s] of slots) if (s.pid && !s.given) await mc.api.creditItem(k)
  for (const [k, s] of slots) if (s.pid) await mc.api.creditItem(k).catch(() => {})
  await synced(); expect(P.map((_, i) => names(i).length)).toEqual([3, 3, 3, 3]); expect(slots.filter(([, s]) => s.pid && !s.given).length).toBe(0)
  skewAll(40000); await expect(ph[0].api.claimItem(P[0], 's29')).rejects.toThrow('時間到')
})
test('跌落：最快答啱嗰個、每題最多一次；跌落表比例；裝扮；派幣權重', async () => {
  let n = 0; const seq = () => ((n = (n * 16807 + 7) % 2147483647) / 2147483647), hit = { I: 0, II: 0, III: 0 }
  n = 42; for (let i = 0; i < 4000; i++) hit[CARDS[rollCard(DEFAULT_DROP, seq)].tier]++
  expect(hit.I / 4000).toBeCloseTo(0.7, 1); expect(hit.II / 4000).toBeCloseTo(0.25, 1); expect(hit.III / 4000).toBeCloseTo(0.05, 1)
  await mc.api.setPhase('individual'); await mc.api.setGame('i2'); await mc.api.saveWeights('i2', { ...weightsOf(mc.root(), 'i2'), first: 60, dropRate: 1 })
  await mc.api.addQuestions(SAMPLE_QUESTIONS.slice(0, 1)); await synced(); await mc.api.openQuiz('all', 20, 'phone'); await synced(); await mc.api.nextQuestion(); await synced()
  const a = mc.root().quiz!.items.q1.answer
  await expect(ph[0].api.quizDrop('q1')).resolves.toBeUndefined(); expect(mc.root().quiz!.drops).toBeUndefined()
  await new Promise((r) => setTimeout(r, Math.max(0, mc.root().quiz!.startAt! - Date.now()) + 50)) // 規則用伺服器時間，要真係等
  await ph[0].api.answer('q1', P[0], (a + 1) % 4, 100); await ph[1].api.answer('q1', P[1], a, 900); await ph[2].api.answer('q1', P[2], a, 500); await ph[3].api.answer('q1', P[3], a, 800); await synced()
  expect(ok(await Promise.allSettled([mc.api.quizDrop('q1'), ph[0].api.quizDrop('q1')]))).toBeGreaterThan(0); await synced()
  expect(P.map((_, i) => names(i).length)).toEqual([0, 0, 1, 0]); expect(mc.root().quiz!.drops!.q1).toBe(P[2])
  await mc.api.payQuiz(); await synced(); expect(bal(2)).toBe(160)
  await expect(ph[0].api.setLook(P[0], 'frame', 'snow')).rejects.toThrow('未解鎖'); await ph[0].api.setLook(P[0], 'frame', 'gold'); await mc.api.setShop(true); await synced()
  await ph[0].api.buyLook(P[0], 'snow'); await synced(); expect([bal(0), mc.root().players![P[0]].frame, mc.root().bank!.balance]).toEqual([80, 'snow', 20])
  await expect(ph[0].api.setLook(P[0], 'theme', 'wine')).rejects.toThrow('未解鎖'); await ph[2].api.buyLook(P[2], 'vip'); await synced(); await ph[2].api.setLook(P[2], 'theme', 'wine')
  expect(soloTop3(mc.root(), P[2], Date.now())).toBe(false) // 個人賽未玩完
})
test('環節：獎金賽獨立；舊資料開得；題庫匯入', async () => {
  expect(gamesOf(mc.root(), 'individual').map(([id]) => id)).toEqual(['i1', 'i2', 'i3', 'i4'])
  await mc.api.setPhase('bonus'); await synced(); expect(mc.root().state!.gameId).toBe('i5')
  await set(ref(mc.db, 'config/cards'), null); await mc.api.ensureInit(); await synced(); expect(mc.root().config!.cards!.steal.shopPrice).toBe(70)
  await expect(mc.api.importBanks({ questions: [{ type: 'text', text: 'x' }] })).rejects.toThrow('冇啱用')
  const before = Object.keys(mc.root().questions ?? {}).length
  await mc.api.importBanks({ questions: { a: { ...SAMPLE_QUESTIONS[1], order: 1 }, bad: { type: 'image', text: 'x', answer: 'a', wrong: ['b', 'c', 'd'], image: 'javascript:1' } }, wordBanks: { t3: '跳舞\n游水' } }); await synced()
  expect(Object.keys(mc.root().questions!).length).toBe(before + 1); expect(mc.root().wordBanks!.t3).toContain('游水')
})
test('斷網再連會跟返而家嘅環節；換手機後幣同背包都喺度', async () => {
  const c = ph[2], before = c.root().state!.phase; goOffline(c.db)
  await mc.api.setPhase('item_drop'); await until(() => mc.root().state!.phase === 'item_drop'); expect(c.root().state!.phase).toBe(before)
  goOnline(c.db); await until(() => c.root().state!.phase === 'item_drop')
  await mc.api.adjust([P[1]], 25, 'x'); await give(1, 'priority')
  expect(await ph[0].api.login(' p1 ', '✦', 'new-phone')).toBe('pending'); await synced(); await mc.api.approveDevice(P[1]); await synced()
  expect([mc.root().players![P[1]].deviceUid, bal(1), names(1)]).toEqual(['new-phone', 125, ['priority']])
})
