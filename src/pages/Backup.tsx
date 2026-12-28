import { useState } from 'react'
import { useApp } from '../state/AppContext'
import CloudCard from '../components/CloudCard'
import { compare, merge, restamp, type Diff } from '../domain/merge'
import type { AppData } from '../domain/types'
import { downloadRaw, exportBackup, readBackup } from '../storage/backup'
import { clearBeforeImport, loadBeforeImport, loadCorruptRaw, stashBeforeImport } from '../storage/localStore'

const DIFF: Record<Diff, string> = { new: '새 항목', incoming: '가져올 쪽이 최신', current: '현재가 최신', same: '동일' }

export default function Backup() {
  const { data, dispatch } = useApp()
  const [inc, setInc] = useState<AppData | null>(null)
  const [msg, setMsg] = useState('')
  const [canUndo, setCanUndo] = useState(() => !!loadBeforeImport())
  if (!data) return null

  const doExport = async () => {
    if (await exportBackup(data)) dispatch({ type: 'exported' })
  }

  const pick = async (f?: File) => {
    if (!f) return
    try {
      setInc(await readBackup(f))
      setMsg('')
    } catch (e) {
      setInc(null)
      setMsg((e as Error).message)
    }
  }

  const apply = (mode: 'merge' | 'overwrite') => {
    if (!inc) return
    if (mode === 'overwrite' && !confirm('현재 데이터를 모두 덮어씁니다. (클라우드 동기화 중이면 파일에 없는 달은 다시 나타날 수 있어요) 계속할까요?')) return
    stashBeforeImport(data)
    const next = mode === 'merge' ? merge(data, inc) : { ...restamp(inc), meta: { lastExportedAt: data.meta.lastExportedAt, lastModifiedAt: new Date().toISOString() } }
    dispatch({ type: 'replace', data: next })
    setInc(null)
    setCanUndo(true)
    setMsg('가져오기를 적용했습니다.')
  }

  const undo = () => {
    const prev = loadBeforeImport()
    if (!prev) return
    dispatch({ type: 'replace', data: restamp(prev) })
    clearBeforeImport()
    setCanUndo(false)
    setMsg('가져오기를 되돌렸습니다.')
  }

  const cmp = inc && compare(data, inc)
  return (
    <>
      <h1>백업</h1>
      <CloudCard />
      <section className="card">
        <h2>내보내기</h2>
        <p className="muted">마지막 내보내기: {data.meta.lastExportedAt ? new Date(data.meta.lastExportedAt).toLocaleString() : '없음'}</p>
        <button className="primary" onClick={doExport}>JSON 내보내기</button>
      </section>
      <section className="card">
        <h2>가져오기</h2>
        <input type="file" accept="application/json,.json" onChange={e => { pick(e.target.files?.[0]); e.target.value = '' }} />
        {cmp && (
          <>
            <ul>
              <li>설정: {DIFF[cmp.settings]}</li>
              {Object.entries(cmp.months).sort().map(([ym, d]) => <li key={ym}>{ym}: {DIFF[d]}</li>)}
            </ul>
            <div className="inline">
              <button className="primary" onClick={() => apply('merge')}>병합 (권장)</button>
              <button onClick={() => apply('overwrite')}>전체 덮어쓰기</button>
            </div>
          </>
        )}
        {canUndo && <button onClick={undo}>직전 가져오기 되돌리기</button>}
        {msg && <p className="warn">{msg}</p>}
      </section>
      {loadCorruptRaw() && (
        <section className="card">
          <h2>읽을 수 없는 이전 데이터</h2>
          <p className="muted">예전에 읽지 못해 따로 보관해 둔 데이터가 있어요. 필요 없으면 무시해도 됩니다.</p>
          <button onClick={() => downloadRaw(loadCorruptRaw()!)}>내려받기</button>
        </section>
      )}
      <p className="muted">iPhone은 홈 화면 아이콘으로만 사용하세요. Safari 탭과 저장 공간이 분리됩니다. PC 시크릿 창은 종료 시 데이터가 삭제됩니다.</p>
    </>
  )
}
