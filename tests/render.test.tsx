/** 冇人揀、冇人撳、冇人出價都唔可以黑屏：將每個環節嘅大螢幕、手機同 admin 全部畫一次。 */
import { existsSync, readFileSync } from 'node:fs'
import { createElement as h, type ReactElement } from 'react'
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import type { Root } from '../src/lib/types'

const s = vi.hoisted(() => ({ root: {} as any, t: 1_800_000_000_000 }))
vi.hoisted(() => { (globalThis as any).location ??= { origin: 'http://x', hostname: 'x', pathname: '/' } })
vi.mock('../src/lib/store', async () => {
  const { createApi } = await import('../src/lib/api'), { memoryDb } = await import('../src/lib/memdb'), { DEFAULT_CONFIG, DEFAULT_STATE } = await import('../src/lib/defaults')
  const mem = memoryDb((r) => { s.root = r }), none = () => {}
  return {
    sandbox: false, serverNow: () => s.t, getRoot: () => s.root, resetSandbox: mem.replace, api: createApi(null as any, () => s.root, () => s.t, mem.ops as any),
    useNow: () => s.t, usePresence: none, useWakeLock: none,
    useStore: () => ({ root: s.root, loaded: true, uid: 'a', connected: true, error: null, state: { ...DEFAULT_STATE, ...s.root.state }, config: { ...DEFAULT_CONFIG, ...s.root.config } }),
  }
})

const { api, resetSandbox } = await import('../src/lib/store')
const { DEFAULT_GAMES, PHASES, SAMPLE_QUESTIONS } = await import('../src/lib/defaults')
const { default: Screen } = await import('../src/screen/Screen')
const { Room } = await import('../src/player/PlayerApp')
const { default: Profile } = await import('../src/player/Profile')
const { default: Wallet } = await import('../src/player/Wallet')
const { PersonalCard } = await import('../src/player/Extra')
const { C: Ctx, Panel } = await import('../src/admin/Admin')
const B = await import('../src/admin/AdminBids'), Co = await import('../src/admin/AdminCore'), Ca = await import('../src/admin/AdminCards'), G = await import('../src/admin/AdminGames'), Pa = await import('../src/admin/AdminParty'), Q = await import('../src/admin/AdminQuiz')

const none = () => {}, ctx = { run: async () => true, busy: false, ask: none, say: none }
function draw(where: string) {
  const all: [string, ReactElement][] = [['screen', h(Screen)], ['admin', h(Panel)],
    ...([B.Auction, B.Choices, B.Sealed, B.Unwrap, Co.Flow, Co.Players, Co.Settings, Ca.Bank, Ca.CardSettings, Pa.SpyTopics, Pa.PhotoPrompts, Q.QuestionBank, Q.Words, Q.Backup] as any[]).map((C) => [C.name, h(Ctx.Provider, { value: ctx }, h(C))] as [string, ReactElement]), ['qr', h(Ctx.Provider, { value: ctx }, h(G.HuntPanel, { part: 'qr' }))]]
  for (const [pid, p] of Object.entries((s.root as Root).players ?? {})) all.push(['phone', h(Room, { pid, p })], ['profile', h(Profile, { pid, p, now: s.t, onClose: none, toLook: none })], ['card', h(PersonalCard, { pid, p, now: s.t })],
    ...(['cards', 'shop', 'log'] as const).map((tab) => [tab, h(Wallet, { pid, p, now: s.t, tab, setTab: none, onClose: none })] as [string, ReactElement]))
  for (const [name, el] of all) try { renderToString(h(MemoryRouter, null, el)) } catch (e) { throw new Error(`${where} → ${name}：${(e as Error).message}`) }
}
/** 之後每一段時間都畫一次，倒數、揭曉、完咗都會經過。 */
const over = (where: string) => { for (const ms of [0, 1000, 3000, 6000, 20000, 60000, 200000]) { s.t += ms; draw(`${where} +${ms}`) } }
const players = (n: number) => Object.fromEntries(['a', 'b', 'c', 'd', 'e', 'f'].slice(0, n).map((p, i) => [p, { name: p, nameKey: p, avatar: '✦', balance: 100, createdAt: i, deviceUid: p, team: i % 2 ? 'white' : 'red' }]))
const gifts = (n: number) => Object.fromEntries(Object.keys(players(n)).map((p, i) => [`g${i + 1}`, { ownerPid: p, adjectives: ['x', 'y', 'z'], catalogIdx: 0, status: 'open' }]))
const fresh = (n = 6) => resetSandbox({ games: DEFAULT_GAMES, players: players(n), gifts: gifts(n) } as any)

test('每個環節，由零玩家到齊人，乜都未做', async () => {
  for (const n of [0, 2, 6]) for (const p of PHASES) { fresh(n); await api.setPhase(p.id); draw(`${n} 人 ${p.id}`) }
})
test('2 選 1：冇人揀就揭曉', async () => {
  for (const n of [0, 2, 6]) { fresh(n); for (const k of [1, 2, 3]) { await api.setPhase((['choice1_reveal', 'choice2', 'choice3'] as const)[k - 1]); await api.revealChoice(k, [], []); if (k === 1) expect(s.root.choices.c1.result.options).toBeUndefined(); over(`${n} 人 #${k}`) } }
})
test('每個網站 game：開咗但冇人玩', async () => {
  const song = { trackId: 1, title: 's', artist: 'x', url: 'https://x/a.m4a' }
  fresh(); await api.setPhase('individual'); await api.startReaction(1, true); over('反應力')
  await api.addQuestions(SAMPLE_QUESTIONS.slice(0, 1)); await api.openQuiz('text', 20, 'both'); draw('問答開場'); await api.nextQuestion(); over('問答')
  fresh(); await api.setPhase('bonus'); await api.createQr(); await api.startHunt(90); over('獎金賽')
  await api.setPhase('item_drop'); await api.startItemDrop(); over('道具降臨')
  fresh(); await api.setPhase('individual'); await api.openPhoto(['x'], 30); draw('影相開場'); await api.nextPhoto(); over('影相')
  await api.addTopics([{ name: 't', a: song, b: { ...song, trackId: 2 } }]); await api.openSpy(); draw('臥底開場'); await api.startSpy(Object.keys(s.root.spyTopics)[0]); over('臥底')
})
test('每個 game 結果同暗拍流拍：冇人贏、冇人出價', async () => {
  fresh()
  for (const [id, g] of Object.entries(DEFAULT_GAMES)) { await api.setPhase(id.startsWith('i') ? 'individual' : g.type === 'team' ? 'team' : 'bonus'); await api.setGame(id); await resetSandbox({ ...s.root, results: { [id]: { attempt: 0, ts: s.t } } }); over(`結果 ${id}`) }
  await api.setPhase('sealed'); await api.nextGift(); draw('暗拍出禮物'); const id = s.root.state.sealedRound
  await api.startBidding(id, 20); draw('暗拍投標'); s.t += 21000; await api.settle(id); over('流拍')
})
// 部署前對照：SNAPSHOT=/path/to/export.json npx vitest run tests/render.test.tsx（檔案有真名，唔好放入 repo）
const snap = process.env.SNAPSHOT
test.runIf(snap && existsSync(snap))('真資料副本：而家同每個環節', async () => {
  const r = JSON.parse(readFileSync(snap!, 'utf8')); s.t = Date.now(); resetSandbox(r); draw('而家')
  for (const p of PHASES) { resetSandbox(r); await api.setPhase(p.id); over(p.id) }
})
