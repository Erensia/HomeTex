import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppData } from '../domain/types'
import { cloudConfigured, loadFirebase, signIn, signOut, syncRemote } from '../storage/cloud'

const IGNORED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request']

function describe(e: unknown) {
  const code = (e as { code?: string }).code
  if (code === 'auth/popup-blocked') return '팝업이 막혔어요. 허용한 뒤 다시 눌러 주세요.'
  if (code === 'auth/unauthorized-domain') return '이 주소에서는 로그인할 수 없어요. 배포된 주소에서 해 주세요.'
  if (code === 'permission-denied') return '클라우드에 접근할 수 없어요. Firestore 보안 규칙을 확인해 주세요.'
  if (code === 'unavailable' || code === 'auth/network-request-failed') return '클라우드에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
  return `동기화하지 못했어요. (${code ?? (e as Error).message})`
}

export function useCloudSync(data: AppData | null, apply: (d: AppData) => void) {
  const [user, setUser] = useState<{ uid: string; email: string | null } | null>(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const latest = useRef(data)
  latest.current = data

  // 시작할 때 미리 불러와야 로그인 버튼을 눌렀을 때 팝업이 바로 열린다(Safari 팝업 차단)
  useEffect(() => {
    if (!cloudConfigured) return
    let off = () => {}
    let alive = true
    const start = () =>
      loadFirebase()
        .then(({ auth, authMod }) => { if (alive) { off(); off = authMod.onAuthStateChanged(auth, setUser) } })
        .catch(() => {}) // 오프라인 등 — online 이벤트에서 다시
    start()
    window.addEventListener('online', start)
    return () => { alive = false; off(); window.removeEventListener('online', start) }
  }, [])

  const uid = user?.uid
  const sync = useCallback(async () => {
    if (!uid) return
    setStatus('동기화하는 중…')
    try {
      const d = await syncRemote(uid, latest.current)
      if (d) apply(d)
      setError('')
      setStatus(d ? `마지막 동기화 ${new Date().toLocaleTimeString()}` : '클라우드에 아직 데이터가 없어요.')
    } catch (e) {
      setStatus('')
      setError(describe(e))
    }
  }, [uid, apply])

  // 로그인 직후와 수정 2초 뒤
  const modified = data?.meta.lastModifiedAt
  useEffect(() => {
    const t = setTimeout(sync, latest.current ? 2000 : 0) // 초기 설정 화면에서는 바로 불러온다
    return () => clearTimeout(t)
  }, [sync, modified])

  // 다른 기기에서 바꾼 내용: 화면으로 돌아오거나 온라인이 되면 받아 온다
  useEffect(() => {
    const onReturn = () => { if (document.visibilityState === 'visible') sync() }
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', onReturn)
    return () => { document.removeEventListener('visibilitychange', onReturn); window.removeEventListener('online', onReturn) }
  }, [sync])

  const run = (fn: () => Promise<void>) => async () => {
    setError('')
    try { await fn() } catch (e) {
      if (!IGNORED.includes((e as { code?: string }).code ?? '')) setError(describe(e))
    }
  }

  return { user, status, error, sync, signIn: run(signIn), signOut: run(signOut) }
}
