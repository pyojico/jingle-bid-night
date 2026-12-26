import { DEFAULT_CARDS, DEFAULT_DIST, DEFAULT_DROP } from './cards'
import type { Config, Game, Map, Phase, State } from './types'

export const DEFAULT_CONFIG: Config = { playerCount: 10, startCoins: 100, choice2Threshold: 6, cards: DEFAULT_CARDS, dropTable: DEFAULT_DROP, itemDist: DEFAULT_DIST }
export const DEFAULT_STATE: State = { phase: 'lobby', gameId: null, roundNo: 1, view: 'game', rulesOpen: false }

// U+FE0E：迫 iPhone 用單色字形，唔好變彩色 emoji
export const AVATARS = ['☃', '❄', '✦', '☾', '♛', '♞', '✿', '❦', '♠', '♣', '♥', '♦'].map((c) => c + '\uFE0E')

export const PHASES: { id: Phase; name: string; en: string; sub: string; rules?: string }[] = [
  { id: 'lobby', name: '大廳', en: 'WELCOME', sub: '登入 · 登記禮物' },
  { id: 'choice1', name: '2 選 1 #1', en: 'CHOICE I', sub: '祝福 / 庇護' },
  { id: 'individual', name: '個人賽', en: 'SOLO GAMES', sub: '10 人各自為戰' },
  { id: 'choice1_reveal', name: '#1 揭曉', en: 'CHOICE I', sub: '祝福 / 庇護 揭曉' },
  { id: 'bonus', name: '獎金賽', en: 'BONUS HUNT', sub: '幸運 QR + 炸彈' },
  { id: 'item_drop', name: '道具降臨', en: 'ITEM DROP', sub: '30 張特權卡',
    rules: '玩法：30 張蓋住嘅卡，喺手機撳邊張就攞邊張。\n規則：每人最多 3 張，先到先得，30 秒完。\n用法：張卡會入咗你錢包，撳「使用」就得。' },
  { id: 'swap', name: 'Swap Market', en: 'SWAP MARKET', sub: '寶物交換 · 明拍',
    rules: '玩法：直接 show 實物，物主可以做 10 秒推銷，大家舉牌喊價。\n規則：唔限每人買幾多件；物主唔收幣。\n勝出：最高價者得，出價唔可以超過自己餘額。' },
  { id: 'choice2', name: '2 選 1 #2', en: 'CHOICE II', sub: '公共 / 個人' },
  { id: 'team', name: '團隊賽', en: 'TEAM BATTLE', sub: '紅白大戰' },
  { id: 'results', name: '最終結算', en: 'RESULTS', sub: '排名 · 獎項' },
  { id: 'choice3', name: '2 選 1 #3', en: 'CHOICE III', sub: '機會 / 命運' },
  { id: 'sealed', name: 'Dear Santa 暗拍', en: 'FINAL BID', sub: '終極禮物拍賣',
    rules: '玩法：每輪隨機一份禮物，20 秒內喺手機出價或者放棄。\n規則：每人只可以得一份；唔可以投自己送嘅禮物。\n勝出：最高價得；平手包剪揼；全部放棄就放去最尾再拍。\n提示：之後仲有大亂拍搶菲林相機，諗清楚留幾多幣。' },
  { id: 'chaos_auction', name: '大亂拍', en: 'CHAOS AUCTION', sub: '明拍',
    rules: '玩法：現場舉牌喊價，最高價者得。\n規則：唔限每人買幾多件，出價唔可以超過自己餘額。\n主角：菲林相機。' },
  { id: 'unwrap', name: '拆禮物', en: 'UNWRAP', sub: '揭曉送禮人' },
  { id: 'card', name: '個人卡片', en: 'YOUR CARD', sub: '全場排名' },
]
export const phaseInfo = (p: Phase) => PHASES.find((x) => x.id === p) ?? PHASES[0]

const g = (type: Game['type'], order: number, name: string, rounds: number, ruleText: string, noRank = false, kind: Game['kind'] = 'none'): Game =>
  ({ type, order, name, rounds, ruleText, noRank, kind })
export const DEFAULT_GAMES: Map<Game> = {
  i1: g('individual', 1, '神經反應力', 5, '玩法：手機由紅轉綠即刻撳。\n計分：偷步當 999ms，玩 5 回合。\n勝出：平均反應時間最快。', false, 'reaction'),
  i2: g('individual', 2, '精選估歌王', 1, '玩法：每部手機播 30 秒試聽，4 選 1。\n計分：答啱先有分，越快越高分。\n勝出：總分最高。', false, 'quiz'),
  i3: g('individual', 3, '影相任務（金色回合）', 1, '玩法：按指令影相，send 去 WhatsApp group。\n計分：每條指令最快頭 3 名有 3、2、1 分。\n勝出：總分最高；今個 game 幣 ×2。', false, 'photo'),
  i4: g('individual', 4, '誰是臥底音樂版', 2, '玩法：每輪一半人戴耳機跳舞，1 個臥底聽唔同歌，連佢自己都唔知；其他人投票。\n規則：臥底得票最多先算被捉，平手當走甩。\n計分：投中 +2；捉到臥底，其他舞者 +1；臥底走甩 +3。', false, 'spy'),
  i5: g('individual', 5, '獎金賽', 1, '玩法：喺場地周圍搵 QR／信封，有幣亦有炸彈。\n規則：踩炸彈獎金池清零，可以隨時收手。\n今個 game 唔計個人排名。', true, 'hunt'),
  t1: g('team', 1, '三杯過三關', 3, '玩法：3×3 格，每隊 3 隻杯接力拋，杯反轉企穩先擺得。\n規則：3 隻擺晒未連線，要再拋先搬得。\n勝出：先連成一線；3 局 2 勝。'),
  t2: g('team', 2, '瞄準！插！', 5, '玩法：背住牛奶樽，用手機前鏡頭睇住，倒行插木棍。\n規則：1v1 鬥快，每回合每隊抽 1 人。\n勝出：5 回合贏得多嗰隊。'),
  t3: g('team', 3, '形聲形色大電視', 2, '玩法：描述者口講動作，表演者做並估題目。\n規則：唔准講題目字眼；每組 90 秒，每隊 2 組。\n勝出：估中最多。'),
  t4: g('team', 4, '記憶畫畫', 1, '玩法：聽 20 個詞，5 人分工各畫 4 格。\n之後答「第 X 格係咩」，負責嗰個人答，隊友可以討論 5 秒。\n勝出：答啱最多。'),
  t5: g('team', 5, '聖誕帽蒙眼影相', 2, '玩法：戴帽遮眼，15 秒內喺指定範圍任影。\n計分：影到對方幾多人就幾多分，每隊 2 次。\n勝出：總分最高。'),
  t6: g('team', 6, '時間感挑戰', 5, '玩法：MC 計時，兩隊代表估過咗幾多秒。\n計分：每回合最接近得 1 分。\n勝出：5 回合總分最高。'),
  t7: g('team', 7, '三項鐵人', 1, '玩法：5 個小遊戲連環挑戰。\n勝出：最快完成嗰隊。'),
  t8: g('team', 8, '暴力拆禮物', 1, '玩法：全部人圍圈，戴焗爐手套拆多層禮物。\n規則：擲骰擲到指定結果就換人。\n勝出：拆開最後一層嗰隊。'),
}

/** 團隊賽待機頁：邊個出場、要準備咩。規則文字用返 game 自己嘅 ruleText，喺 admin 改到。 */
export const TEAM_INFO: Map<{ who: string; prep: string }> = {
  t1: { who: '全隊接力', prep: '排好次序，每人拋一次就換人' },
  t2: { who: '網站每回合每隊抽 1 人，抽過唔再抽', prep: '準備手機前鏡頭同木棍' },
  t3: { who: '自己派：描述者同表演者', prep: '每隊諗定 2 組人' },
  t4: { who: '全隊分工，每人負責 4 格', prep: '分好邊個記第幾格' },
  t5: { who: '自己派：每次 1 人戴帽', prep: '諗定兩次由邊個影' },
  t6: { who: '網站每回合每隊抽 1 人，抽過唔再抽', prep: '收埋手機同手錶' },
  t7: { who: '自己分配 5 個小遊戲', prep: '諗定邊個做邊樣' },
  t8: { who: '全部人圍圈', prep: '戴好焗爐手套' },
}
export const PHOTO_PROMPTS = ['影一樣紅色嘅嘢', '同一個對手隊成員自拍', '影 3 對唔同嘅鞋', '影一樣有聖誕感覺嘅嘢', '影一個圓形嘅嘢', '扮聖誕老人自拍'].join('\n')
/** 搜尋字；加入題庫嗰陣先去 iTunes 攞試聽。兩首節奏相近先難捉。 */
export const SPY_SAMPLES: [string, string, string][] = [
  ['聖誕金曲', 'Wham Last Christmas', 'Mariah Carey All I Want for Christmas Is You'],
  ['聖誕搖擺', 'Jingle Bell Rock Bobby Helms', 'Rockin Around the Christmas Tree Brenda Lee'],
  ['的士高', 'ABBA Dancing Queen', 'Bee Gees Stayin Alive'],
  ['派對舞曲', 'PSY Gangnam Style', 'LMFAO Party Rock Anthem'],
  ['廣東經典', '郭富城 對你愛不完', '草蜢 失戀陣線聯盟'],
  ['跳唔停', 'Taylor Swift Shake It Off', 'Mark Ronson Uptown Funk'],
]

/** 跟總覽第 5 節；隱藏獎金嘅名可以喺 admin 改。 */
export const DEFAULT_AWARDS: { id: string; name: string; hidden: boolean }[] = [
  { id: 'a1', name: '個人 MVP', hidden: false }, { id: 'a2', name: '綜合 MVP', hidden: false },
  { id: 'a3', name: '行最多路', hidden: false }, { id: 'a4', name: '拍賣最踴躍', hidden: false },
  { id: 'h1', name: '最多次 All in', hidden: true }, { id: 'h2', name: '神經反應最慢', hidden: true }, { id: 'h3', name: '公共忠臣', hidden: true },
]
export const SAMPLE_QUESTIONS = ([
  ['聖誕老人邊隻馴鹿有紅鼻？', 'Rudolph', 'Dasher', 'Comet', 'Blitzen'],
  ['《平安夜》Silent Night 原文係邊種語言？', '德文', '英文', '法文', '拉丁文'],
  ['「Feliz Navidad」係邊種語言嘅聖誕快樂？', '西班牙文', '意大利文', '葡萄牙文', '法文'],
  ['電影《Home Alone》個小主角叫咩名？', 'Kevin', 'Buzz', 'Harry', 'Marv'],
  ['12 月 26 日叫咩日？', 'Boxing Day', 'Black Friday', 'Good Friday', 'Labour Day'],
  ['喺澳洲過聖誕節係咩季節？', '夏天', '冬天', '春天', '秋天'],
  ['《The Twelve Days of Christmas》第 5 日收到咩？', '金戒指', '天鵝', '法國母雞', '鵪鶉'],
  ['電影入面嘅聖誕怪傑 Grinch 係咩色？', '綠色', '藍色', '紅色', '紫色'],
] as string[][]).map(([text, answer, ...wrong]) => ({ type: 'text' as const, text, answer, wrong }))

export interface OptionText { title: string; cond: string; reward: string }
export function choiceText(n: number, threshold: number): { title: string; A: OptionText; B: OptionText } {
  if (n === 1) return {
    title: '祝福定庇護？',
    A: { title: '祝福', cond: '押自己個人賽頭 3 名', reward: '中 +40 · 唔中 +10' },
    B: { title: '庇護', cond: '押自己個人賽尾 3 名', reward: '中 +60 · 唔中 +10' },
  }
  if (n === 2) return {
    title: '公共定個人？',
    A: { title: '公共', cond: `全部人都揀公共，人人 +100`, reward: `夠 ${threshold} 人 +40 · 唔夠就 0` },
    B: { title: '個人', cond: `公共夠 ${threshold} 人，你攞更多`, reward: `夠 ${threshold} 人 +70 · 唔夠 +20` },
  }
  return {
    title: '機會定命運？',
    A: { title: '機會', cond: '抽一張卡，賭一鋪', reward: '×2 · ×1.5 · +80 · +30 · ÷2 · 歸零（保底 30）' },
    B: { title: '命運', cond: '穩穩陣陣', reward: '+30' },
  }
}
