// Firebase 로컬 우선 동기화. localStorage가 원본이고 Firestore 문서 users/{uid}는 사본이다(firestore.rules).
// 웹 설정(VITE_FIREBASE_*)은 비밀이 아니다. 없으면 클라우드 기능을 통째로 숨긴다. poke-builder의 firebase.ts 방식.
import type { AppData } from '../domain/types'
import { hasNewer, merge, validate } from '../domain/merge'

const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
}
export const cloudConfigured = Object.values(config).every(Boolean)

// 동적 import — 첫 화면 번들에 Firebase를 넣지 않는다. 실패하면 다음 호출에서 다시 시도한다.
let loading: ReturnType<typeof init> | null = null
async function init() {
  const [app, authMod, store] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore/lite')])
  const a = app.getApps().length ? app.getApp() : app.initializeApp(config)
  return { auth: authMod.getAuth(a), authMod, db: store.getFirestore(a), store }
}
export const loadFirebase = () => (loading ??= init().catch(e => { loading = null; throw e }))

export async function signIn() {
  const { auth, authMod } = await loadFirebase()
  const provider = new authMod.GoogleAuthProvider()
  provider.setCustomParameters({ prompt: 'select_account' })
  await authMod.signInWithPopup(auth, provider)
}

export async function signOut() {
  const { auth, authMod } = await loadFirebase()
  await authMod.signOut(auth)
}

// 트랜잭션 안에서 읽고 합쳐 쓴다(다른 기기의 변경을 덮어쓰지 않음). 반환값은 로컬에 반영할 데이터, 둘 다 없으면 null
export async function syncRemote(uid: string, local: AppData | null): Promise<AppData | null> {
  const { db, store } = await loadFirebase()
  const ref = store.doc(db, 'users', uid)
  return store.runTransaction(db, async tx => {
    const snap = await tx.get(ref)
    const remote = snap.exists() ? validate(JSON.parse(snap.data().json)) : null
    const merged = local && remote ? merge(local, remote) : local ?? remote
    if (merged && (!remote || hasNewer(remote, merged))) tx.set(ref, { json: JSON.stringify(merged), updatedAt: Date.now() })
    return merged
  })
}
