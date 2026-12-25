/** 起 10 個假玩家（唔同 uid）同禮物，只會寫入本機 dev-db。先行 npm run emu。 */
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, get, getDatabase, ref, update } from 'firebase/database'

const names = ['Amy', 'Ben', 'Cat', 'Dan', 'Eva', 'Fay', 'Gus', 'Ivy', 'Jay', '玩家十']
const icons = ['☃', '❄', '✦', '☾', '♛', '♞', '✿', '❦', '♠', '♣'].map((c) => c + '\uFE0E')
const adj = ['閃亮', '細細粒', '實用', '香噴噴', '毛茸茸', '搞笑', '暖笠笠', '復古', '神秘', '治癒', '好食', '粉紅色', '有聲', '可愛', '重手']
const real = process.argv.includes('--unbound') // --unbound：唔綁裝置，等你用瀏覽器扮佢哋登入
const update_ = {}
const nos = names.map((_, i) => i + 1).sort(() => Math.random() - 0.5)
let db
for (let i = 0; i < names.length; i++) {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-xmas', databaseURL: 'http://127.0.0.1:9000?ns=demo-xmas-default-rtdb' }, 's' + i)
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const { user } = await signInAnonymously(auth)
  if (!db) { db = getDatabase(app); connectDatabaseEmulator(db, '127.0.0.1', 9000) }
  const pid = 'seed' + i, t = Date.now()
  update_[`players/${pid}`] = { name: names[i], nameKey: names[i].toLowerCase(), avatar: icons[i], team: i % 2 ? 'white' : 'red', balance: 100, createdAt: t + i, ...(real ? {} : { deviceUid: user.uid }) }
  update_[`ledger/start_${pid}_${t}`] = { pid, amount: 100, reason: '開局', ts: t, nonce: 'seed', kind: 'coin' }
  update_[`gifts/g${nos[i]}`] = { ownerPid: pid, adjectives: [0, 5, 10].map((k) => adj[(i + k) % 15]), catalogIdx: 0, status: 'open' }
}
if ((await get(ref(db, 'players'))).exists()) { console.log('已經有玩家，先喺 admin 清空資料'); process.exit(1) }
await update(ref(db), update_)
console.log('seed 完成'); process.exit(0)
