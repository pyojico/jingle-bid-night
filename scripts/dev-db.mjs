/**
 * 本機開發用嘅細型 Realtime Database server（官方 emulator 喺香港下載唔到）。
 * 講 Firebase RTDB websocket protocol v5，執行 database.rules.json，資料只喺記憶體。
 * 用法：node scripts/dev-db.mjs            → 一直開住
 *       node scripts/dev-db.mjs <command>  → 開 server、行 command、完咗就熄
 */
import { createHash } from 'node:crypto'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { WebSocketServer } from 'ws'

const PORT = 9000
const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url))).rules
const spaces = new Map() // ns → { data, conns }

const split = (p) => p.split('/').filter(Boolean)
const isObj = (v) => v !== null && typeof v === 'object'
const getAt = (v, path) => { for (const k of path) { if (!isObj(v)) return null; v = v[k] ?? null } return v ?? null }
function setAt(v, path, x) {
  if (!path.length) return x
  const o = isObj(v) ? { ...v } : {}, n = setAt(o[path[0]] ?? null, path.slice(1), x)
  if (n === null) delete o[path[0]]; else o[path[0]] = n
  return Object.keys(o).length ? o : null
}
/** 處理 server value、陣列、空節點。 */
function clean(v, old) {
  if (!isObj(v)) return v ?? null
  if ('.sv' in v) return v['.sv'] === 'timestamp' ? Date.now() : (typeof old === 'number' ? old : 0) + v['.sv'].increment
  if ('.value' in v) return v['.value']
  const o = {}
  for (const [k, x] of Object.entries(v)) { if (k === '.priority') continue; const c = clean(x, isObj(old) ? old[k] : null); if (c !== null) o[k] = c }
  return Object.keys(o).length ? o : null
}
const sha = (s) => createHash('sha1').update(s, 'utf8').digest('base64')
const isInt = (k) => /^(0|-?[1-9]\d{0,9})$/.test(k)
const cmp = (a, b) => (isInt(a) ? (isInt(b) ? a - b : -1) : isInt(b) ? 1 : a < b ? -1 : 1)
function hash(v) {
  if (v === null) return ''
  if (!isObj(v)) {
    if (typeof v !== 'number') return sha(`${typeof v}:${v}`)
    const b = Buffer.alloc(8); b.writeDoubleBE(v); return sha('number:' + b.toString('hex'))
  }
  const s = Object.keys(v).sort(cmp).map((k) => `:${k}:${hash(v[k])}`).join('')
  return s ? sha(s) : ''
}

const snap = (v) => ({
  val: () => v, exists: () => v !== null, isNumber: () => typeof v === 'number', isString: () => typeof v === 'string',
  child: (p) => snap(getAt(v, split(p))), hasChild: (k) => getAt(v, split(k)) !== null,
  hasChildren: (ks) => isObj(v) && (ks ?? []).every((k) => k in v),
})
const compiled = new Map()
function evalRule(src, ctx) {
  if (typeof src === 'boolean') return src
  const names = Object.keys(ctx), id = names.join() + src
  if (!compiled.has(id)) compiled.set(id, new Function(...names, `return (${src})`))
  try { return compiled.get(id)(...Object.values(ctx)) === true } catch { return false }
}
const step = (rule, k, vars) => {
  if (!rule) return [undefined, vars]
  if (rule[k] !== undefined) return [rule[k], vars]
  const w = Object.keys(rule).find((x) => x.startsWith('$'))
  return w ? [rule[w], { ...vars, [w]: k }] : [undefined, vars]
}
function allowed(op, path, auth, oldRoot, newRoot) {
  const base = { auth, now: Date.now(), root: snap(oldRoot) }
  let rule = rules, vars = {}, ok = false
  for (let i = 0; i <= path.length; i++) {
    const here = path.slice(0, i), ctx = { ...base, ...vars, data: snap(getAt(oldRoot, here)), newData: snap(getAt(newRoot, here)) }
    if (rule?.[op] !== undefined && evalRule(rule[op], ctx)) ok = true
    if (op === '.write' && i < path.length && getAt(newRoot, here) !== null && rule?.['.validate'] !== undefined && !evalRule(rule['.validate'], ctx)) return false
    if (i < path.length) [rule, vars] = step(rule, path[i], vars)
  }
  if (!ok || op === '.read') return ok
  const walk = (rule, vars, here) => {
    const n = getAt(newRoot, here)
    if (!rule || n === null) return true
    if (rule['.validate'] !== undefined && !evalRule(rule['.validate'], { ...base, ...vars, data: snap(getAt(oldRoot, here)), newData: snap(n) })) return false
    return !isObj(n) || Object.keys(n).every((k) => { const [r, v] = step(rule, k, vars); return walk(r, v, [...here, k]) })
  }
  return walk(rule, vars, path)
}

function write(sp, base, changes, auth) {
  let next = sp.data
  const list = Object.entries(changes).map(([k, v]) => [[...base, ...split(k)], v])
  for (const [p, v] of list) next = setAt(next, p, clean(v, getAt(sp.data, p)))
  if (auth !== 'server' && !list.every(([p]) => allowed('.write', p, auth, sp.data, next))) return false
  sp.data = next
  for (const c of sp.conns) for (const l of c.listens) {
    const lp = split(l), under = base.length >= lp.length && lp.every((k, i) => base[i] === k)
    if (under) {
      const d = Object.fromEntries(list.map(([p]) => [p.slice(base.length).join('/'), getAt(next, p)]))
      c.push('' in d ? { a: 'd', b: { p: base.join('/'), d: d[''] } } : { a: 'm', b: { p: base.join('/'), d } })
    } else if (list.some(([p]) => p.every((k, i) => lp[i] === undefined || lp[i] === k))) c.push({ a: 'd', b: { p: lp.join('/'), d: getAt(next, lp) } })
  }
  return true
}

const http = createServer((_, res) => res.end('dev-db'))
const wss = new WebSocketServer({ server: http })
wss.on('connection', (ws, req) => {
  const ns = new URL(req.url, 'http://x').searchParams.get('ns') ?? 'default'
  if (!spaces.has(ns)) spaces.set(ns, { data: null, conns: new Set() })
  const sp = spaces.get(ns)
  const c = { listens: new Set(), auth: null, bye: [], push: (d) => ws.send(JSON.stringify({ t: 'd', d })) }
  sp.conns.add(c)
  ws.send(JSON.stringify({ t: 'c', d: { t: 'h', d: { ts: Date.now(), v: '5', h: req.headers.host, s: Math.random().toString(36).slice(2) } } }))
  let need = 0, buf = ''
  ws.on('message', (raw) => {
    const s = raw.toString()
    if (need) { buf += s; if (--need) return } else if (/^\d{1,6}$/.test(s)) { need = +s; buf = ''; return } else buf = s
    const msg = JSON.parse(buf)
    if (msg.t !== 'd') return
    const { r, a, b } = msg.d, path = split(b.p ?? '')
    const reply = (s, d = {}) => c.push({ r, b: { s, d } })
    const deny = () => reply('permission_denied', 'Permission denied')
    if (a === 'auth' || a === 'gauth') {
      try { const j = JSON.parse(Buffer.from(b.cred.split('.')[1], 'base64url')); c.auth = { uid: j.user_id ?? j.sub }; reply('ok', { auth: c.auth }) } catch { reply('invalid_token', 'bad token') }
    } else if (a === 'unauth') { c.auth = null; reply('ok') }
    else if (a === 'q' || a === 'g') {
      if (!allowed('.read', path, c.auth, sp.data, sp.data)) return deny()
      const d = getAt(sp.data, path)
      if (a === 'g') return reply('ok', d)
      c.listens.add(path.join('/')); c.push({ a: 'd', b: { p: path.join('/'), d } }); reply('ok')
    } else if (a === 'n') { c.listens.delete(path.join('/')); reply('ok') }
    else if (a === 'p') {
      if (b.h !== undefined && b.h !== hash(getAt(sp.data, path))) return reply('datastale', 'stale')
      write(sp, path, { '': b.d }, c.auth) ? reply('ok') : deny()
    } else if (a === 'm') write(sp, path, b.d, c.auth) ? reply('ok') : deny()
    else if (a === 'o') { c.bye.push([path, { '': b.d }]); reply('ok') }
    else if (a === 'om') { c.bye.push([path, b.d]); reply('ok') }
    else if (a === 'oc') { c.bye = c.bye.filter(([p]) => p.join('/') !== path.join('/')); reply('ok') }
    else reply('ok')
  })
  ws.on('close', () => { sp.conns.delete(c); for (const [p, d] of c.bye) write(sp, p, d, 'server') })
  ws.on('error', () => {})
})
http.listen(PORT, '0.0.0.0', () => {
  console.log(`dev-db ready on :${PORT}`)
  const [cmd, ...args] = process.argv.slice(2)
  if (cmd) spawn(cmd, args, { stdio: 'inherit' }).on('exit', (code) => process.exit(code ?? 1))
})
