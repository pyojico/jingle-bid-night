# Jingle Bid Night 網站（M1–M4）

| 路由 | 用途 |
|---|---|
| `/` | 玩家手機 |
| `/screen` | 大螢幕（16:9） |
| `/admin` | MC 控制（passcode） |

## 本機開發

| 指令 | 做咩 |
|---|---|
| `npm install` | 第一次先要 |
| `npm run emu` | 本機登入 + 資料庫（開住佢；資料只喺記憶體，熄咗就冇） |
| `npm run dev` | 開網站 http://localhost:5173 ；admin passcode 預設 `1227` |
| `npm run seed` | 加 10 個假玩家；`npm run seed -- --unbound` 就唔綁裝置，等你扮佢哋登入 |
| `npm test` | 引擎測試（要先熄咗 `emu`；`emu` 開住就用 `npx vitest run`） |

`npm run dev` 永遠用本機資料庫，唔會掂到真資料。同一個 WiFi 嘅手機可以開 `http://<電腦 IP>:5173`。
官方 Database emulator 喺香港下載唔到，所以用 `scripts/dev-db.mjs` 代替；佢會執行同一份 `database.rules.json`。

## 上線（第一次）

1. https://console.firebase.google.com → 開 project（唔使 Analytics）
2. Build → Authentication → Sign-in method → 開 **Anonymous**
3. Build → Realtime Database → Create（揀 Singapore）→ locked mode
4. Project settings → Your apps → Web → 抄設定
5. 複製 `.env.example` 做 `.env`，填設定同 `ADMIN_PASSCODE`
6. `firebase login`，再 `firebase use --add` 揀返個 project
7. `npm run deploy`

之後改完嘢，只要再行 `npm run deploy`。

## 派對當日次序

1. 開 `/admin`（第一次開會自動寫入預設 game 列表）→ 設定 → 確認 N、開局幣
2. 玩家 → 預先加名單、揀紅白（玩家打返同一個名就會認到）
3. 大螢幕電腦開 `/screen`，全螢幕
4. 綵排完：設定 → **重置進度**（保留玩家同禮物登記）
5. 冇嚟嘅人要喺「玩家」刪走，否則 2 選 1 #2「全部人」同暗拍份數會計埋佢
6. 暗拍時最少要有一部 admin 開住，倒數完先會自動判定

## 試玩頁 `/test`

一撳就玩到任何一個 game：反應力、估歌王、知識題、獎金賽、3 條 2 選 1、暗拍。

| 項目 | 要知 |
|---|---|
| 對手 | 9 個電腦對手，會自己撳、答、揀同出價 |
| 資料 | 只喺部機嘅記憶體，唔連 Firebase；重新整理就冇，唔會影響派對 |
| 密碼 | 同 `/admin` 一樣，入過一次就記住 |
| 畫面 | 用返真正嘅玩家畫面；「睇大螢幕」可以睇同一局嘅投影畫面 |
| 獎金賽 | 撳卡當掃到，或者用「掃 QR」對住任何 QR 試鏡頭 |

## 神經反應力（M2）同獎金賽（M3）

喺 admin「遊戲」分頁控制；當前 game 要轉到嗰個先開始到。

| 項目 | 要知 |
|---|---|
| 反應力 | 偷步、冇撳、慢過 999ms 都當 999；同分同獎；5 回合完咗撳一下派 +50／+30／+20 |
| 印 QR | **一定要喺正式網站個 admin 印**（QR 入面係網址），A4 一張 15 個 |
| 重新生成 QR | 會令印咗嘅紙全部作廢；「重置進度」同「清空資料」就唔會 |
| 掃 QR | 叫大家用網站入面個「掃 QR」掣。用手機相機會開另一個瀏覽器嘅話，要重新登入同等 MC 批准 |
| 入錢包 | 自己撳收手，或者時間到自動入；踩炸彈清零出局 |

## 估歌王 / 問答（M4）

喺 admin「遊戲」→「估歌 / 問答」控制。

| 項目 | 要知 |
|---|---|
| 題庫 | 搜歌撳「+ 加」，錯答案自動用同一個歌手嘅其他歌，可以改；另有 8 條聖誕知識題樣本 |
| 聲音 | 開場後每人撳一次「測試聲音」；中途重新整理過，可能要再撳「開聲」 |
| 喺邊播歌 | 手機／大螢幕／兩邊；大螢幕要喺電腦撳一次「開聲」 |
| 計分 | 答啱 1000 跌到 500，越快越高；答錯 0；頭 3 名 +50／+30／+20 |
| 出事 | 「重玩今題」會清走今題答案再播 |
| 後備知識題 | 喺「流程」將嗰個 game 嘅「喺網站玩」改做「估歌 / 問答」，開場揀「知識」 |
| 試聽 | 直接由 Apple 播，要上網；題庫喺「重置進度」同「清空資料」都會保留 |

## 同規格唔同嘅地方

| 規格 | 而家 | 原因 |
|---|---|---|
| `/giftPool` | 由 `/gifts` 計返邊個號碼未用，用 transaction 抽 | 中途斷線唔會流失號碼；刪玩家會自動放返號碼 |
| `/devices`、`/toasts` | 冇；由 `players.deviceUid` 同 `ledger` 得出 | 少一份會唔同步嘅資料 |
| `balance` 用 transaction | 用 multi-path atomic update + `increment` | 餘額、記錄、拍賣結果一齊成功或者一齊失敗，唔會重複扣 |
| `adminPasscodeHash` 放 `/config` | build 時由 `.env` 計 hash | 唔使經資料庫 |
