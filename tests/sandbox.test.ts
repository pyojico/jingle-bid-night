import { expect, test } from 'vitest'
import { createApi, type Ops } from '../src/lib/api'
import { DEFAULT_GAMES, SAMPLE_QUESTIONS } from '../src/lib/defaults'
import { quizPhase, reactionDone } from '../src/lib/logic'
import { memoryDb } from '../src/lib/memdb'
import type { Root } from '../src/lib/types'

const make = () => {
  let root: Root = {}, t = 1_000_000
  const m = memoryDb((r) => { root = r })
  m.replace({ games: DEFAULT_GAMES, players: Object.fromEntries(['a', 'b', 'c'].map((p, i) => [p, { name: p, nameKey: p, avatar: '✦', balance: 100, createdAt: i }])) })
  return { api: createApi(null as any, () => root, () => t, m.ops as unknown as Ops), root: () => root, m, tick: (ms: number) => { t += ms }, now: () => t, bal: () => ['a', 'b', 'c'].map((p) => root.players![p].balance) }
}
test('記憶體版：null 會刪走、空 object 會消失、increment、每次新 object', async () => {
  const { m, root } = make(), before = root()
  await m.ops.update({ path: [] }, { 'players/a/balance': m.ops.increment(-30), 'players/b': null, 'x/y/z': 1 })
  expect(root()).not.toBe(before); expect(before.players!.a.balance).toBe(100)
  expect(root().players!.a.balance).toBe(70); expect(root().players!.b).toBeUndefined()
  await m.ops.set(m.ops.ref(null, 'q'), { a: {}, b: null }); expect((root() as any).q).toBeUndefined()
  expect((await m.ops.runTransaction(m.ops.ref(null, 'players'), () => undefined)).committed).toBe(false)
})
test('記憶體版玩得晒：反應力、問答、獎金賽、2 選 1、暗拍', async () => {
  const s = make(), { api } = s
  await api.setPhase('individual'); await api.startReaction(1, true); s.tick(6000)
  await api.tapReaction('r1', 'a', 200); await api.tapReaction('r1', 'b', 300); await api.tapReaction('r1', 'c', 400)
  expect(reactionDone(s.root(), s.now())).toBe(true); await api.payReaction(); expect(s.bal()).toEqual([150, 130, 120])
  await api.setGame('i2'); await api.addQuestions(SAMPLE_QUESTIONS.slice(0, 1)); await api.openQuiz('text', 20, 'both'); await api.nextQuestion(); s.tick(4000)
  await api.answer('q1', 'a', s.root().quiz!.items.q1.answer, 1000); s.tick(30000)
  expect(quizPhase(s.root(), s.now())).toBe('reveal'); await api.payQuiz(); expect(s.bal()).toEqual([200, 130, 120])
  await api.setGame('i5'); await api.createQr(); await api.startHunt(90)
  const tok = Object.entries(s.root().qr!).find(([, q]) => q.value === 50)![0]
  expect((await api.claimQr('a', tok)).pool).toBe(50); await expect(api.claimQr('b', tok)).rejects.toThrow('遲咗')
  await api.cashOut('a'); await api.cashOut('a'); expect(s.bal()).toEqual([250, 130, 120])
  await api.setPhase('choice2'); await api.startChoice(2, 0); for (const p of ['a', 'b', 'c']) await api.pick(2, p, 'B')
  await api.closeChoice(2); await api.revealChoice(2, [], []); expect(s.root().choices!.c2.result).toBeTruthy()
  await s.m.ops.set(s.m.ops.ref(null, 'gifts'), Object.fromEntries(['a', 'b', 'c'].map((p, i) => [`g${i + 1}`, { ownerPid: p, adjectives: ['x', 'y', 'z'], catalogIdx: 0, status: 'open' }])))
  await api.setPhase('sealed'); await api.nextGift()
  const id = s.root().state!.sealedRound!, no = s.root().sealed![id].giftNo, [w] = ['a', 'b', 'c'].filter((p) => s.root().gifts![`g${no}`].ownerPid !== p), had = s.root().players![w].balance
  await api.startBidding(id, 20); await api.bid(id, w, 40); await api.settle(id)
  expect(s.root().sealed![id].status).toBe('sold'); expect(s.root().players![w].balance).toBe(had - 40)
})
