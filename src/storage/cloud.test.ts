import { expect, it, vi } from 'vitest'
import { syncRemote } from './cloud'
import { defaultSettings, emptyMonth, type AppData } from '../domain/types'

let doc: string | null = null
let writes = 0
vi.mock('firebase/app', () => ({ getApps: () => [], initializeApp: () => ({}) }))
vi.mock('firebase/auth', () => ({ getAuth: () => ({}) }))
vi.mock('firebase/firestore/lite', () => ({
  getFirestore: () => ({}),
  doc: () => ({}),
  runTransaction: (_: unknown, fn: (tx: unknown) => unknown) => fn({
    get: async () => ({ exists: () => doc !== null, data: () => ({ json: doc }) }),
    set: (_r: unknown, v: { json: string }) => { doc = v.json; writes++ },
  }),
}))

const mk = (ym: string): AppData => ({
  schemaVersion: 1, settings: { ...defaultSettings('2026-11'), updatedAt: '2026-11-01T00:00:00Z' },
  months: { [ym]: { ...emptyMonth(), updatedAt: '2026-11-01T00:00:00Z' } },
  meta: { lastExportedAt: null, lastModifiedAt: '2026-11-01T00:00:00Z' },
})

it('동기화: 빈 기기는 만들지 않고, 올리고 합치며, 바뀐 게 없으면 쓰지 않고, 깨진 원격은 덮어쓰지 않는다', async () => {
  expect(await syncRemote('u', null)).toBeNull()
  await syncRemote('u', mk('2026-11'))
  const merged = await syncRemote('u', mk('2026-12'))
  expect(Object.keys(merged!.months).sort()).toEqual(['2026-11', '2026-12'])
  expect(writes).toBe(2)
  await syncRemote('u', merged)
  expect(await syncRemote('u', null)).toEqual(merged)
  expect(writes).toBe(2)
  doc = '{"schemaVersion":9}'
  await expect(syncRemote('u', merged)).rejects.toThrow()
  expect(writes).toBe(2)
})
