export type Phase =
  | 'lobby' | 'choice1' | 'individual' | 'choice1_reveal' | 'swap' | 'choice2'
  | 'team' | 'results' | 'choice3' | 'chaos_auction' | 'sealed' | 'unwrap'
export type Team = 'red' | 'white'
export type Map<T> = Record<string, T>

export interface Config { playerCount: number; startCoins: number; choice2Threshold: number }
export interface Player {
  name: string; nameKey: string; avatar: string; team?: Team | null
  balance: number; deviceUid?: string | null; createdAt: number
}
export type GameKind = 'none' | 'reaction' | 'hunt' | 'quiz' | 'spy' | 'photo'
export interface Game {
  name: string; type: 'individual' | 'team'; rounds: number; ruleText: string; order: number
  noRank?: boolean // 唔計入個人賽排名（例如獎金賽）
  kind?: GameKind // 網站上玩嘅 game
  draw?: boolean // 團隊賽：每回合由網站每隊抽 1 人
}
/** ts 可以係將來時間：手機到時先彈 toast 同更新餘額，等大螢幕動畫先行。 */
export interface Ledger {
  pid: string; amount: number; reason: string; ts: number; nonce: string
  kind?: 'coin' | 'win'; undone?: boolean; undoOf?: string; refId?: string; gameId?: string; phase?: Phase
}
export interface Gift {
  ownerPid: string; adjectives: string[]; catalogIdx: number
  status: 'open' | 'sold' | 'queued'
  winnerPid?: string | null; price?: number | null; soldAt?: number | null
  queuedAt?: number | null; unwrapped?: boolean | null
}
export type Opt = 'A' | 'B'
export interface ChoiceResult {
  revealedAt: number; outcome: string
  options: Map<Opt>; payouts: Map<number>; cards?: Map<string>; flips: Map<number>
}
export interface Choice {
  openedAt?: number; closesAt?: number | null; discussUntil?: number | null; attempt?: number
  picks?: Map<{ option: Opt; ts: number }>; result?: ChoiceResult
}
export interface Lot { name: string; winnerPid: string; price: number; ts: number; phase: Phase; cancelled?: boolean }
export interface Round {
  giftNo: number; startedAt: number; deadline?: number
  status: 'shown' | 'bidding' | 'tie' | 'sold' | 'unsold' | 'cancelled'
  bids?: Map<{ amount: number; ts: number }>
  result?: {
    revealAt: number; soldAt?: number; winnerPid?: string; price: number
    ordered?: { pid: string; amount: number }[]; tie?: string[]
    auto?: boolean; swap?: { giftNo: number; pid: string } // 同邊份、邊個對調
  }
}
export interface State {
  phase: Phase; gameId?: string | null; roundNo: number
  view: 'game' | 'rank'; rulesOpen: boolean
  sealedRound?: string | null
  auction?: { name: string; price: number; pid?: string | null; soldAt?: number | null } | null
  unwrap?: { giftNo: number; openedAt?: number | null } | null
  award?: string | null
  playing?: boolean | null // 團隊賽：規則頁 → 進行中
}
/** 神經反應力。key = 'r' + round；times 由手機本地計，每回合只可以寫一次。 */
export interface Reaction { run: string; round: number; key: string; startedAt: number; greenAt: number; times?: Map<Map<number>>; paid?: boolean }
export type QrType = 'coin' | 'double' | 'card' | 'bomb' | 'empty'
export interface QrItem { no: number; type: QrType; value: number }
export interface HuntPlayer { amount: number; status: 'in' | 'bust' | 'out'; at: number }
export interface Hunt {
  run: string; startedAt: number; endsAt: number
  claims?: Map<{ pid: string; ts: number; pool: number }>; pool?: Map<HuntPlayer>
}
export interface Song { trackId: number; title: string; artist: string; url: string; art?: string }
/** 題庫。歌曲題 answer = 歌名；開場嗰陣先洗亂選項。 */
export interface Question { type: 'song' | 'text'; text: string; answer: string; wrong: string[]; order: number; song?: Song }
export interface QuizItem { type: 'song' | 'text'; text: string; options: string[]; answer: number; song?: Song }
export type Where = 'phone' | 'screen' | 'both'
/** idx 0 = 開場（測試聲音）；key = 'q' + idx。 */
export interface Quiz {
  run: string; gameId?: string | null; total: number; limit: number; where: Where; items: Map<QuizItem>
  idx: number; key: string; startAt?: number; endsAt?: number
  answers?: Map<Map<{ option: number; ms: number }>>; sound?: Map<true>; paid?: boolean
}
/** 誰是臥底：一條題目 = 兩首歌；開始嗰下先抽邊首係臥底歌。 */
export interface SpyTopic { name: string; a: Song; b: Song; order: number }
/** a = 大隊首歌，b = 臥底首歌。 */
export interface SpyRound { dancers: Map<true>; topicId?: string; topic?: string; a?: Song; b?: Song; spy?: string }
export interface Spy {
  run: string; gameId?: string | null; round: number; key: string; rounds: Map<SpyRound>
  startAt?: number | null; endsAt?: number | null; voteEndsAt?: number | null
  votes?: Map<Map<{ pid: string; ms: number }>>; sound?: Map<true>
}
/** 影相任務：相喺 WhatsApp group，網站出題、倒數同記頭 3 名。idx 0 = 未開始。 */
export interface Photo { run: string; gameId?: string | null; prompts: Map<string>; total: number; limit: number; idx: number; key: string; startAt?: number; endsAt?: number; wins?: Map<Map<number>> }
/** 每回合抽中嘅人。at 之前大螢幕同手機都未揭。 */
export interface Draw { red?: string; white?: string; at: number }
/** 每個 game 嘅結果。ts = 已經定咗；撤回就 attempt + 1，等 ledger id 唔會撞。auto = 網站 game 自己派嘅；by = 每次派嘅獨立編號，database rules 靠佢擋重複。 */
export interface GameResult { attempt: number; ts?: number; win?: Map<number>; team?: Team | 'tie'; mult?: number; ids?: Map<string>; auto?: boolean; by?: string }
/** 獎項 / 隱藏獎金。ids: pid → ledger id；openAt 之前大螢幕未揭。 */
export interface Award { attempt: number; name: string; openAt?: number; ids?: Map<string>; by?: string }
export interface Root {
  draws?: Map<Map<Draw>> // gameId → r{回合}
  spyTopics?: Map<SpyTopic>; spy?: Spy; photoPrompts?: string; photo?: Photo
  results?: Map<GameResult>; awards?: Map<Award>
  questions?: Map<Question>; quiz?: Quiz
  reaction?: Reaction; qr?: Map<QrItem>; hunt?: Hunt
  config?: Config; state?: State; games?: Map<Game>; players?: Map<Player>
  deviceRequests?: Map<{ uid: string; ts: number }>; presence?: Map<Map<true>>; ready?: Map<true>
  ledger?: Map<Ledger>; gifts?: Map<Gift>; choices?: Map<Choice>; swapLots?: Map<Lot>; sealed?: Map<Round>
}
