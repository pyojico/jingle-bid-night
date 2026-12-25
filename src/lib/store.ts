import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth, onAuthStateChanged, signInAnonymously } from 'firebase/auth'
import { connectDatabaseEmulator, forceWebSockets, getDatabase, onDisconnect, onValue, push, ref, remove, set } from 'firebase/database'
import { createApi } from './api'
import { DEFAULT_CONFIG, DEFAULT_STATE } from './defaults'
import type { Root } from './types'

const env = import.meta.env
// npm run dev 永遠用 emulator，唔會掂到真資料；npm run build 用 .env 嘅真 project
const emu = env.DEV
const app = initializeApp(emu
  ? { apiKey: 'demo', projectId: 'demo-xmas', databaseURL: `http://${location.hostname}:9000?ns=demo-xmas-default-rtdb` }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      databaseURL: env.VITE_FIREBASE_DATABASE_URL, projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID,
    })
if (emu) forceWebSockets() // dev-db 冇 long polling；真 server 就由 SDK 自己揀
const auth = getAuth(app)
const db = getDatabase(app)
if (emu) {
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true })
  connectDatabaseEmulator(db, location.hostname, 9000)
}

interface Snap { root: Root; loaded: boolean; uid: string | null; connected: boolean; error: string | null }
let snap: Snap = { root: {}, loaded: false, uid: null, connected: false, error: null }
let offset = 0
const subs = new Set<() => void>()
const patch = (p: Partial<Snap>) => { snap = { ...snap, ...p }; subs.forEach((f) => f()) }

export const serverNow = () => Date.now() + offset
export const api = createApi(db, () => snap.root, serverNow)

let off: (() => void) | null = null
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
