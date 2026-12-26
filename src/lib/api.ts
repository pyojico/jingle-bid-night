/**
 * 所有寫入。錢包一律用 multi-path update + increment：餘額、交易記錄、拍賣結果
 * 同一個 atomic write 完成；database rules 擋住負數餘額同重複入帳（ledger id + nonce）。
 */
import { get, increment, push, ref, remove, runTransaction, set, update, type Database } from 'firebase/database'
import { AVATARS, DEFAULT_CONFIG, DEFAULT_GAMES, DEFAULT_STATE, PHASES } from './defaults'
import { CARDS, cardBlock, cardCfg, controlGifts, dealItems, DEFAULT_CARDS, DEFAULT_DIST, DEFAULT_DROP, FRAMES, holds, isPending, ITEM_MAX, ITEM_SEC, moneyBlock, ownsFrame, ownsVip, prize, richest, rollCard, VIP_PRICE, weightsOf } from './cards'
import { cleanName, eligible, gamesOf, giftOf, judge, makeItem, makeQr, MISS, nameKey, quizBoard, quizPhase, reactionBoard, reactionDone, settleChoice, sealedPlan, sortedQuestions, wonGift, DANCE_SEC, SPY_LEAD, spyGroups, sortedTopics, VOTE_SEC, drawOne, teamOf, huntGame } from './logic'
import type { CardId, CardSource, CardUse, Config, Draw, ItemDrop, Multiplier, OwnedCard, Weights, Game, Gift, Hunt, Ledger, Opt, Phase, Player, QrItem, Question, Root, Song, SpyTopic, State, Team, Where } from './types'

export interface Entry { id?: string; pid: string; delta: number; reason: string; ts?: number; kind?: 'coin' | 'win' | 'note'; refId?: string; undoOf?: string; mult?: Multiplier; item?: string }
/** MC 銀包：同玩家名單分開儲，所以唔會誤入排名、2 選 1 或者拍賣。 */
export const MC = 'mc'
export class UserError extends Error {}
const nonce = () => Math.random().toString(36).slice(2, 12)
export const BID_STEP = 900 // cards.ts 嘅 publishing 都用呢個數
export const DRAW_MS = 3000 // 抽人動畫
/** 12 個字，唔用易混淆字母。 */
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')

const live = { get, increment, push, ref, remove, runTransaction, set, update }
export type Ops = typeof live
/** ops 平時係 Firebase；試玩頁換做記憶體版。 */
export function createApi(db: Database, getRoot: () => Root, now: () => number, ops: Ops = live) {
  const { get, increment, push, ref, remove, runTransaction, set, update } = ops
  const at = (p: string) => ref(db, p)
  const key = () => push(at('ledger')).key!
  const cfg = () => ({ ...DEFAULT_CONFIG, ...getRoot().config })
  const st = (): State => ({ ...DEFAULT_STATE, ...getRoot().state })
  const write = (u: Record<string, unknown>) => update(ref(db), u)
  const nameOf = (pid: string) => getRoot().players?.[pid]?.name ?? '?'

  function money(entries: Entry[], u: Record<string, unknown> = {}) {
    const r = getRoot(), s = st(), n = nonce()
    const bal: Record<string, number> = {}, sum: Record<string, number> = {}, clamped: string[] = []
    for (const e of entries) {
      const p = r.players?.[e.pid]
      if (!p && e.pid !== MC) throw new UserError('呢個玩家已經唔喺名單')
      if (!Number.isInteger(e.delta)) throw new UserError('金額要係整數')
      const cur = bal[e.pid] ?? (e.pid === MC ? r.bank?.balance ?? 0 : p!.balance)
      const amount = Math.max(e.delta, -cur)
      if (amount !== e.delta) clamped.push(e.pid)
      bal[e.pid] = cur + amount
      sum[e.pid] = (sum[e.pid] ?? 0) + amount
      const gameId = (s.phase === 'individual' || s.phase === 'team') && !e.refId ? s.gameId : null
      const row: Record<string, unknown> = { pid: e.pid, amount, reason: e.reason, ts: e.ts ?? now(), nonce: n, kind: e.kind ?? 'coin', phase: s.phase }
      if (e.refId) row.refId = e.refId
      if (e.undoOf) row.undoOf = e.undoOf
      if (e.mult) row.mult = e.mult
      if (e.item) row.item = e.item
      if (gameId) row.gameId = gameId
      u[`ledger/${e.id ?? key()}`] = row
    }
    for (const pid in sum) if (sum[pid]) u[pid === MC ? 'bank/balance' : `players/${pid}/balance`] = increment(sum[pid])
    return { u, clamped }
  }
  /** 遊戲派幣：有倍數卡就乘，用完即清。獎項、2 選 1、獎金池唔經呢度。 */
  function reward(list: Entry[], u: Record<string, unknown> = {}) {
    return money(list.map((e) => {
      const m = getRoot().players?.[e.pid]?.activeMultiplier
      if (!m || e.delta <= 0) return e
      u[`players/${e.pid}/activeMultiplier`] = null
      return { ...e, delta: e.delta * m.value, reason: `${e.reason} · ${m.value === 3 ? '三倍卡' : '雙倍卡'} ×${m.value}`, mult: m }
    }), u)
  }
  const giveBack = (e: Ledger, u: Record<string, unknown>) => { if (e.mult && !getRoot().players?.[e.pid]?.activeMultiplier) u[`players/${e.pid}/activeMultiplier`] = e.mult }
  const banner = (text: string, o: { pid?: string; gold?: boolean; ts?: number } = {}) => ({ [`banners/${key()}`]: { text, ts: o.ts ?? now(), ...(o.pid ? { pid: o.pid } : {}), ...(o.gold ? { gold: true } : {}) } })
  const newCard = (cardId: CardId, source: CardSource): OwnedCard => ({ cardId, source, ts: now() })
  /** 大螢幕唔講係咩卡，金卡先特別公佈。 */
  const gained = (pid: string, c: CardId) => CARDS[c].tier === 'III' ? banner('金卡出現', { pid, gold: true }) : banner(`✦ ${nameOf(pid)} 執到一張卡！`, { pid })
  const used = (iid: string, u: Omit<CardUse, 'ts' | 'n'>) => ({ [`cardUses/${iid}`]: { ...u, ts: now(), n: nonce() }, [`players/${u.pid}/cards/${iid}`]: null })
  const drawCard = () => rollCard({ ...DEFAULT_DROP, ...cfg().dropTable })
  const autoResult = () => { const id = st().gameId; return id && !getRoot().results?.[id]?.ts ? { [`results/${id}`]: { attempt: getRoot().results?.[id]?.attempt ?? 0, ts: now(), by: nonce(), auto: true } } : {} }
  /** 退返一批交易；已經喺錢包撤回過嘅就跳過。 */
  function refund(ids: Record<string, string> | undefined, u: Record<string, unknown>) {
    const r = getRoot(), back: Entry[] = []
    for (const [pid, id] of Object.entries(ids ?? {})) {
      const e = r.ledger?.[id]
      if (!e || e.undone || (!r.players?.[pid] && pid !== MC)) continue
      back.push({ id: `${id}_undo`, pid, delta: -e.amount, reason: `撤回：${e.reason}`, undoOf: id, ts: Math.max(now(), e.ts) }) // 原本嗰筆未揭，撤回都未揭
      u[`ledger/${id}/undone`] = true
      giveBack(e, u)
    }
    return write(money(back, u).u)
  }
  const startEntry = (pid: string, amount: number): [string, Omit<Ledger, never>] =>
    [`start_${pid}_${nonce()}`, { pid, amount, reason: '開局', ts: now(), nonce: nonce(), kind: 'coin' }]
  const newPlayer = (name: string, avatar: string, uid: string | null, i = 0, frame = ''): Player =>
    ({ name: cleanName(name), nameKey: nameKey(name), avatar, balance: cfg().startCoins, createdAt: now() + i, ...(uid ? { deviceUid: uid } : {}), ...(frame ? { frame } : {}) })

  const api = {
    async ensureInit() {
      // 直接問 server，唔好信本機未同步嘅空資料
      const snap = await get(at('config'))
      if (!snap.exists()) await write({ config: DEFAULT_CONFIG, games: DEFAULT_GAMES, state: DEFAULT_STATE })
      else if (!snap.child('cards').exists()) await write({ 'config/cards': DEFAULT_CARDS }) // 舊資料未有卡表
    },

    // ── 登入 ──
    async login(name: string, avatar: string, uid: string, frame = ''): Promise<'joined' | 'pending'> {
      const k = nameKey(name)
      if (!k) throw new UserError('打個名先')
      const id = key()
      let out: { kind: 'new' | 'joined' | 'pending'; pid: string } = { kind: 'new', pid: id }
      await runTransaction(at('players'), (cur: Record<string, Player> | null) => {
        const all = cur ?? {}
        const hit = Object.entries(all).find(([, p]) => p.nameKey === k)
        if (!hit) {
          out = { kind: 'new', pid: id }
          return { ...all, [id]: newPlayer(name, avatar, uid, 0, frame) }
        }
        if (hit[1].deviceUid && hit[1].deviceUid !== uid) { out = { kind: 'pending', pid: hit[0] }; return undefined }
        out = { kind: 'joined', pid: hit[0] }
        return { ...all, [hit[0]]: { ...hit[1], deviceUid: uid, avatar, ...(frame ? { frame } : {}) } }
      }, { applyLocally: false })
      if (out.kind === 'pending') { await set(at(`deviceRequests/${out.pid}`), { uid, ts: now() }); return 'pending' }
      if (out.kind === 'new') { const [i, e] = startEntry(id, cfg().startCoins); await set(at(`ledger/${i}`), e) }
      return 'joined'
    },
    cancelRequest: (pid: string) => remove(at(`deviceRequests/${pid}`)),
    approveDevice(pid: string) {
      const q = getRoot().deviceRequests?.[pid]
      if (!q) return Promise.resolve()
      return write({ [`players/${pid}/deviceUid`]: q.uid, [`deviceRequests/${pid}`]: null })
    },
    setAvatar: (pid: string, a: string) => set(at(`players/${pid}/avatar`), a),
    setReady: (pid: string) => set(at(`ready/${pid}`), true),

    async registerGift(pid: string, adjectives: string[], catalogIdx: number): Promise<number> {
      const adj = adjectives.map((s) => s.trim())
      if (adj.length !== 3 || adj.some((s) => !s)) throw new UserError('3 個形容詞都要填')
      let no = 0, err = ''
      const res = await runTransaction(at('gifts'), (cur: Record<string, Gift> | null) => {
        const all = cur ?? {}
        err = ''
        const mine = Object.entries(all).find(([, g]) => g.ownerPid === pid)
        if (mine) { err = '你已經登記咗'; return undefined }
        const free = Array.from({ length: cfg().playerCount }, (_, i) => i + 1).filter((n) => !all[`g${n}`])
        if (!free.length) { err = '號碼派晒，搵 MC 加人數'; return undefined }
        no = free[Math.floor(Math.random() * free.length)]
        return { ...all, [`g${no}`]: { ownerPid: pid, adjectives: adj, catalogIdx, status: 'open' } }
      }, { applyLocally: false })
      if (!res.committed) throw new UserError(err || '登記唔到，再試一次')
      return no
    },
    pick: (n: number, pid: string, option: Opt) => set(at(`choices/c${n}/picks/${pid}`), { option, ts: now() }),
    bid(round: string, pid: string, amount: number) {
      if (!Number.isInteger(amount) || amount < 0) throw new UserError('出價要係 0 或以上嘅整數')
      if (amount > (getRoot().players?.[pid]?.balance ?? 0)) throw new UserError('唔夠幣')
      return set(at(`sealed/${round}/bids/${pid}`), { amount, ts: now() })
    },

    // ── 流程 ──
    setPhase(phase: Phase) {
      const hunt = phase === 'bonus' ? huntGame(getRoot()) : null
      const games = hunt ? [[hunt] as const] : gamesOf(getRoot(), phase === 'individual' || phase === 'team' ? phase : null)
      const cur = st().gameId, rd = getRoot().sealed?.[st().sealedRound ?? '']
      const midRound = !!rd && ['shown', 'bidding', 'tie'].includes(rd.status) // 誤撳走再返嚟，今輪要仲喺度
      const gameId = games.some(([id]) => id === cur) ? cur : games[0]?.[0] ?? null
      return write({
        'state/phase': phase, 'state/gameId': gameId, 'state/rulesOpen': false, 'state/view': 'game', 'state/award': null, 'state/playing': null, ready: null,
        'state/split': phase === 'team' && Object.values(getRoot().players ?? {}).some((p) => p.team) ? now() + 600 : null,
        ...(gameId !== cur ? { 'state/roundNo': 1 } : {}),
        ...(phase === 'swap' || phase === 'chaos_auction' ? { 'state/auction': null } : {}),
        ...(phase === 'sealed' && !midRound ? { 'state/sealedRound': null } : {}),
        ...(phase === 'unwrap' ? { 'state/unwrap': null } : {}),
      })
    },
    stepPhase(d: 1 | -1) {
      const next = PHASES[PHASES.findIndex((p) => p.id === st().phase) + d]
      return next ? api.setPhase(next.id) : Promise.resolve()
    },
    replaySplit: () => write({ 'state/split': now() + 300, 'state/playing': null, 'state/view': 'game' }),
    setGame: (id: string) => write({ 'state/gameId': id, 'state/roundNo': 1, 'state/rulesOpen': false, 'state/view': 'game', 'state/playing': null, ready: null }),
    setPlaying: (on: boolean) => write({ 'state/playing': on || null, 'state/playingAt': on ? now() : null, 'state/view': 'game' }),
    setRoundNo: (n: number) => set(at('state/roundNo'), n),
    setView: (v: 'game' | 'rank') => set(at('state/view'), v),
    setRules: (open: boolean) => write({ 'state/rulesOpen': open, 'state/view': 'game', ...(open ? { ready: null } : {}) }),
    saveGame: (id: string, g: Game) => set(at(`games/${id}`), g),
    async addGame(g: Game) { const id = key(); await set(at(`games/${id}`), g); return id },
    saveWeights: (id: string, w: Weights) => set(at(`config/gameWeights/${id}`), w),
    deleteGame: (id: string) => write({ [`games/${id}`]: null, ...(st().gameId === id ? { 'state/gameId': null } : {}) }),

    // ── 神經反應力 ──
    /** 開第 n 回合；同一回合再開 = 重玩。fresh = 由頭開新一局。 */
    startReaction(round: number, fresh = false) {
      const x = getRoot().reaction, t = now(), k = `r${round}`, anew = fresh || !x
      return write({
        ...(anew ? { 'reaction/run': key(), 'reaction/times': null, 'reaction/paid': null } : { [`reaction/times/${k}`]: null }),
        'reaction/round': round, 'reaction/key': k, 'reaction/startedAt': t,
        'reaction/greenAt': t + 1500 + Math.floor(Math.random() * 3500),
        'state/roundNo': round, 'state/rulesOpen': false, 'state/view': 'game',
      })
    },
    tapReaction: (k: string, pid: string, ms: number) => set(at(`reaction/times/${k}/${pid}`), Math.min(MISS, Math.max(0, Math.round(ms)))),
    async payReaction() {
      const r = getRoot(), x = r.reaction
      if (!x || !reactionDone(r, now())) throw new UserError('今回合未完')
      if (x.paid) throw new UserError('已經派咗')
      const game = r.games?.[st().gameId ?? '']?.name ?? '神經反應力'
      const win = reactionBoard(r, now()).filter((b) => b.played && b.rank <= 3)
      if (!win.length) throw new UserError('冇人有成績')
      await write(reward(win.map((b) => ({ id: `react_${x.run}_${b.pid}`, pid: b.pid, delta: prize(r, st().gameId ?? '', b.rank), reason: `${game} · 第 ${['I', 'II', 'III'][b.rank - 1]} 名` })), { 'reaction/paid': true, ...autoResult() }).u)
    },

    // ── 團隊賽抽人 ──
    /** 抽第 n 回合；redo = 只重抽嗰隊。用 transaction，兩部 admin 同時撳都只會抽一次。 */
    async drawRound(round: number, redo?: Team) {
      const id = st().gameId, r = getRoot(), red = teamOf(r, 'red'), white = teamOf(r, 'white')
      if (!id) throw new UserError('揀個 game 先')
      if (redo && !r.draws?.[id]?.[`r${round}`]) throw new UserError('今回合未抽')
      if (!red.length || !white.length) throw new UserError('兩隊都要有人，去「玩家」分隊先')
      const at_ = now() + DRAW_MS, k = `r${round}`
      const res = await runTransaction(at(`draws/${id}`), (cur: Record<string, Draw> | null) => {
        const all = cur ?? {}, old = all[k]
        if (!!old !== !!redo) return cur === null && redo ? cur : undefined
        const next: Draw = old && redo ? { ...old, at: at_, [redo]: drawOne(redo === 'red' ? red : white, all, round, redo) }
          : { red: drawOne(red, all, round, 'red'), white: drawOne(white, all, round, 'white'), at: at_ }
        return { ...all, [k]: next }
      }, { applyLocally: false })
      if (!res.committed) throw new UserError('今回合已經抽咗')
      await write({ 'state/roundNo': round, 'state/playing': true, 'state/view': 'game' })
    },
    clearDraws: (id: string) => write({ [`draws/${id}`]: null, 'state/roundNo': 1 }),

    // ── 誰是臥底音樂版 ──
    addTopics(ts: Omit<SpyTopic, 'order'>[]) {
      const base = sortedTopics(getRoot()).slice(-1)[0]?.[1].order ?? 0
      return write(Object.fromEntries(ts.map((t, i) => [`spyTopics/${key()}`, { ...t, order: base + i + 1 }])))
    },
    deleteTopic: (id: string) => remove(at(`spyTopics/${id}`)),
    /** 開局：分好兩批舞者，等大家測試耳機。 */
    openSpy() {
      const pids = Object.keys(getRoot().players ?? {})
      if (pids.length < 4) throw new UserError('最少要 4 個玩家')
      if (!sortedTopics(getRoot()).length) throw new UserError('未有題目，去「更多 → 臥底歌單」加')
      const rounds = Object.fromEntries(spyGroups(pids).map((g, i) => [`r${i + 1}`, { dancers: Object.fromEntries(g.map((p) => [p, true])) }]))
      return write({ spy: { run: key(), gameId: st().gameId ?? null, round: 1, key: 'r1', rounds }, 'state/rulesOpen': false, 'state/view': 'game', 'state/roundNo': 1 })
    },
    soundSpy: (pid: string) => set(at(`spy/sound/${pid}`), true),
    /** 抽臥底、抽邊首係臥底歌，派歌去手機，倒數完一齊播。 */
    startSpy(topicId: string) {
      const s = getRoot().spy, t = getRoot().spyTopics?.[topicId]
      if (!s || !t) throw new UserError('揀條題目先')
      const d = Object.keys(s.rounds[s.key].dancers ?? {}).filter((p) => getRoot().players?.[p])
      if (d.length < 2) throw new UserError('舞者唔夠，重新分組')
      const songs: Song[] = Math.random() < 0.5 ? [t.a, t.b] : [t.b, t.a], go = now() + SPY_LEAD, end = go + DANCE_SEC * 1000
      return write({
        [`spy/rounds/${s.key}`]: { dancers: Object.fromEntries(d.map((p) => [p, true])), topicId, topic: t.name, a: songs[0], b: songs[1], spy: d[Math.floor(Math.random() * d.length)] },
        [`spy/votes/${s.key}`]: null, 'spy/startAt': go, 'spy/endsAt': end, 'spy/voteEndsAt': end + VOTE_SEC * 1000,
        'state/rulesOpen': false, 'state/view': 'game',
      })
    },
    /** 停歌，即刻投票。 */
    stopDance: () => write({ 'spy/endsAt': now(), 'spy/voteEndsAt': now() + VOTE_SEC * 1000 }),
    closeVote: () => set(at('spy/voteEndsAt'), now() - 1000),
    voteSpy: (k: string, pid: string, target: string, ms: number) => set(at(`spy/votes/${k}/${pid}`), { pid: target, ms: Math.max(0, Math.round(ms)) }),
    /** 去第 n 輪；同一輪再嚟 = 重玩。 */
    spyRound: (n: number) => write({ 'spy/round': n, 'spy/key': `r${n}`, 'spy/startAt': null, 'spy/endsAt': null, 'spy/voteEndsAt': null, [`spy/votes/r${n}`]: null, 'state/roundNo': n }),
    closeSpy: () => remove(at('spy')),

    // ── 影相任務 ──
    savePrompts: (text: string) => set(at('photoPrompts'), text),
    openPhoto(prompts: string[], limit: number) {
      if (!prompts.length) throw new UserError('未有題目，去「更多 → 影相題目」加')
      return write({ photo: { run: key(), gameId: st().gameId ?? null, prompts: Object.fromEntries(prompts.map((p, i) => [`p${i + 1}`, p])), total: prompts.length, limit, idx: 0, key: 'p0' }, 'state/rulesOpen': false, 'state/view': 'game' })
    },
    nextPhoto() {
      const x = getRoot().photo
      if (!x || x.idx >= x.total) throw new UserError('題目出晒')
      const go = now() + 3000
      return write({ 'photo/idx': x.idx + 1, 'photo/key': `p${x.idx + 1}`, 'photo/startAt': go, 'photo/endsAt': go + x.limit * 1000 })
    },
    stopPhoto: () => set(at('photo/endsAt'), now()),
    /** 今題頭 3 名，次序 = 快慢。 */
    markPhoto: (k: string, order: string[]) => set(at(`photo/wins/${k}`), Object.fromEntries(order.slice(0, 3).map((p, i) => [p, i + 1]))),
    closePhoto: () => remove(at('photo')),
    saveWords: (gameId: string, text: string) => set(at(`wordBanks/${gameId}`), text.trim() || null),
    /** 匯入題庫：問答同臥底加落去，影相同詞語就換晒。回傳加咗幾多條。 */
    async importBanks(j: { questions?: unknown; spyTopics?: unknown; photoPrompts?: unknown; wordBanks?: unknown }) {
      const list = (x: unknown): any[] => (Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []), str = (x: unknown): x is string => typeof x === 'string' && !!x.trim()
      const okSong = (x: any) => x && str(x.url) && /^https:\/\//.test(x.url) && str(x.title) && str(x.artist) && typeof x.trackId === 'number'
      const qs = list(j.questions).filter((q) => q && ['song', 'text', 'image'].includes(q.type) && str(q.text) && str(q.answer) && Array.isArray(q.wrong) && q.wrong.length === 3 && q.wrong.every(str) && (q.type !== 'song' || okSong(q.song)) && (q.type !== 'image' || (str(q.image) && /^(https:\/\/|data:image\/)/.test(q.image))))
      const ts = list(j.spyTopics).filter((x) => x && str(x.name) && okSong(x.a) && okSong(x.b)), wb = j.wordBanks && typeof j.wordBanks === 'object' ? Object.entries(j.wordBanks).filter(([k, v]) => /^[\w-]+$/.test(k) && str(v)) : []
      if (!qs.length && !ts.length && !wb.length && !str(j.photoPrompts)) throw new UserError('呢個檔入面冇啱用嘅題目')
      if (qs.length) await api.addQuestions(qs.sort((a, b) => (a.order ?? 0) - (b.order ?? 0)).map((q) => ({ type: q.type, text: q.text, answer: q.answer, wrong: q.wrong, ...(q.type === 'song' ? { song: q.song } : {}), ...(q.type === 'image' ? { image: q.image } : {}), ...(str(q.gameId) ? { gameId: q.gameId } : {}) })))
      if (ts.length) await api.addTopics(ts.map((x) => ({ name: x.name, a: x.a, b: x.b })))
      await write({ ...(str(j.photoPrompts) ? { photoPrompts: j.photoPrompts } : {}), ...Object.fromEntries(wb.map(([k, v]) => [`wordBanks/${k}`, v])) })
      return `加咗 ${qs.length} 題、${ts.length} 條臥底題目`
    },

    // ── 問答 / 估歌王 ──
    saveQuestion(id: string | null, q: Question) {
      const c = { ...q, text: q.text.trim(), answer: q.answer.trim(), wrong: q.wrong.map((s) => s.trim()) }
      if (!c.text || !c.answer || c.wrong.length !== 3 || c.wrong.some((s) => !s)) throw new UserError('題目同 4 個答案都要填')
      if (new Set([c.answer, ...c.wrong]).size !== 4) throw new UserError('4 個答案唔可以重複')
      if (c.type === 'image' && !c.image) throw new UserError('揀張圖先')
      return set(at(`questions/${id ?? key()}`), c)
    },
    addQuestions(qs: Omit<Question, 'order'>[]) {
      const base = sortedQuestions(getRoot()).slice(-1)[0]?.[1].order ?? 0
      return write(Object.fromEntries(qs.map((q, i) => [`questions/${key()}`, { ...q, order: base + i + 1 }])))
    },
    deleteQuestion: (id: string) => remove(at(`questions/${id}`)),
    moveQuestion(id: string, d: 1 | -1) {
      const l = sortedQuestions(getRoot()), i = l.findIndex(([k]) => k === id), j = i + d
      if (i < 0 || !l[j]) return Promise.resolve()
      ;[l[i], l[j]] = [l[j], l[i]]
      return write(Object.fromEntries(l.map(([k], n) => [`questions/${k}/order`, n + 1])))
    },
    /** 開場：將題目影低一份，之後改題庫唔影響今局。 */
    openQuiz(deck: 'song' | 'text' | 'image' | 'all', limit: number, where: Where) {
      const qs = sortedQuestions(getRoot()).filter(([, q]) => (deck === 'all' || q.type === deck) && (!q.gameId || q.gameId === st().gameId))
      if (!qs.length) throw new UserError('題庫未有呢類題目')
      const items = Object.fromEntries(qs.map(([, q], i) => [`q${i + 1}`, makeItem(q)]))
      return write({ quiz: { run: key(), gameId: st().gameId ?? null, total: qs.length, limit, where, items, idx: 0, key: 'q0' }, 'state/rulesOpen': false, 'state/view': 'game' })
    },
    soundOk: (id: string) => set(at(`quiz/sound/${id}`), true),
    setWhere: (w: Where) => set(at('quiz/where'), w),
    nextQuestion() {
      const r = getRoot(), q = r.quiz
      if (!q) throw new UserError('未開場')
      const ph = quizPhase(r, now())
      if (ph === 'ready' || ph === 'open') throw new UserError('今題未完')
      if (q.idx >= q.total) throw new UserError('全部題目玩晒')
      const startAt = now() + 3000
      return write({ 'quiz/idx': q.idx + 1, 'quiz/key': `q${q.idx + 1}`, 'quiz/startAt': startAt, 'quiz/endsAt': startAt + q.limit * 1000 })
    },
    /** 有人出唔到聲之類：清走今題答案重玩。 */
    replayQuestion() {
      const q = getRoot().quiz
      if (!q?.idx) throw new UserError('未開始')
      const startAt = now() + 3000
      return write({ [`quiz/answers/${q.key}`]: null, 'quiz/startAt': startAt, 'quiz/endsAt': startAt + q.limit * 1000 })
    },
    closeQuestion: () => set(at('quiz/endsAt'), now()),
    answer: (k: string, pid: string, option: number, ms: number) => set(at(`quiz/answers/${k}/${pid}`), { option, ms: Math.min(60000, Math.max(0, Math.round(ms))) }),
    async payQuiz() {
      const r = getRoot(), q = r.quiz
      if (!q || q.idx < q.total || quizPhase(r, now()) !== 'reveal') throw new UserError('未玩完')
      if (q.paid) throw new UserError('已經派咗')
      const win = quizBoard(r, now()).filter((b) => b.score > 0 && b.rank <= 3)
      if (!win.length) throw new UserError('冇人有分')
      const game = r.games?.[st().gameId ?? '']?.name ?? '問答'
      await write(reward(win.map((b) => ({ id: `quiz_${q.run}_${b.pid}`, pid: b.pid, delta: prize(r, st().gameId ?? '', b.rank), reason: `${game} · 第 ${['I', 'II', 'III'][b.rank - 1]} 名` })), { 'quiz/paid': true, ...autoResult() }).u)
    },
    /** 每題最快答啱嗰個有機會執到卡；每題只會抽一次（rules 擋）。 */
    async quizDrop(k: string) {
      const r = getRoot(), q = r.quiz, w = weightsOf(r, q?.gameId ?? '')
      if (!q || q.key !== k || q.drops?.[k] || !w.dropEnabled || quizPhase(r, now()) !== 'reveal') return
      const best = Object.entries(q.answers?.[k] ?? {}).filter(([p, a]) => a.option === q.items[k].answer && r.players?.[p]).sort((a, b) => a[1].ms - b[1].ms)[0]?.[0]
      if (!best || Math.random() >= w.dropRate) return write({ [`quiz/drops/${k}`]: 'none' })
      const c = drawCard()
      await write({ [`quiz/drops/${k}`]: best, [`players/${best}/cards/drop_${q.run}_${k}`]: newCard(c, 'drop'), ...gained(best, c) })
    },
    closeQuiz: () => remove(at('quiz')),

    // ── 獎金賽 ──
    /** QR 印咗出嚟，所以「重置進度」同「清空資料」都唔會郁佢，只有呢度會換。 */
    createQr: () => set(at('qr'), makeQr(token)),
    startHunt(sec: number) {
      if (!Object.keys(getRoot().qr ?? {}).length) throw new UserError('未有 QR，先生成同列印')
      const t = now()
      return write({ hunt: { run: key(), startedAt: t, endsAt: t + sec * 1000 }, 'state/rulesOpen': false, 'state/view': 'game' })
    },
    endHunt: () => set(at('hunt/endsAt'), now()),
    async claimQr(pid: string, tok: string): Promise<{ item: QrItem; pool: number }> {
      const item = getRoot().qr?.[tok]
      if (!item) throw new UserError('呢個 QR 唔係獎金賽嘅')
      let err = '', pool = 0
      const res = await runTransaction(at('hunt'), (h: Hunt | null) => {
        err = ''
        const t = now()
        if (!h) { err = '獎金賽未開始'; return undefined }
        if (t >= h.endsAt) { err = '獎金賽已經完咗'; return undefined }
        const c = h.claims?.[tok]
        if (c) { err = c.pid === pid ? '呢個你 scan 過喇' : `遲咗一步，俾 ${nameOf(c.pid)} 攞咗`; return undefined }
        const me = h.pool?.[pid] ?? { amount: 0, status: 'in' as const, at: t }
        if (me.status !== 'in') { err = me.status === 'bust' ? '你已經出局' : '你已經收手'; return undefined }
        pool = item.type === 'coin' ? me.amount + item.value : item.type === 'double' ? me.amount * 2 : item.type === 'bomb' ? 0 : me.amount
        return {
          ...h, claims: { ...h.claims, [tok]: { pid, ts: t, pool } },
          pool: { ...h.pool, [pid]: { amount: pool, status: item.type === 'bomb' ? 'bust' : 'in', at: t } },
        }
      }, { applyLocally: false })
      if (!res.committed) throw new UserError(err || '再 scan 一次')
      return { item, pool }
    },
    /** 收手 / 時間到入錢包。admin 同玩家手機都會叫，ledger id 保證只入一次。 */
    async cashOut(pid: string) {
      const h = getRoot().hunt, me = h?.pool?.[pid]
      if (!h || me?.status !== 'in' || !getRoot().players?.[pid]) return
      const u = { [`hunt/pool/${pid}/status`]: 'out', [`hunt/pool/${pid}/at`]: now() }
      if (!me.amount) return write(u)
      return write(money([{ id: `hunt_${h.run}_${pid}`, pid, delta: me.amount, reason: '獎金賽', refId: `hunt:${h.run}` }], u).u)
    },

    // ── 每局結果 ──
    stepGame(d: 1 | -1) {
      const l = gamesOf(getRoot(), st().phase as Game['type']), next = l[l.findIndex(([id]) => id === st().gameId) + d]
      return next ? api.setGame(next[0]) : Promise.resolve()
    },
    /** 個人賽：{ pid: 名次 } 派 +50／+30／+20 × mult；團隊賽：贏隊每人 +40，打和冇幣。 */
    async settleGame(win: Record<string, number> | Team | 'tie', mult = 1) {
      const r = getRoot(), id = st().gameId, g = id ? r.games?.[id] : undefined
      if (!id || !g) throw new UserError('揀個 game 先')
      if (r.results?.[id]?.ts) throw new UserError('呢局已經派咗')
      const attempt = r.results?.[id]?.attempt ?? 0, lid = (pid: string) => `game_${id}_${attempt}_${pid}`
      const team = typeof win === 'string' ? win : null
      const list: Entry[] = team
        ? Object.entries(r.players ?? {}).filter(([, p]) => p.team === team).map(([pid]) => ({ pid, delta: prize(r, id, 1), reason: `${g.name} · ${team === 'red' ? '紅' : '白'}隊贏` }))
        : Object.entries(win as Record<string, number>).map(([pid, k]) => ({ pid, delta: prize(r, id, k) * mult, reason: `${g.name} · 第 ${['I', 'II', 'III'][k - 1]} 名${mult > 1 ? ` ×${mult}` : ''}` }))
      if (team !== 'tie' && !list.length) throw new UserError(team ? '呢隊冇人，去「玩家」分隊先' : '揀得獎人先')
      await write(reward(list.map((e) => ({ ...e, id: lid(e.pid) })), {
        [`results/${id}`]: { attempt, ts: now(), by: nonce(), mult, ...(team ? { team } : { win }), ids: Object.fromEntries(list.map((e) => [e.pid, lid(e.pid)])) },
        'state/rulesOpen': false, 'state/view': 'game', 'state/playing': null,
      }).u)
    },
    async undoGame(id: string) {
      const x = getRoot().results?.[id]
      if (!x?.ts) return
      if (x.auto) throw new UserError('網站 game 派嘅幣，要喺錢包逐條撤回')
      await refund(x.ids, { [`results/${id}`]: { attempt: x.attempt + 1 } })
    },

    // ── 獎項 / 隱藏獎金 ──
    /** 推個獎名上大螢幕，未講得主。null = 返排名。 */
    showAward: (id: string | null, name = '') => write({ 'state/award': id, ...(id && !getRoot().awards?.[id]?.openAt ? { [`awards/${id}/name`]: name, [`awards/${id}/attempt`]: getRoot().awards?.[id]?.attempt ?? 0 } : {}) }),
    nameAward: (id: string, name: string) => write({ [`awards/${id}/name`]: name.trim(), [`awards/${id}/attempt`]: getRoot().awards?.[id]?.attempt ?? 0 }),
    async giveAward(id: string, name: string, pids: string[]) {
      const x = getRoot().awards?.[id], attempt = x?.attempt ?? 0, openAt = now() + 2500
      if (x?.openAt) throw new UserError('呢個獎已經派咗')
      if (!pids.length) throw new UserError('揀得獎人先')
      const lid = (pid: string) => `award_${id}_${attempt}_${pid}`
      await write(money(pids.map((pid) => ({ id: lid(pid), pid, delta: 30, reason: name, ts: openAt })), {
        [`awards/${id}`]: { attempt, name, openAt, by: nonce(), ids: Object.fromEntries(pids.map((p) => [p, lid(p)])) }, 'state/award': id,
      }).u)
    },
    async undoAward(id: string) {
      const x = getRoot().awards?.[id]
      if (x?.openAt) await refund(x.ids, { [`awards/${id}`]: { attempt: x.attempt + 1, name: x.name }, 'state/award': null })
    },

    // ── 錢包 ──
    /** 回傳夾到 0 嘅玩家名。 */
    async adjust(pids: string[], amount: number, reason: string): Promise<string[]> {
      const { u, clamped } = money(pids.map((pid) => ({ pid, delta: amount, reason })))
      await write(u)
      return clamped.map(nameOf)
    },
    async undo(id: string): Promise<void> {
      const e = getRoot().ledger?.[id]
      if (!e || e.undone || e.undoOf) throw new UserError('呢條撤回唔到')
      if (e.refId?.startsWith('lot:')) return api.cancelLot(e.refId.slice(4))
      if (e.refId?.startsWith('sealed:')) return api.cancelSealed(e.refId.slice(7))
      if (e.refId?.startsWith('buy:')) return api.undoBuy(e.refId.slice(4))
      const u: Record<string, unknown> = { [`ledger/${id}/undone`]: true }
      giveBack(e, u)
      // 偷幣、打劫、劫富濟貧：兩邊一齊退
      if (e.refId?.startsWith('card:')) return refund(Object.fromEntries(Object.entries(getRoot().ledger ?? {}).filter(([, x]) => x.refId === e.refId).map(([k, x]) => [x.pid, k])), {})
      await write(money([{ id: `${id}_undo`, pid: e.pid, delta: -e.amount, reason: `撤回：${e.reason}`, undoOf: id }], u).u)
    },

    // ── 特權卡 ──
    /** target：偷幣 / 打劫 = pid；主導權 = 禮物編號。 */
    async useCard(pid: string, iid: string, target = '') {
      const r = getRoot(), t = now(), me = nameOf(pid), why = cardBlock(r, pid, iid, t)
      if (why) throw new UserError(`而家用唔到：${why}`)
      const id = r.players![pid].cards![iid].cardId, rid = r.state?.sealedRound ?? '', refId = `card:${iid}`
      const base = { pid, cardId: id, status: 'done' as const, ...(target ? { target } : {}) }, say = (extra = '') => banner(`◈ ${me} 用咗${CARDS[id].name}！${extra}`, { pid })
      const move = (from: string, delta: number, a: string, b: string) => {
        const n = Math.min(delta, r.players![from].balance)
        return money([{ id: `card_${iid}_a`, pid: from, delta: -n, reason: a, refId }, { id: `card_${iid}_b`, pid, delta: n, reason: b, refId }], used(iid, base)).u
      }
      if (id === 'double' || id === 'triple') return write({ [`cardUses/${iid}`]: { ...base, status: 'pending', ts: t, n: nonce() } })
      if (id === 'minus_time') return write({ ...used(iid, { ...base, round: rid }), ...say(), [`sealed/${rid}/deadline`]: t + 5000 })
      if (id === 'plus_time') return write({ ...used(iid, { ...base, round: rid }), ...say(), [`sealed/${rid}/deadline`]: increment(10000) })
      if (id === 'xray') return write({ ...used(iid, { ...base, round: rid }), ...say() })
      if (id === 'control') {
        if (!controlGifts(r).includes(+target)) throw new UserError('揀返份未拍嘅禮物')
        return write({ ...used(iid, base), ...say(`下一份拍 #${target}`), 'state/nextGift': +target })
      }
      if (id === 'robin_hood') {
        const l = richest(r, pid, t), top = l[Math.floor(Math.random() * l.length)]
        return write({ ...move(top, 50, `俾 ${me} 劫富濟貧`, `劫富濟貧：${nameOf(top)}`), ...say(`${nameOf(top)} 中招`) })
      }
      if (!r.players?.[target] || target === pid) throw new UserError('揀第二個玩家')
      const loot = id === 'robbery' ? Object.keys(r.players[target].cards ?? {}).filter((k) => !isPending(r, k)) : []
      if (loot.length) {
        const k = loot[Math.floor(Math.random() * loot.length)], c = r.players[target].cards![k]
        return write(money([{ id: `card_${iid}_a`, pid: target, delta: 0, kind: 'note', reason: `俾 ${me} 搶走「${CARDS[c.cardId].name}」`, refId: `loot:${iid}` }], {
          ...used(iid, base), ...say(`搶咗 ${nameOf(target)} 一張卡`), [`players/${target}/cards/${k}`]: null, [`players/${pid}/cards/${k}`]: { ...c, source: 'admin', ts: t },
        }).u)
      }
      if (!r.players[target].balance) throw new UserError(`${nameOf(target)} 冇幣${id === 'robbery' ? '又冇卡' : ''}，揀過第二個`)
      return write({ ...(id === 'steal' ? move(target, 30, `俾 ${me} 偷幣`, `偷幣：${nameOf(target)}`) : move(target, 20, `俾 ${me} 打劫`, `打劫：${nameOf(target)}`)), ...say(`${nameOf(target)} 中招`) })
    },
    /** 倍數卡：MC 確認先生效。 */
    async approveUse(iid: string) {
      const x = getRoot().cardUses?.[iid]
      if (x?.status !== 'pending') throw new UserError('已經處理咗')
      const p = getRoot().players?.[x.pid]
      if (!p?.cards?.[iid]) throw new UserError('張卡已經唔喺度')
      if (p.activeMultiplier) throw new UserError('佢已經有一張倍數卡生效緊')
      await write({ ...used(iid, { pid: x.pid, cardId: x.cardId, status: 'done' }), [`players/${x.pid}/activeMultiplier`]: { value: x.cardId === 'triple' ? 3 : 2, cardIid: iid }, ...banner(`◈ ${p.name} 用咗${CARDS[x.cardId].name}！`, { pid: x.pid }) })
    },
    async rejectUse(iid: string) {
      const x = getRoot().cardUses?.[iid]
      if (x?.status === 'pending') await set(at(`cardUses/${iid}`), { ...x, status: 'rejected', n: nonce() })
    },
    giveCard: (pid: string, cardId: CardId) => write({ [`players/${pid}/cards/${key()}`]: newCard(cardId, 'admin'), ...gained(pid, cardId) }),
    takeCard: (pid: string, iid: string) => write({ [`players/${pid}/cards/${iid}`]: null, ...(isPending(getRoot(), iid) ? { [`cardUses/${iid}`]: null } : {}) }),
    /** 空投：null = 隨機一個人。回傳邊個得咩卡。 */
    async airdrop(pid: string | null) {
      const l = Object.keys(getRoot().players ?? {}), to = pid ?? l[Math.floor(Math.random() * l.length)]
      if (!to) throw new UserError('未有玩家')
      const c = drawCard()
      await write({ [`players/${to}/cards/${key()}`]: newCard(c, 'drop'), ...gained(to, c) })
      return `${nameOf(to)} 攞到${CARDS[c].name}`
    },

    // ── 商店 / 黑市 ──
    setShop: (open: boolean) => set(at('shop/open'), open),
    setCardCfg: (c: CardId, k: 'shopPrice' | 'shopStock' | 'blackStock', v: number) => set(at(`config/cards/${c}/${k}`), Math.max(0, Math.floor(v) || 0)),
    /** 扣庫存、扣幣、入 MC 銀包、派卡一齊寫；庫存同餘額變負 server 就成單拒絕，所以唔會超賣。 */
    async buyCard(pid: string, c: CardId, black?: number) {
      const r = getRoot(), p = r.players?.[pid], conf = cardCfg(r, c), price = black ?? conf.shopPrice, stock = black === undefined ? 'shopStock' : 'blackStock', d = CARDS[c]
      if (!p) throw new UserError('揀個玩家先')
      if (black === undefined && !r.shop?.open) throw new UserError('商店休息中 ☾')
      if (black === undefined && d.tier === 'III') throw new UserError('金卡唔喺商店賣')
      if (!Number.isInteger(price) || price < 0) throw new UserError('價錢要係 0 或以上嘅整數')
      if (conf[stock] < 1) throw new UserError('SOLD OUT')
      const why = moneyBlock(r, now())
      if (why) throw new UserError(why)
      if (price > p.balance) throw new UserError(black === undefined ? '唔夠幣' : `唔夠幣：${p.name} 得 ${p.balance}`)
      const k = key(), refId = `buy:${k}`, item = `card:${c}:${k}:${stock}`
      await write(money([
        { id: `buy_${k}`, pid, delta: -price, reason: black === undefined ? `購買 ${d.name}` : '黑市交易', refId, item },
        { id: `buy_${k}_mc`, pid: MC, delta: price, reason: black === undefined ? `收入：${p.name} 購買 ${d.name}` : `收入：${p.name} 黑市 ${d.name}`, refId },
      ], { [`config/cards/${c}/${stock}`]: increment(-1), [`players/${pid}/cards/${k}`]: newCard(c, black === undefined ? 'shop' : 'black') }).u)
    },
    async undoBuy(k: string) {
      const r = getRoot(), a = r.ledger?.[`buy_${k}`], [kind, c, iid, stock] = (a?.item ?? '').split(':')
      if (!a || a.undone) throw new UserError('呢條撤回唔到')
      const u: Record<string, unknown> = {}, p = r.players?.[a.pid]
      if (kind === 'card') {
        if (!p?.cards?.[iid] || isPending(r, iid)) throw new UserError('張卡已經用咗或者俾人搶咗，撤回唔到')
        u[`players/${a.pid}/cards/${iid}`] = null; u[`config/cards/${c}/${stock}`] = increment(1)
      } else {
        u[`players/${a.pid}/owned/${c}`] = null
        if (c === 'vip') { u[`players/${a.pid}/theme`] = null; u[`players/${a.pid}/sticker`] = null } else if (p?.frame === c) u[`players/${a.pid}/frame`] = null
      }
      await refund({ [a.pid]: `buy_${k}`, [MC]: `buy_${k}_mc` }, u)
    },

    // ── 裝扮 ──
    async buyLook(pid: string, id: string) {
      const r = getRoot(), p = r.players?.[pid], price = id === 'vip' ? VIP_PRICE : FRAMES[id]?.price, name = id === 'vip' ? 'VIP 主題' : `${FRAMES[id]?.name}邊框`
      if (!p || !price) throw new UserError('冇呢樣嘢賣')
      if (!r.shop?.open) throw new UserError('商店休息中 ☾')
      if (p.owned?.[id]) throw new UserError('你已經有喇')
      const why = moneyBlock(r, now())
      if (why) throw new UserError(why)
      if (price > p.balance) throw new UserError('唔夠幣')
      const k = `${pid}_${id}_${Object.values(r.ledger ?? {}).filter((e) => e.item === `look:${id}` && e.pid === pid).length}`, refId = `buy:${k}`
      await write(money([
        { id: `buy_${k}`, pid, delta: -price, reason: `購買 ${name}`, refId, item: `look:${id}` },
        { id: `buy_${k}_mc`, pid: MC, delta: price, reason: `收入：${p.name} 購買 ${name}`, refId },
      ], { [`players/${pid}/owned/${id}`]: true, ...(id === 'vip' ? {} : { [`players/${pid}/frame`]: id }) }).u)
    },
    async setLook(pid: string, k: 'frame' | 'theme' | 'sticker', v: string | null) {
      const r = getRoot()
      if (k === 'frame' ? !ownsFrame(r.players?.[pid], v ?? 'none') : !ownsVip(r, pid, now())) throw new UserError('未解鎖，去錢包嘅商店買')
      return set(at(`players/${pid}/${k}`), v)
    },

    // ── 道具降臨 ──
    startItemDrop() {
      const t = now() + 3000, l = dealItems({ ...DEFAULT_DIST, ...cfg().itemDist })
      return write({ itemDrop: { run: key(), startAt: t, deadline: t + ITEM_SEC * 1000, slots: Object.fromEntries(l.map((cardId, i) => [`s${i}`, { cardId }])) } })
    },
    endItemDrop: () => set(at('itemDrop/deadline'), now()),
    clearItemDrop: () => remove(at('itemDrop')),
    async claimItem(pid: string, k: string): Promise<CardId> {
      let err = ''
      const go = () => runTransaction(at('itemDrop'), (d: ItemDrop | null) => {
        err = ''
        if (!d?.slots?.[k]) { err = '未開始'; return undefined }
        if (now() < d.startAt || now() >= d.deadline) { err = now() < d.startAt ? '等埋倒數先' : '時間到'; return undefined }
        const x = d.slots[k]
        if (x.pid) { err = x.pid === pid ? '呢張你攞咗' : `遲咗一步，俾 ${nameOf(x.pid)} 攞咗`; return undefined }
        if (Object.values(d.slots).filter((s) => s.pid === pid).length >= ITEM_MAX) { err = `每人最多 ${ITEM_MAX} 張`; return undefined }
        return { ...d, slots: { ...d.slots, [k]: { ...x, pid, at: now() } } }
      }, { applyLocally: false })
      // 連撳時，上一張卡入背包嘅寫入會取消緊呢次搶卡（"set"）；太多人同時撳會 "maxretry"。兩種都未搶到，直接再搶。
      let res: Awaited<ReturnType<typeof go>> | undefined
      for (let i = 0; !res; i++) try { res = await go() } catch (e) { if (i >= 8 || !/^(set|maxretry)$/.test((e as Error).message)) throw /^(set|maxretry)$/.test((e as Error).message) ? new UserError('再撳一次') : e }
      if (!res.committed) throw new UserError(err || '再撳一次')
      await api.creditItem(k)
      return getRoot().itemDrop!.slots[k].cardId
    },
    /** 張卡入背包。攞卡嗰部手機做；佢斷咗線就由 admin 補。 */
    async creditItem(k: string) {
      const d = getRoot().itemDrop, x = d?.slots[k]
      if (!d || !x?.pid || x.given || !getRoot().players?.[x.pid]) return
      await write({ [`players/${x.pid}/cards/item_${d.run}_${k}`]: newCard(x.cardId, 'item_drop'), [`itemDrop/slots/${k}/given`]: true, ...(CARDS[x.cardId].tier === 'III' ? gained(x.pid, x.cardId) : {}) })
    },
    autoTeam() {
      const l = Object.entries(getRoot().players ?? {}), n = { red: l.filter(([, p]) => p.team === 'red').length, white: l.filter(([, p]) => p.team === 'white').length }, u: Record<string, Team> = {}
      const free = l.filter(([, p]) => !p.team).map(([pid]) => [Math.random(), pid] as const).sort((a, b) => a[0] - b[0])
      for (const [, pid] of free) { const t: Team = n.red < n.white || (n.red === n.white && Math.random() < 0.5) ? 'red' : 'white'; n[t]++; u[`players/${pid}/team`] = t }
      return free.length ? write(u) : Promise.resolve()
    },

    // ── 明拍 ──
    showAuction: (a: State['auction']) => set(at('state/auction'), a),
    async sellLot(name: string, pid: string, price: number) {
      const p = getRoot().players?.[pid]
      if (!p) throw new UserError('揀得標人先')
      if (!Number.isInteger(price) || price < 0) throw new UserError('價錢要係 0 或以上嘅整數')
      if (price > p.balance) throw new UserError(`出價無效：${p.name} 得 ${p.balance} 幣`)
      const id = key(), label = name.trim() || '神秘拍品', ts = now()
      await write(money([{ id: `lot_${id}`, pid, delta: -price, reason: label, kind: 'win', refId: `lot:${id}` }], {
        [`swapLots/${id}`]: { name: label, winnerPid: pid, price, ts, phase: st().phase },
        'state/auction': { name: label, price, pid, soldAt: ts },
      }).u)
    },
    async cancelLot(id: string) {
      const lot = getRoot().swapLots?.[id]
      if (!lot || lot.cancelled) throw new UserError('已經取消咗')
      const l = `lot_${id}`
      await write(money([{ id: `${l}_undo`, pid: lot.winnerPid, delta: lot.price, reason: `取消成交：${lot.name}`, undoOf: l }],
        { [`swapLots/${id}/cancelled`]: true, [`ledger/${l}/undone`]: true, 'state/auction': null }).u)
    },

    // ── 2 選 1 ──
    startDiscuss: (n: number, sec: number) => set(at(`choices/c${n}/discussUntil`), sec ? now() + sec * 1000 : null),
    startChoice: (n: number, sec: number) =>
      write({ [`choices/c${n}/openedAt`]: now(), [`choices/c${n}/closesAt`]: sec ? now() + sec * 1000 : null, [`choices/c${n}/discussUntil`]: null }),
    closeChoice: (n: number) => set(at(`choices/c${n}/closesAt`), now()),
    async revealChoice(n: number, top: string[], bottom: string[]) {
      const r = getRoot(), c = r.choices?.[`c${n}`]
      if (c?.result) throw new UserError('已經揭曉咗')
      const players = r.players ?? {}
      const s = settleChoice(n, players, c?.picks ?? {}, { top, bottom, threshold: cfg().choice2Threshold })
      const t0 = now(), flips: Record<string, number> = {}
      let t = t0 + 1500
      for (const pid of Object.keys(players).sort((a, b) => players[a].createdAt - players[b].createdAt)) {
        flips[pid] = t += s.cards[pid] ? 2600 : 1100
      }
      const att = c?.attempt ?? 0
      const entries = Object.entries(s.payouts).filter(([, v]) => v).map(([pid, delta]) => ({
        id: `c${n}_${att}_${pid}`, pid, delta, ts: flips[pid], refId: `choice:${n}`,
        reason: `2 選 1 #${n}${s.cards[pid] ? ` 機會 ${s.cards[pid]}` : ''}`,
      }))
      await write(money(entries, { [`choices/c${n}/closesAt`]: c?.closesAt ?? t0, [`choices/c${n}/result`]: { revealedAt: t0, flips, ...s } }).u)
    },
    /** 揀錯頭 3 / 尾 3 時用：退返晒再揭過。 */
    async undoReveal(n: number) {
      const r = getRoot(), c = r.choices?.[`c${n}`]
      if (!c?.result) return
      const att = c.attempt ?? 0, u: Record<string, unknown> = { [`choices/c${n}/result`]: null, [`choices/c${n}/attempt`]: att + 1 }
      const entries: Entry[] = []
      for (const pid in c.result.payouts) {
        const id = `c${n}_${att}_${pid}`, e = r.ledger?.[id]
        if (!e || e.undone || !r.players?.[pid]) continue
        entries.push({ id: `${id}_undo`, pid, delta: -e.amount, reason: `撤回：${e.reason}`, undoOf: id, ts: Math.max(now(), e.ts) })
        u[`ledger/${id}/undone`] = true
      }
      await write(money(entries, u).u)
    },

    // ── 暗拍 ──
    async nextGift() {
      const r = getRoot(), cur = r.state?.sealedRound ? r.sealed?.[r.state.sealedRound] : undefined
      if (cur && ['shown', 'bidding', 'tie'].includes(cur.status)) throw new UserError('今輪未完')
      const plan = sealedPlan(r, Math.random, r.state?.nextGift), clear = { 'state/nextGift': null }
      if (plan.kind === 'done') throw new UserError('全部拍晒')
      if (plan.kind === 'stuck') throw new UserError('剩低嘅禮物冇人投得，用「手動派」')
      const id = `r${String(Object.keys(r.sealed ?? {}).length + 1).padStart(3, '0')}`, t = now(), soldAt = t + 4000
      if (plan.kind === 'next') return write({ ...clear, [`sealed/${id}`]: { giftNo: plan.giftNo, startedAt: t, status: 'shown' }, 'state/sealedRound': id })
      if (plan.kind === 'auto') return write({ ...clear, ...assign(id, plan.giftNo, plan.pid, 0, { revealAt: t, soldAt, price: 0, winnerPid: plan.pid, auto: true }, t) })
      // 剩低自己份：最後嗰位攞上一份，上一份得主改攞呢份
      const u = money([
        { id: `sealed_${id}`, pid: plan.pid, delta: 0, reason: `禮物 #${plan.withGift}`, ts: soldAt, kind: 'win', refId: `sealed:${id}` },
        { id: `sealed_${id}_b`, pid: plan.withPid, delta: 0, reason: `對調做禮物 #${plan.giftNo}`, ts: soldAt, kind: 'win', refId: `sealed:${id}` },
      ]).u
      return write({
        ...u, ...clear, 'state/sealedRound': id,
        [`sealed/${id}`]: { giftNo: plan.giftNo, startedAt: t, status: 'sold', result: { revealAt: t, soldAt, price: 0, winnerPid: plan.withPid, auto: true, swap: { giftNo: plan.withGift, pid: plan.pid } } },
        [`gifts/g${plan.giftNo}/status`]: 'sold', [`gifts/g${plan.giftNo}/winnerPid`]: plan.withPid,
        [`gifts/g${plan.giftNo}/price`]: 0, [`gifts/g${plan.giftNo}/soldAt`]: soldAt,
        [`gifts/g${plan.withGift}/winnerPid`]: plan.pid,
      })
    },
    showCatalog() {
      const s = st(), r = s.sealedRound ? getRoot().sealed?.[s.sealedRound] : undefined
      if (r && (r.status === 'bidding' || r.status === 'tie')) throw new UserError('今輪未完')
      return write({ 'state/sealedRound': null, ...(r?.status === 'shown' ? { [`sealed/${s.sealedRound}/status`]: 'cancelled' } : {}) })
    },
    startBidding: (id: string, sec = 20) => write({ [`sealed/${id}/status`]: 'bidding', [`sealed/${id}/deadline`]: now() + sec * 1000, [`sealed/${id}/bids`]: null }),
    extend(id: string, sec: number) {
      const d = getRoot().sealed?.[id]?.deadline
      if (!d || d < now()) throw new UserError('已經截止')
      return set(at(`sealed/${id}/deadline`), d + sec * 1000)
    },
    async settle(id: string) {
      const r = getRoot(), rd = r.sealed?.[id]
      if (!rd || rd.status !== 'bidding') return
      const j = judge(rd.bids, eligible(r, rd.giftNo)), t = now()
      if (!j.ordered.length) return write({
        [`sealed/${id}/status`]: 'unsold', [`sealed/${id}/result`]: { revealAt: t, price: 0 },
        [`gifts/g${rd.giftNo}/status`]: 'queued', [`gifts/g${rd.giftNo}/queuedAt`]: t,
      })
      // 平手：得一個人有優先特權就佢贏；多過一個就由 MC 喺佢哋之中揀
      const vip = j.top.length > 1 ? j.top.filter((p) => holds(r, p, 'priority')) : []
      if (vip.length === 1) {
        const soldAt = t + j.ordered.length * BID_STEP + 2400
        return write({ ...assign(id, rd.giftNo, vip[0], j.price, { revealAt: t, soldAt, price: j.price, winnerPid: vip[0], ordered: j.ordered, tie: j.top, priority: vip[0] }), ...usePriority(vip[0], soldAt - 1500) })
      }
      if (vip.length) j.top = vip
      if (j.top.length > 1) return write({ [`sealed/${id}/status`]: 'tie', [`sealed/${id}/result`]: { revealAt: t, price: j.price, ordered: j.ordered, tie: j.top } })
      const soldAt = t + j.ordered.length * BID_STEP + 900
      return write(assign(id, rd.giftNo, j.top[0], j.price, { revealAt: t, soldAt, price: j.price, winnerPid: j.top[0], ordered: j.ordered }))
    },
    async breakTie(id: string, pid: string) {
      const rd = getRoot().sealed?.[id]
      if (rd?.status !== 'tie' || !rd.result?.tie?.includes(pid)) throw new UserError('今輪唔係平手')
      return write({ ...assign(id, rd.giftNo, pid, rd.result.price, { ...rd.result, winnerPid: pid, soldAt: now() + 300 }), ...(holds(getRoot(), pid, 'priority') ? usePriority(pid, now()) : {}) })
    },
    /** 後備：直接派俾某人，價錢 0。 */
    async giveGift(giftNo: number, pid: string) {
      const r = getRoot(), g = r.gifts?.[`g${giftNo}`]
      const cur = r.state?.sealedRound ? r.sealed?.[r.state.sealedRound] : undefined
      if (cur?.status === 'bidding' || cur?.status === 'tie') throw new UserError('今輪未完')
      if (!g || g.status === 'sold') throw new UserError('呢份已經派咗')
      if (g.ownerPid === pid) throw new UserError('唔可以派返俾送禮人')
      if (wonGift(r, pid)) throw new UserError('佢已經有禮物')
      const id = `r${String(Object.keys(r.sealed ?? {}).length + 1).padStart(3, '0')}`, t = now()
      return write(assign(id, giftNo, pid, 0, { revealAt: t, soldAt: t + 1500, price: 0, winnerPid: pid, auto: true }, t))
    },
    async cancelSealed(id: string) {
      const r = getRoot(), rd = r.sealed?.[id]
      if (rd?.status !== 'sold' || !rd.result?.winnerPid) throw new UserError('已經取消咗')
      const later = Object.entries(r.sealed ?? {}).some(([k, x]) => k > id && x.status === 'sold' && x.result?.swap)
      if (later) throw new UserError('之後有對調，先取消最後嗰輪')
      const g = `gifts/g${rd.giftNo}`, l = `sealed_${id}`
      const u: Record<string, unknown> = {
        [`sealed/${id}/status`]: 'cancelled', [`ledger/${l}/undone`]: true, [`${g}/status`]: 'open',
        [`${g}/winnerPid`]: null, [`${g}/price`]: null, [`${g}/soldAt`]: null, [`${g}/unwrapped`]: null, 'state/sealedRound': null,
      }
      const sw = rd.result.swap
      if (sw) { u[`gifts/g${sw.giftNo}/winnerPid`] = rd.result.winnerPid; u[`ledger/${l}_b/undone`] = true }
      if (rd.result.price) money([{ id: `${l}_undo`, pid: rd.result.winnerPid, delta: rd.result.price, reason: `取消成交：禮物 #${rd.giftNo}`, undoOf: l }], u)
      return write(u)
    },

    // ── 拆禮物 ──
    showUnwrap: (giftNo: number) => set(at('state/unwrap'), { giftNo }),
    openUnwrap: (giftNo: number) => write({ 'state/unwrap/openedAt': now(), [`gifts/g${giftNo}/unwrapped`]: true }),

    // ── 玩家 ──
    async addPlayers(names: string[]): Promise<number> {
      const list = names.map(cleanName).filter(Boolean)
      let made: string[] = []
      const ids = list.map(key)
      await runTransaction(at('players'), (cur: Record<string, Player> | null) => {
        const all = { ...(cur ?? {}) }
        made = []
        list.forEach((n, i) => {
          if (Object.values(all).some((p) => p.nameKey === nameKey(n))) return
          all[ids[i]] = newPlayer(n, AVATARS[Object.keys(all).length % AVATARS.length], null, i)
          made.push(ids[i])
        })
        return all
      }, { applyLocally: false })
      const u: Record<string, unknown> = {}
      for (const pid of made) { const [i, e] = startEntry(pid, cfg().startCoins); u[`ledger/${i}`] = e }
      if (made.length) await write(u)
      return made.length
    },
    setTeam: (pid: string, team: Team | null) => set(at(`players/${pid}/team`), team),
    rename(pid: string, name: string) {
      const k = nameKey(name)
      if (!k) throw new UserError('名唔可以空白')
      if (Object.entries(getRoot().players ?? {}).some(([id, p]) => id !== pid && p.nameKey === k)) throw new UserError('已經有人用呢個名')
      return write({ [`players/${pid}/name`]: cleanName(name), [`players/${pid}/nameKey`]: k })
    },
    unbind: (pid: string) => write({ [`players/${pid}/deviceUid`]: null, [`deviceRequests/${pid}`]: null }),
    deletePlayer(pid: string) {
      const r = getRoot(), g = giftOf(r, pid)
      if (wonGift(r, pid) || g?.[1].status === 'sold') throw new UserError('佢嘅禮物已經成交，或者佢已經投得禮物；要先取消成交')
      const u: Record<string, unknown> = { [`players/${pid}`]: null, [`deviceRequests/${pid}`]: null, [`ready/${pid}`]: null, [`presence/${pid}`]: null }
      if (g) u[`gifts/g${g[0]}`] = null
      for (const n of [1, 2, 3]) u[`choices/c${n}/picks/${pid}`] = null
      return write(u)
    },
    editGift(no: number, adjectives: string[], catalogIdx: number) {
      if (adjectives.some((s) => !s.trim())) throw new UserError('3 個形容詞都要填')
      return write({ [`gifts/g${no}/adjectives`]: adjectives.map((s) => s.trim()), [`gifts/g${no}/catalogIdx`]: catalogIdx })
    },

    // ── 設定 ──
    setConfig: (c: Partial<Config>) => update(at('config'), c),
    resetGifts() {
      if (Object.values(getRoot().gifts ?? {}).some((g) => g.status === 'sold')) throw new UserError('已經有禮物成交，唔可以重置號碼池')
      return remove(at('gifts'))
    },
    /** 綵排完用：保留玩家、隊伍、裝置同禮物登記，其他由頭嚟過。 */
    resetProgress() {
      const r = getRoot(), c = cfg(), ledger: Record<string, unknown> = {}, sold: Record<string, number> = {}
      const u: Record<string, unknown> = { state: DEFAULT_STATE, choices: null, sealed: null, swapLots: null, ready: null, reaction: null, hunt: null, quiz: null, draws: null, spy: null, photo: null, results: null, awards: null, bank: null, shop: null, cardUses: null, banners: null, itemDrop: null }
      // 彩排賣咗嘅庫存加返
      for (const e of Object.values(r.ledger ?? {})) { const [kind, id, , stock] = (e.item ?? '').split(':'); if (kind === 'card' && !e.undone) { const k = stock as 'shopStock' | 'blackStock'; sold[`config/cards/${id}/${k}`] = (sold[`config/cards/${id}/${k}`] ?? cardCfg(r, id as CardId)[k]) + 1 } }
      Object.assign(u, sold)
      for (const pid in r.players ?? {}) {
        for (const f of ['cards', 'activeMultiplier', 'owned', 'theme', 'sticker']) u[`players/${pid}/${f}`] = null
        if ((FRAMES[r.players![pid].frame ?? '']?.price ?? 0) > 0) u[`players/${pid}/frame`] = null
        u[`players/${pid}/balance`] = c.startCoins; const [i, e] = startEntry(pid, c.startCoins); ledger[i] = e }
      for (const k in r.gifts ?? {}) {
        u[`gifts/${k}/status`] = 'open'
        for (const f of ['winnerPid', 'price', 'soldAt', 'queuedAt', 'unwrapped']) u[`gifts/${k}/${f}`] = null
      }
      return write({ ...u, ledger })
    },
    async wipe() { const { qr, questions, spyTopics, photoPrompts, wordBanks } = getRoot(); await set(ref(db), { qr: qr ?? null, questions: questions ?? null, spyTopics: spyTopics ?? null, photoPrompts: photoPrompts ?? null, wordBanks: wordBanks ?? null }); await api.ensureInit() },
  }

  function usePriority(pid: string, ts: number) { return { ...used(holds(getRoot(), pid, 'priority')!, { pid, cardId: 'priority', status: 'done' }), ...banner(`◈ ${nameOf(pid)} 用咗優先特權！`, { pid, ts }) } }
  function assign(id: string, giftNo: number, pid: string, price: number, result: Record<string, unknown>, startedAt?: number) {
    const soldAt = result.soldAt as number, g = `gifts/g${giftNo}`
    return money([{ id: `sealed_${id}`, pid, delta: -price, reason: `禮物 #${giftNo}`, ts: soldAt, kind: 'win', refId: `sealed:${id}` }], {
      ...(startedAt ? { [`sealed/${id}`]: { giftNo, startedAt, status: 'sold', result } } : { [`sealed/${id}/status`]: 'sold', [`sealed/${id}/result`]: result }),
      'state/sealedRound': id,
      [`${g}/status`]: 'sold', [`${g}/winnerPid`]: pid, [`${g}/price`]: price, [`${g}/soldAt`]: soldAt,
    }).u
  }
  return api
}
export type Api = ReturnType<typeof createApi>
