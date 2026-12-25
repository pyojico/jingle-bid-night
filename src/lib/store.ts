import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, forceWebSockets, getDatabase, onDisconnect, onValue, push, ref, remove, set } from 'firebase/database'
import { createApi, type Ops } from './api'
import { DEFAULT_CONFIG, DEFAULT_STATE } from './defaults'
import { memoryDb } from './memdb'
import type { Root } from './types'

const env = import.meta.env
// npm run dev 永遠用 emulator，唔會掂到真資料；npm run build 用 .env 嘅真 project
const emu = env.DEV
/** 試玩頁：完全唔連 Firebase，所以唔會掂到派對資料。要整頁載入（<a href>）先會切換。 */
export const sandbox = /^\/test\/?$/.test(location.pathname)
const app = sandbox ? null! : initializeApp(emu
  ? { apiKey: 'demo', projectId: 'demo-xmas', databaseURL: `http://${location.hostname}:9000?ns=demo-xmas-default-rtdb` }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      databaseURL: env.VITE_FIREBASE_DATABASE_URL, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID,
    })
if (emu && !sandbox) forceWebSockets() // dev-db 冇 long polling；真 server 就由 SDK 自己揀
const auth = sandbox ? null! : getAuth(app)
const db = sandbox ? null! : getDatabase(app)
if (emu && !sandbox) {
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true })
  connectDatabaseEmulator(db, location.hostname, 9000)
}

interface Snap { root: Root; loaded: boolean; uid: string | null; connected: boolean; error: string | null }
let snap: Snap = { root: {}, loaded: false, uid: null, connected: false, error: null }
let offset = 0
const subs = new Set<() => void>()
const patch = (p: Partial<Snap>) => { snap = { ...snap, ...p }; subs.forEach((f) => f()) }

export const serverNow = () => Date.now() + offset
const mem = sandbox ? memoryDb((root) => patch({ root })) : null
export const api = createApi(db, () => snap.root, serverNow, mem ? (mem.ops as unknown as Ops) : undefined)
export const getRoot = () => snap.root
/** 試玩頁專用：換晒成份假資料。 */
export const resetSandbox = (r: Root) => mem?.replace(r)

let off: (() => void) | null = null
function connect() {
onAuthStateChanged(auth, (u) => {
  off?.(); off = null
  if (!u) return
  patch({ uid: u.uid })
  off = onValue(ref(db), (s) => patch({ root: s.val() ?? {}, loaded: true, error: null }), (e) => patch({ error: e.message }))
})
const signIn = (): Promise<unknown> => auth.authStateReady().then(async () => { if (!auth.currentUser) await signInAnonymously(auth) }).catch((e) => {
  patch({ error: e.message })
  return new Promise((r) => setTimeout(r, 3000)).then(signIn)
})
signIn()
onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() ?? 0 })
onValue(ref(db, '.info/connected'), (s) => patch({ connected: s.val() === true }))
}
if (sandbox) patch({ uid: 'me', loaded: true, connected: true }); else connect()

export function useStore() {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, () => snap)
  return { ...s, state: { ...DEFAULT_STATE, ...s.root.state }, config: { ...DEFAULT_CONFIG, ...s.root.config } }
}
/** 每 ms 更新一次嘅 server 時間。 */
export function useNow(ms = 250) {
  const [t, set] = useState(serverNow)
  useEffect(() => { const i = setInterval(() => set(serverNow()), ms); return () => clearInterval(i) }, [ms])
  return t
}
export function usePresence(pid: string | null, connected: boolean) {
  useEffect(() => {
    if (!pid || !connected) return
    const r = push(ref(db, `presence/${pid}`))
    onDisconnect(r).remove().then(() => set(r, true)).catch(() => {})
    return () => { remove(r).catch(() => {}) }
  }, [pid, connected])
}
export function useWakeLock() {
  const lock = useRef<any>(null)
  useEffect(() => {
    const go = async () => {
      if (document.visibilityState !== 'visible') return
      try { lock.current = await (navigator as any).wakeLock?.request('screen') } catch { /* 唔支援就算 */ }
    }
    go()
    document.addEventListener('visibilitychange', go)
    return () => { document.removeEventListener('visibilitychange', go); lock.current?.release?.().catch(() => {}) }
  }, [])
}
