/** 試玩頁（/test）用：同 firebase/database 一樣嘅寫法，但資料只喺呢部機嘅記憶體，重新整理就冇。 */
import type { Root } from './types'

type Any = any
interface Ref { path: string[] }
const parts = (p: string) => p.split('/').filter(Boolean)
const isInc = (v: Any): v is { '.inc': number } => !!v && typeof v === 'object' && '.inc' in v
const clean = (v: Any): Any => {
  if (v === null || v === undefined || typeof v !== 'object') return v ?? null
  if (Array.isArray(v)) return v.length ? v.map(clean) : null
  const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clean(x)]).filter(([, x]) => x !== null))
  return Object.keys(o).length ? o : null
}
export function memoryDb(onChange: (r: Root) => void) {
  let root: Any = {}, n = 0
  const read = (path: string[]) => path.reduce((o, k) => (o == null ? undefined : o[k]), root)
  const put = (path: string[], v: Any) => {
    const val = isInc(v) ? (read(path) ?? 0) + v['.inc'] : clean(structuredClone(v))
    let o = root
    for (const k of path.slice(0, -1)) o = o[k] && typeof o[k] === 'object' ? o[k] : (o[k] = {})
    const last = path[path.length - 1]
    if (val === null) delete o[last]; else o[last] = val
  }
  // 每次俾個新 object，React 先知有變
  const done = () => onChange(structuredClone(root))
  const ops = {
    ref: (_db: unknown, p = ''): Ref => ({ path: parts(p) }),
    push: () => ({ key: `m${String(++n).padStart(5, '0')}` }),
    increment: (k: number) => ({ '.inc': k }),
    get: async (r: Ref) => { const v = structuredClone(read(r.path)); return { exists: () => v != null, val: () => v ?? null } },
    set: async (r: Ref, v: Any) => { if (r.path.length) put(r.path, v); else root = clean(structuredClone(v)) ?? {}; done() },
    remove: async (r: Ref) => { put(r.path, null); done() },
    update: async (r: Ref, u: Record<string, Any>) => { for (const k in u) put([...r.path, ...parts(k)], u[k]); done() },
    runTransaction: async (r: Ref, f: (v: Any) => Any) => {
      const v = f(structuredClone(read(r.path)) ?? null)
      if (v === undefined) return { committed: false }
      put(r.path, v); done()
      return { committed: true }
    },
  }
  return { ops, replace: (r: Root) => { root = clean(structuredClone(r)) ?? {}; done() } }
}
