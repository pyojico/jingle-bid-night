import { useEffect, useRef, useState } from 'react'
import QrScanner from 'qr-scanner'

/** 網站內置鏡頭。onText 回傳 false = 唔係我哋嘅 QR，繼續掃。 */
export default function Scanner({ onText, onClose }: { onText: (s: string) => boolean; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const cb = useRef(onText); cb.current = onText
  const [err, setErr] = useState(''), [hint, setHint] = useState('')
  useEffect(() => {
    let done = false
    const s = new QrScanner(video.current!, (r) => {
      if (done) return
      if (cb.current(r.data)) { done = true; s.stop() } else setHint('呢個唔係獎金賽嘅 QR')
    }, { returnDetailedScanResult: true, preferredCamera: 'environment', maxScansPerSecond: 8, highlightScanRegion: true })
    s.start().catch(() => { if (!done) setErr('開唔到鏡頭。去瀏覽器設定俾呢個網站用鏡頭，或者用手機自己嘅相機掃。') })
    return () => { done = true; s.destroy() }
  }, [])
  return (
    <div role="dialog" aria-label="掃 QR" className="fixed inset-0 z-40 bg-black flex flex-col">
      <video ref={video} playsInline muted className="flex-1 min-h-0 w-full object-cover" />
      <div className="p-5 pb-[max(20px,env(safe-area-inset-bottom))] space-y-3 text-center">
        <p className={err ? 'text-redfg' : 'text-ink2'}>{err || hint || '對準張 QR'}</p>
        <button className="btn w-full" onClick={onClose}>返去</button>
      </div>
    </div>
  )
}
