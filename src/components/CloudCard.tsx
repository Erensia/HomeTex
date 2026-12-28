import { useApp } from '../state/AppContext'
import { cloudConfigured } from '../storage/cloud'

export default function CloudCard() {
  const { data, cloud } = useApp()
  if (!cloudConfigured) return null
  const { user, status, error, sync, signIn, signOut } = cloud
  return (
    <section className="card">
      <h2>클라우드 동기화</h2>
      {user ? (
        <>
          <p className="muted">{user.email ?? 'Google 계정'}으로 로그인했어요. 수정한 내용이 자동으로 맞춰져요.</p>
          {status && <p className="muted" role="status">{status}</p>}
          <div className="inline">
            <button className="primary" onClick={sync}>지금 동기화</button>
            <button onClick={signOut}>로그아웃</button>
          </div>
        </>
      ) : (
        <>
          <p className="muted">{data ? 'Google 로그인하면 PC와 모바일의 데이터가 자동으로 맞춰져요.' : '다른 기기에서 쓰던 데이터가 있으면 먼저 로그인해서 불러오세요.'}</p>
          <button className="primary" onClick={signIn}>Google로 로그인</button>
        </>
      )}
      {error && <p className="warn" role="alert">{error}</p>}
    </section>
  )
}
