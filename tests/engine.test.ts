import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, getDatabase, onValue, ref, set } from 'firebase/database'
import { createApi, type Api } from '../src/lib/api'
import { SAMPLE_QUESTIONS } from '../src/lib/defaults'
import { awardHint, gameDone, teamWins, cleanTitle, quizBoard, quizPhase, quizPoints, titleKey, bombsLeft, gameKind, huntStatus, reactionBoard, chanceDelta, eligible, giftOf, ranking, sealedPlan, settleChoice, shownBalance, soloScores, wonGift } from '../src/lib/logic'
import { drawOne, usesDraw, photoBoard, podium, spyBoard, spyPhase, spyTally, spyVoters } from '../src/lib/logic'
import type { Root } from '../src/lib/types'

const NS = Date.now()
interface Client { app: FirebaseApp; api: Api; uid: string; root: () => Root; db: any; skew: number }
const clients: Client[] = []
async function client(name: string): Promise<Client> {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-xmas', databaseURL: `http://127.0.0.1:9000?ns=test-${NS}` }, name)
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = getDatabase(app); connectDatabaseEmulator(db, '127.0.0.1', 9000)
  const uid = (await signInAnonymously(auth)).user.uid
  let root: Root = {}
  await new Promise<void>((ok) => onValue(ref(db), (s) => { root = s.val() ?? {}; ok() }))
  const c: Client = { app, uid, db, root: () => root, skew: 0, api: null as any }
  c.api = createApi(db, () => root, () => Date.now() + c.skew)
  clients.push(c)
  return c
}
const until = async (f: () => unknown) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 25)) } throw new Error('timeout: ' + f) }
let mc: Client, ph: Client[]
const pidOf = (n: string) => Object.entries(mc.root().players ?? {}).find(([, p]) => p.name === n)![0]
const bal = (pid: string) => mc.root().players![pid].balance
const round = () => mc.root().sealed![mc.root().state!.sealedRound!]
const synced = async () => { await set(ref(mc.db, 'ping'), Math.random()); const v = (mc.root() as any).ping; await until(() => clients.every((c) => (c.root() as any).ping === v)) }

beforeAll(async () => { mc = await client('mc'); ph = await Promise.all(Array.from({ length: 10 }, (_, i) => client('p' + i))) })
afterAll(() => Promise.all(clients.map((c) => deleteApp(c.app))))
beforeEach(async () => { await mc.api.wipe(); await synced() })
async function join(n = 10) {
  if (n !== 10) { await mc.api.setConfig({ playerCount: n }); await synced() }
  await Promise.all(ph.slice(0, n).map((c, i) => c.api.login('P' + i, '✦', c.uid)))
  await synced()
  const pids = Array.from({ length: n }, (_, i) => pidOf('P' + i))
  await Promise.all(ph.slice(0, n).map((c, i) => c.api.registerGift(pids[i], ['a' + i, 'b', 'c'], 0)))
  await synced()
  return pids
}

test('10 人同時登入登記，號碼唔重複；第 11 個冇號碼', async () => {
  const pids = await join()
  expect(new Set(pids).size).toBe(10)
  expect(Object.keys(mc.root().gifts!).map((k) => +k.slice(1)).sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  await expect(ph[0].api.registerGift(pids[0], ['x', 'y', 'z'], 0)).rejects.toThrow('已經登記')
  await expect(ph[0].api.registerGift('other', ['x', 'y', 'z'], 0)).rejects.toThrow('號碼派晒')
  expect(Object.values(mc.root().ledger!).filter((e) => e.reason === '開局').length).toBe(10)
})

test('同名同時登入只會有一個玩家；換裝置要批准', async () => {
  const r = await Promise.all([ph[0].api.login('Bev', '✦', ph[0].uid), ph[1].api.login('  bEV ', '☾', ph[1].uid)])
  await synced()
  expect(r.sort()).toEqual(['joined', 'pending'])
  expect(Object.keys(mc.root().players!).length).toBe(1)
  const pid = Object.keys(mc.root().players!)[0], q = mc.root().deviceRequests![pid].uid
  expect(mc.root().players![pid].deviceUid).not.toBe(q)
  await mc.api.approveDevice(pid)
  expect(mc.root().players![pid].deviceUid).toBe(q)
  expect(mc.root().deviceRequests).toBeUndefined()
  expect(() => mc.api.rename(pid, ' ')).toThrow()
})

test('預先加名單，玩家打名直接入', async () => {
  expect(await mc.api.addPlayers(['Una', 'una ', 'Rb'])).toBe(2); await synced()
  expect(await ph[0].api.login('UNA', '☾', ph[0].uid)).toBe('joined'); await synced()
  expect(mc.root().players![pidOf('Una')].deviceUid).toBe(ph[0].uid)
})

test('錢包：夾到 0、撤回、兩部 admin 同時撤回只退一次', async () => {
  const [a, b] = await join(2)
  expect(await mc.api.adjust([a, b], -150, 'x')).toEqual(['P0', 'P1'])
  expect(bal(a)).toBe(0); await synced()
  const id = Object.entries(mc.root().ledger!).find(([, e]) => e.pid === a && e.reason === 'x')![0]
  const rs = await Promise.allSettled([mc.api.undo(id), ph[1].api.undo(id)])
  await synced()
  expect(rs.filter((r) => r.status === 'fulfilled').length).toBe(1)
  expect(bal(a)).toBe(100)
  expect(() => mc.api.rename(a, 'p1')).toThrow('已經有人用')
})

test('明拍：唔夠幣無效；取消成交退幣', async () => {
  const [a] = await join(2)
  await expect(mc.api.sellLot('相機', a, 101)).rejects.toThrow('出價無效')
  await mc.api.sellLot('相機', a, 80); expect(bal(a)).toBe(20)
  const lot = Object.keys(mc.root().swapLots!)[0]
  await mc.api.undo('lot_' + lot)
  expect(bal(a)).toBe(100); expect(mc.root().swapLots![lot].cancelled).toBe(true)
  await expect(mc.api.cancelLot(lot)).rejects.toThrow()
})

test('2 選 1 結算表', () => {
  const pl: any = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['p' + i, { balance: 101 }]))
  const picks = (n: number): any => Object.fromEntries(Array.from({ length: n }, (_, i) => ['p' + i, { option: 'A' }]))
  const o = { top: ['p0'], bottom: ['p9'], threshold: 6 }
  const c1 = settleChoice(1, pl, { p0: { option: 'A', ts: 0 }, p1: { option: 'A', ts: 0 }, p9: { option: 'B', ts: 0 } }, o).payouts
  expect([c1.p0, c1.p1, c1.p9, c1.p5]).toEqual([40, 10, 60, 10])
  const c2 = (n: number) => { const p = settleChoice(2, pl, picks(n), o).payouts; return [p.p0, p.p9] }
  expect([c2(10), c2(9), c2(6), c2(5)]).toEqual([[100, 100], [40, 70], [40, 70], [0, 20]])
  expect(['×2', '×1.5', '+80', '+30', '÷2', '歸零'].map((c) => chanceDelta(c, 101))).toEqual([101, 50, 80, 30, -51, -71])
  expect(settleChoice(3, pl, {}, o).payouts.p0).toBe(30)
})

test('2 選 1 流程：截止後揀唔到、揭曉、撤回再揭', async () => {
  const [a, b] = await join(2)
  await expect(ph[0].api.pick(1, a, 'A')).rejects.toThrow()
  await mc.api.startChoice(1, 0); await ph[0].api.pick(1, a, 'A'); await ph[0].api.pick(1, a, 'B')
  mc.skew = -1000; await mc.api.closeChoice(1); mc.skew = 0
  await expect(ph[1].api.pick(1, b, 'A')).rejects.toThrow(); await synced()
  await mc.api.revealChoice(1, [a], []); expect(bal(a)).toBe(110)
  expect(shownBalance(mc.root(), a, Date.now())).toBe(100) // 未翻牌唔劇透
  await expect(mc.api.revealChoice(1, [], [a])).rejects.toThrow('已經揭曉')
  await mc.api.undoReveal(1); expect(bal(a)).toBe(100)
  await mc.api.revealChoice(1, [], [a]); expect([bal(a), bal(b)]).toEqual([160, 110])
})

test('個人賽參考分唔計獎金賽同撤回', async () => {
  const [a] = await join(2)
  await mc.api.setPhase('individual'); await mc.api.adjust([a], 50, 'I')
  await mc.api.setGame('i5'); await mc.api.adjust([a], 70, 'QR')
  expect(soloScores(mc.root())[a]).toBe(50)
  expect(ranking(mc.root(), Date.now() + 9e5)[0].pid).toBe(a)
})

async function play(bids: Record<number, number>, pids: string[]) {
  await mc.api.nextGift()
  const id = mc.root().state!.sealedRound!
  if (round().status !== 'shown') return id
  await mc.api.startBidding(id); await synced()
  for (const i in bids) await ph[+i].api.bid(id, pids[+i], bids[i]).catch(() => {})
  await synced()
  return id
}
test('暗拍：超額 / 過時被 server 擋；兩部 admin 同時結算只扣一次', async () => {
  const pids = await join(3)
  await mc.api.nextGift(); const id = mc.root().state!.sealedRound!; await synced()
  const [x, y] = eligible(mc.root(), round().giftNo), cx = ph[pids.indexOf(x)], cy = ph[pids.indexOf(y)]
  await expect(cx.api.bid(id, x, 10)).rejects.toThrow() // 未開始
  await mc.api.startBidding(id); await synced()
  expect(() => cx.api.bid(id, x, 101)).toThrow('唔夠幣')
  await expect(set(ref(cx.db, `sealed/${id}/bids/${x}`), { amount: 101, ts: 0 })).rejects.toThrow()
  await cx.api.bid(id, x, 30); await cx.api.bid(id, x, 60); await cy.api.bid(id, y, 40); await synced()
  await Promise.allSettled([mc.api.settle(id), ph[2].api.settle(id)]); await synced()
  expect(round().result!.winnerPid).toBe(x); expect(bal(x)).toBe(40); expect(bal(y)).toBe(100)
  expect(round().result!.ordered!.map((o) => o.amount)).toEqual([40, 60])
  await expect(cy.api.bid(id, y, 90)).rejects.toThrow()
  await mc.api.undo('sealed_' + id); expect(bal(x)).toBe(100); expect(wonGift(mc.root(), x)).toBeNull()
})
test('暗拍：平手揀贏家', async () => {
  const pids = await join(3)
  const id = await play({ 0: 50, 1: 50, 2: 50 }, pids)
  await expect(mc.api.nextGift()).rejects.toThrow('今輪未完')
  await mc.api.setPhase('unwrap'); await mc.api.setPhase('sealed'); expect(mc.root().state!.sealedRound).toBe(id)
  await mc.api.settle(id); expect(round().status).toBe('tie')
  const owner = mc.root().gifts!['g' + round().giftNo].ownerPid
  expect(round().result!.tie).toHaveLength(2) // 送禮人唔計
  await expect(mc.api.breakTie(id, owner)).rejects.toThrow()
  const w = round().result!.tie![1]; await mc.api.breakTie(id, w); expect(bal(w)).toBe(50)
})
test('暗拍：全部放棄 → 流拍排尾', async () => {
  const pids = await join(3)
  const id = await play({ 0: 0 }, pids), no = round().giftNo
  await mc.api.settle(id)
  expect(mc.root().gifts!['g' + no].status).toBe('queued')
  for (let i = 0; i < 20; i++) expect((sealedPlan(mc.root()) as any).giftNo).not.toBe(no)
})
test('暗拍全程隨機跑多次：人人一份、冇人攞自己份、數啱', async () => {
  let swaps = 0
  for (let t = 0; t < 12; t++) {
    await mc.api.wipe(); await synced()
    const n = t % 2 ? 3 : 4, pids = await join(n)
    for (let k = 0; k < 40 && sealedPlan(mc.root()).kind !== 'done'; k++) {
      const plan = sealedPlan(mc.root()).kind
      const id = await play(Object.fromEntries(pids.map((_, i) => [i, Math.floor(Math.random() * 4) * 10])), pids)
      if (plan === 'swap') {
        swaps++
        const before = JSON.stringify(mc.root().gifts)
        await mc.api.cancelSealed(id); expect(sealedPlan(mc.root()).kind).toBe('swap'); await mc.api.nextGift()
        expect(Object.values(JSON.parse(before)).map((g: any) => g.winnerPid)).toEqual(Object.values(mc.root().gifts!).map((g) => g.winnerPid))
      }
      if (round().status === 'bidding') { await mc.api.settle(id); if (round().status === 'tie') await mc.api.breakTie(id, round().result!.tie![0]) }
      await synced()
    }
    for (const p of pids) {
      const w = wonGift(mc.root(), p); expect(w).not.toBeNull(); expect(w![1].ownerPid).not.toBe(p)
      expect(giftOf(mc.root(), p)).not.toBeNull()
      expect(bal(p)).toBe(Object.values(mc.root().ledger!).filter((e) => e.pid === p).reduce((s, e) => s + e.amount, 0))
    }
  }
  console.log('swap cases hit:', swaps)
}, 120000)
test('反應力：每回合只計第一下、冇撳當 999、同分同獎、只派一次', async () => {
  const [a, b, c, d] = await join(4)
  await mc.api.setPhase('individual'); await mc.api.setGame('i1'); await synced()
  await expect(ph[0].api.tapReaction('r1', a, 200)).rejects.toThrow() // 未開始
  await mc.api.startReaction(1); await synced()
  await ph[0].api.tapReaction('r1', a, 200)
  await expect(ph[0].api.tapReaction('r1', a, 100)).rejects.toThrow()
  await expect(ph[0].api.tapReaction('r2', a, 100)).rejects.toThrow()
  await ph[1].api.tapReaction('r1', b, 5000); await synced()
  await expect(mc.api.payReaction()).rejects.toThrow('未完')
  expect(mc.root().reaction!.times!.r1[b]).toBe(999)
  await ph[2].api.tapReaction('r1', c, 200); await ph[3].api.tapReaction('r1', d, 300); await synced()
  await mc.api.startReaction(2); await synced()
  await ph[0].api.tapReaction('r2', a, 300); await ph[2].api.tapReaction('r2', c, 300); await ph[3].api.tapReaction('r2', d, 400); await synced()
  const later = Date.now() + 9e4, bd = reactionBoard(mc.root(), later)
  expect(bd.map((x) => [x.pid, x.avg, x.rank, x.played]).sort()).toEqual([[a, 250, 1, true], [b, 999, 4, false], [c, 250, 1, true], [d, 350, 3, true]].sort())
  for (const x of [mc, ph[3]]) x.skew = 9e4
  const rs = await Promise.allSettled([mc.api.payReaction(), ph[3].api.payReaction()]); for (const x of [mc, ph[3]]) x.skew = 0
  await synced()
  expect(rs.filter((r) => r.status === 'fulfilled').length).toBe(1)
  expect([a, b, c, d].map(bal)).toEqual([150, 100, 150, 120]); expect(soloScores(mc.root())[a]).toBe(50)
  await mc.api.startReaction(1, true); expect(mc.root().reaction!.times).toBeUndefined(); expect(mc.root().reaction!.paid).toBeUndefined()
  expect(gameKind('i1', { name: '', type: 'individual', rounds: 5, ruleText: '', order: 1 })).toBe('reaction') // M1 舊資料
})
test('獎金賽：15 個 QR、先到先得、×2、炸彈、收手、時間到', async () => {
  const pids = await join(4), [a, b, c, d] = pids
  expect(() => mc.api.startHunt(60)).toThrow('未有 QR')
  await mc.api.createQr(); await synced()
  const by = (t: string, v = 0) => Object.entries(mc.root().qr!).filter(([, q]) => q.type === t && q.value === v).map(([k]) => k)
  expect([by('coin', 10), by('coin', 20), by('coin', 50), by('double'), by('card'), by('bomb'), by('empty')].map((x) => x.length)).toEqual([4, 3, 2, 1, 1, 3, 1])
  const [ten] = by('coin', 10), [fifty, fifty2] = by('coin', 50), [bomb, bomb2] = by('bomb')
  await expect(ph[0].api.claimQr(a, ten)).rejects.toThrow('未開始')
  await mc.api.startHunt(60); await synced()
  await expect(ph[0].api.claimQr(a, 'nope')).rejects.toThrow('唔係')
  const race = await Promise.allSettled(pids.map((p, i) => ph[i].api.claimQr(p, fifty))); await synced()
  expect(race.filter((r) => r.status === 'fulfilled').length).toBe(1)
  const w = race.findIndex((r) => r.status === 'fulfilled'), W = pids[w], [L, M] = [0, 1, 2, 3].filter((i) => i !== w)
  await expect(ph[w].api.claimQr(W, fifty)).rejects.toThrow('scan 過')
  expect((await ph[w].api.claimQr(W, by('double')[0])).pool).toBe(100)
  await Promise.allSettled([ph[w].api.cashOut(W), mc.api.cashOut(W)]); await synced()
  expect(bal(W)).toBe(200); expect(soloScores(mc.root())[W]).toBeUndefined()
  await expect(ph[w].api.claimQr(W, ten)).rejects.toThrow('收手')
  await ph[L].api.claimQr(pids[L], fifty2); expect((await ph[L].api.claimQr(pids[L], bomb)).pool).toBe(0); await synced()
  await expect(ph[L].api.claimQr(pids[L], ten)).rejects.toThrow('出局'); await ph[L].api.cashOut(pids[L]); expect(bal(pids[L])).toBe(100)
  expect(bombsLeft(mc.root())).toBe(2)
  await Promise.all([ph[M].api.claimQr(pids[M], ten), ph[M].api.claimQr(pids[M], by('empty')[0])]); await synced()
  mc.skew = -1000; await mc.api.endHunt(); mc.skew = 0; await synced()
  expect(huntStatus(mc.root(), Date.now())).toBe('over')
  await expect(ph[M].api.claimQr(pids[M], bomb2)).rejects.toThrow('完咗')
  ph[M].skew = -5000; await expect(ph[M].api.claimQr(pids[M], bomb2)).rejects.toThrow(); ph[M].skew = 0 // 手機時間呃唔到 server
  await mc.api.cashOut(pids[M]); expect(bal(pids[M])).toBe(110)
  const qr = JSON.stringify(mc.root().qr); await mc.api.resetProgress(); expect(mc.root().hunt).toBeUndefined()
  await mc.api.wipe(); expect(JSON.stringify(mc.root().qr)).toBe(qr) // 印咗嘅紙仲用得
  await set(ref(mc.db, 'qr'), null)
})
test('問答：出題、只可以答一次、過時、計分、派幣一次、重玩', async () => {
  const [a, b, c] = await join(3)
  await mc.api.setPhase('individual'); await mc.api.setGame('i2')
  expect(() => mc.api.openQuiz('song', 20, 'phone')).toThrow('未有')
  const song = (n: number) => ({ type: 'song' as const, text: '呢首係咩歌？', answer: '歌' + n, wrong: ['x', 'y', 'z'], song: { trackId: n, title: '歌' + n, artist: 'A', url: 'u' } })
  await mc.api.addQuestions([SAMPLE_QUESTIONS[0], song(1), song(2)]); await synced()
  expect(() => mc.api.saveQuestion(null, { ...song(3), wrong: ['x', 'x', 'y'], order: 1 })).toThrow('重複')
  await mc.api.openQuiz('song', 20, 'phone'); await synced()
  const q = () => mc.root().quiz!, right = () => q().items[q().key].answer
  expect(q().total).toBe(2); expect(q().items.q1.options).toHaveLength(4); expect(q().items.q1.options[q().items.q1.answer]).toBe('歌1')
  expect(quizPhase(mc.root(), Date.now())).toBe('lobby')
  await expect(ph[0].api.answer('q1', a, 0, 100)).rejects.toThrow()
  await mc.api.nextQuestion(); await synced()
  expect(quizPhase(mc.root(), Date.now())).toBe('ready'); expect(() => mc.api.nextQuestion()).toThrow('今題未完')
  await expect(ph[0].api.answer('q1', a, right(), 0)).rejects.toThrow() // 未開始唔俾答
  await new Promise((r) => setTimeout(r, 3050))
  await ph[0].api.answer('q1', a, right(), 2000)
  await expect(ph[0].api.answer('q1', a, right(), 0)).rejects.toThrow()
  await expect(ph[1].api.answer('q1', b, 4, 0)).rejects.toThrow()
  await ph[1].api.answer('q1', b, (right() + 1) % 4, 10); await synced()
  expect(quizPhase(mc.root(), Date.now() + 500)).toBe('open'); expect(quizBoard(mc.root(), Date.now() + 500)[0].score).toBe(0) // 未揭唔計分
  mc.skew = -2000; await mc.api.closeQuestion(); mc.skew = 0; await synced()
  await expect(ph[2].api.answer('q1', c, right(), 10)).rejects.toThrow()
  expect(quizPhase(mc.root(), Date.now())).toBe('reveal')
  expect(Object.fromEntries(quizBoard(mc.root(), Date.now()).map((x) => [x.pid, [x.score, x.rank]]))).toEqual({ [a]: [950, 1], [b]: [0, 2], [c]: [0, 2] })
  mc.skew = -3100; await mc.api.replayQuestion(); mc.skew = 0; await synced(); expect(q().answers).toBeUndefined()
  await Promise.all([a, b, c].map((p, i) => ph[i].api.answer('q1', p, right(), i * 1000))); await synced()
  expect(quizPhase(mc.root(), Date.now())).toBe('reveal') // 齊人即揭
  await expect(mc.api.payQuiz()).rejects.toThrow('未玩完')
  await mc.api.nextQuestion(); await set(ref(mc.db, 'quiz/startAt'), Date.now() - 100); await synced()
  await Promise.all([a, b, c].map((p, i) => ph[i].api.answer('q2', p, i === 2 ? (right() + 1) % 4 : right(), 1000))); await synced()
  const rs = await Promise.allSettled([mc.api.payQuiz(), ph[0].api.payQuiz()]); await synced()
  expect(rs.filter((r) => r.status === 'fulfilled').length).toBe(1)
  expect([a, b, c].map(bal)).toEqual([150, 130, 120]); expect(() => mc.api.nextQuestion()).toThrow('玩晒')
  const [first] = Object.entries(mc.root().questions!).sort((x, y) => x[1].order - y[1].order)
  await mc.api.moveQuestion(first[0], 1); expect(mc.root().questions![first[0]].order).toBe(2)
  await mc.api.resetProgress(); expect(mc.root().quiz).toBeUndefined()
  await mc.api.wipe(); expect(Object.keys(mc.root().questions!)).toHaveLength(3) // 題庫保留
  await set(ref(mc.db, 'questions'), null)
})
test('計分同歌名清理', () => {
  expect([quizPoints(true, 0, 20), quizPoints(true, 20000, 20), quizPoints(true, 99999, 20), quizPoints(false, 0, 20)]).toEqual([1000, 500, 500, 0])
  expect(cleanTitle('最佳損友 (Live) - Remastered 2020')).toBe('最佳損友'); expect(cleanTitle('Shall We Talk')).toBe('Shall We Talk')
  expect(titleKey('K歌之王 (粵語)')).toBe(titleKey('K歌之王')); expect(cleanTitle('(What) ')).toBe('(What)')
  for (const q of SAMPLE_QUESTIONS) expect(new Set([q.answer, ...q.wrong]).size).toBe(4)
})
test('每局結果同獎項：派一次、×2、撤回再派、錢包撤回過唔會退兩次', async () => {
  const [a, b, c] = await join(3), all = () => [a, b, c].map(bal)
  await mc.api.setTeam(a, 'red'); await mc.api.setTeam(b, 'red'); await mc.api.setTeam(c, 'white')
  await mc.api.setPhase('individual'); await mc.api.setGame('i3'); await synced()
  // 同一毫秒撳：時間一樣都只可以成功一次
  const same = async (f: () => Promise<unknown>[]) => { const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now()), l = f(); clock.mockRestore(); const r = await Promise.allSettled(l); await synced(); return r }
  const rs = await same(() => [mc.api.settleGame({ [a]: 1, [b]: 2 }, 2), ph[0].api.settleGame({ [c]: 1 }, 2)])
  const aw = await same(() => [mc.api.giveAward('a2', 'X', [a]), ph[0].api.giveAward('a2', 'X', [b])])
  expect(aw.filter((r) => r.status === 'fulfilled').length).toBe(1); await mc.api.undoAward('a2'); await synced()
  expect(rs.filter((r) => r.status === 'fulfilled').length).toBe(1)
  await mc.api.undoGame('i3'); await synced(); expect(gameDone(mc.root(), 'i3', Date.now())).toBe(false)
  await mc.api.settleGame({ [a]: 1, [b]: 2 }, 2); await synced()
  await expect(mc.api.settleGame({ [a]: 1 }, 1)).rejects.toThrow('已經派咗')
  expect(gameDone(mc.root(), 'i3', Date.now())).toBe(true); expect(awardHint(mc.root(), 'a1', Date.now())).toEqual([a])
  await mc.api.setPhase('team'); await synced(); const base = all()
  await mc.api.settleGame('red'); await synced(); expect(all()).toEqual([base[0] + 40, base[1] + 40, base[2]]); expect(teamWins(mc.root())).toEqual({ red: 1, white: 0 })
  await mc.api.undo(mc.root().results!.t1.ids![a]); await synced(); await mc.api.undoGame('t1'); await synced(); expect(all()).toEqual(base)
  await mc.api.settleGame('tie'); await synced(); expect(all()).toEqual(base); expect(teamWins(mc.root())).toEqual({ red: 0, white: 0 })
  await mc.api.stepGame(1); await synced(); expect(mc.root().state!.gameId).toBe('t2')
  await mc.api.setPhase('results'); await mc.api.showAward('a1', '個人 MVP'); await synced(); expect(mc.root().state!.award).toBe('a1')
  await mc.api.giveAward('a1', '個人 MVP', [a, b]); await synced(); expect(all()).toEqual([base[0] + 30, base[1] + 30, base[2]])
  expect(shownBalance(mc.root(), a, Date.now())).toBe(base[0]) // 大螢幕未揭之前手機唔劇透
  await expect(mc.api.giveAward('a1', '個人 MVP', [c])).rejects.toThrow('已經派咗')
  await mc.api.undoAward('a1'); await mc.api.giveAward('a1', '個人 MVP', [c]); await synced(); expect(all()).toEqual([base[0], base[1], base[2] + 30])
  await mc.api.resetProgress(); await synced(); expect([mc.root().results, mc.root().awards]).toEqual([undefined, undefined])
})
test('重置進度保留玩家同禮物', async () => {
  const pids = await join(3); const id = await play({ 0: 10, 1: 20, 2: 30 }, pids); await mc.api.settle(id)
  await mc.api.resetProgress()
  expect(pids.map(bal)).toEqual([100, 100, 100]); expect(mc.root().sealed).toBeUndefined()
  expect(Object.values(mc.root().gifts!).every((g) => g.status === 'open' && !g.winnerPid)).toBe(true)
  await mc.api.deletePlayer(pids[0]); expect(Object.keys(mc.root().gifts!).length).toBe(2)
})

const song = (n: number) => ({ trackId: n, title: 'S' + n, artist: 'A', url: 'u' + n })
test('臥底：人人跳一次、舞者唔可以投、只可以投舞者、每人一票、計分', async () => {
  const pids = await join()
  await mc.api.setPhase('individual'); await synced(); await mc.api.setGame('i4')
  await expect((async () => mc.api.openSpy())()).rejects.toThrow('未有題目')
  await mc.api.addTopics([{ name: 'T1', a: song(1), b: song(2) }, { name: 'T2', a: song(3), b: song(4) }]); await synced()
  await mc.api.openSpy(); await synced()
  const g1 = Object.keys(mc.root().spy!.rounds.r1.dancers), g2 = Object.keys(mc.root().spy!.rounds.r2.dancers)
  expect(g1.length).toBe(5); expect(new Set([...g1, ...g2])).toEqual(new Set(pids))
  const [t1] = Object.entries(mc.root().spyTopics!).find(([, t]) => t.name === 'T1')!
  // 將開始時間推前，唔使真係等 5 秒倒數
  const begin = async () => { mc.skew = -6000; await mc.api.startSpy(t1); mc.skew = 0; await synced() }
  await begin()
  const rd = mc.root().spy!.rounds.r1, spy = rd.spy!, v = spyVoters(mc.root(), 'r1')
  expect(g1).toContain(spy); expect(new Set([rd.a!.trackId, rd.b!.trackId])).toEqual(new Set([1, 2]))
  await expect(ph[0].api.voteSpy('r1', v[0], spy, 100)).rejects.toThrow() // 未停歌
  await mc.api.stopDance(); await synced(); await new Promise((r) => setTimeout(r, 20))
  expect(spyPhase(mc.root(), Date.now())).toBe('vote')
  await expect(ph[0].api.voteSpy('r1', g1[0], spy, 100)).rejects.toThrow() // 舞者
  await expect(ph[0].api.voteSpy('r1', v[0], v[1], 100)).rejects.toThrow() // 唔係舞者
  await expect(ph[0].api.voteSpy('r2', v[0], g2[0], 100)).rejects.toThrow() // 第二輪
  const other = g1.find((p) => p !== spy)!
  await Promise.all(v.map((p, i) => ph[i].api.voteSpy('r1', p, i < 3 ? spy : other, 1000 * (i + 1)))); await synced()
  await expect(ph[0].api.voteSpy('r1', v[0], other, 1)).rejects.toThrow() // 一票
  expect(spyPhase(mc.root(), Date.now())).toBe('reveal'); expect(spyTally(mc.root(), 'r1').caught).toBe(true)
  const b = Object.fromEntries(spyBoard(mc.root(), Date.now()).map((x) => [x.pid, x]))
  expect([b[v[0]].score, b[v[0]].rank, b[v[1]].rank, b[v[3]].score, b[spy].score, b[other].score]).toEqual([2, 1, 2, 0, 0, 1])
  await mc.api.settleGame(podium(Object.values(b))); await synced()
  expect([bal(v[0]), bal(v[1]), bal(v[2]), bal(other)]).toEqual([150, 130, 120, 100])
  // 平手 = 走甩；重玩清票；重置保留歌單
  await mc.api.spyRound(1); await synced(); expect(spyPhase(mc.root(), Date.now())).toBe('lobby'); expect(mc.root().spy!.votes).toBeUndefined()
  await begin(); await mc.api.stopDance(); await synced(); await new Promise((r) => setTimeout(r, 20))
  const s2 = mc.root().spy!.rounds.r1.spy!, o2 = g1.find((p) => p !== s2)!
  await Promise.all([ph[0].api.voteSpy('r1', v[0], s2, 5), ph[1].api.voteSpy('r1', v[1], o2, 5)]); await mc.api.closeVote(); await synced()
  expect(spyTally(mc.root(), 'r1').caught).toBe(false); expect(spyBoard(mc.root(), Date.now()).find((x) => x.pid === s2)!.score).toBe(3)
  await mc.api.resetProgress(); await synced(); expect(mc.root().spy).toBeUndefined(); expect(Object.keys(mc.root().spyTopics!).length).toBe(2)
})
test('影相任務：出題、3/2/1 分、同分同名次、金色回合 ×2；團隊賽進行中狀態', async () => {
  const pids = await join()
  await mc.api.setPhase('individual'); await synced(); await mc.api.setGame('i3'); await synced()
  await mc.api.openPhoto(['一', '二'], 60); await synced(); await mc.api.nextPhoto(); await synced()
  await mc.api.markPhoto('p1', [pids[0], pids[1], pids[2], pids[3]]); await mc.api.stopPhoto(); await synced(); await mc.api.nextPhoto(); await synced()
  await mc.api.markPhoto('p2', [pids[4], pids[1]]); await synced()
  await expect((async () => mc.api.nextPhoto())()).rejects.toThrow('出晒')
  const b = photoBoard(mc.root()); expect(b.slice(0, 4).map((x) => [x.pid, x.score, x.rank])).toEqual([[pids[1], 4, 1], [pids[0], 3, 2], [pids[4], 3, 2], [pids[2], 1, 4]])
  await mc.api.settleGame(podium(b), 2); await synced()
  expect([0, 1, 2, 4].map((i) => bal(pids[i]))).toEqual([160, 200, 100, 160])
  await mc.api.setPhase('team'); await mc.api.setPlaying(true); await synced(); expect(mc.root().state!.playing).toBe(true)
  await mc.api.setGame('t2'); await synced(); expect(mc.root().state!.playing).toBeUndefined()
})

test('抽人：5 回合人人一次、兩部 admin 同時抽只算一次、重抽唔中同一個', async () => {
  const pids = await join()
  await Promise.all(pids.map((p, i) => mc.api.setTeam(p, i % 2 ? 'white' : 'red'))); await synced()
  await mc.api.setPhase('team'); await synced(); await mc.api.setGame('t2'); await synced()
  expect([usesDraw('t2', mc.root().games!.t2), usesDraw('t1', mc.root().games!.t1), usesDraw('t1', { ...mc.root().games!.t1, draw: true })]).toEqual([true, false, true])
  const rs = await Promise.allSettled([mc.api.drawRound(1), ph[0].api.drawRound(1)]); await synced()
  expect(rs.filter((r) => r.status === 'fulfilled').length).toBe(1); expect(mc.root().state!.playing).toBe(true)
  const one = mc.root().draws!.t2.r1
  await mc.api.drawRound(1, 'red'); await synced()
  expect(mc.root().draws!.t2.r1.red).not.toBe(one.red); expect(mc.root().draws!.t2.r1.white).toBe(one.white)
  await expect(mc.api.drawRound(3, 'red')).rejects.toThrow() // 未抽過冇得重抽
  for (let n = 2; n <= 5; n++) { await mc.api.drawRound(n); await synced() }
  const d = Object.values(mc.root().draws!.t2)
  expect(new Set(d.map((x) => x.red))).toEqual(new Set(pids.filter((_, i) => !(i % 2)))); expect(new Set(d.map((x) => x.white))).toEqual(new Set(pids.filter((_, i) => i % 2)))
  // 人少過回合：先抽晒一轉，再由頭抽
  const m: any = {}; for (let n = 1; n <= 5; n++) m[`r${n}`] = { red: drawOne(['a', 'b', 'c'], m, n, 'red'), at: 0 }
  expect(new Set([m.r1.red, m.r2.red, m.r3.red]).size).toBe(3); expect(m.r4.red).not.toBe(m.r5.red)
  await mc.api.setGame('t6'); await synced(); await mc.api.drawRound(1); await synced(); expect(Object.keys(mc.root().draws!.t2).length).toBe(5) // 每個 game 各自計
  await mc.api.clearDraws('t2'); await synced(); expect(mc.root().draws!.t2).toBeUndefined()
  await mc.api.resetProgress(); await synced(); expect(mc.root().draws).toBeUndefined()
})
