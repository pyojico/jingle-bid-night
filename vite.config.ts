import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { hash } from './src/lib/hash'

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const pass = env.ADMIN_PASSCODE || (command === 'serve' ? '1227' : '')
  if (command === 'build') {
    if (!pass) throw new Error('.env 未填 ADMIN_PASSCODE')
    if (!env.VITE_FIREBASE_DATABASE_URL) throw new Error('.env 未填 Firebase 設定（VITE_FIREBASE_*）')
  }
  return {
    plugins: [react()],
    // 只將 passcode 嘅 hash 放入 bundle，唔放原文
    define: { __ADMIN_HASH__: JSON.stringify(hash(pass)) },
    build: { target: ['es2019', 'safari14'], chunkSizeWarningLimit: 900 },
    test: { testTimeout: 20000 },
  } as any
})
