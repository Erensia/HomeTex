import type { AppData } from './types'

const isObj = (x: unknown): x is Record<string, any> => typeof x === 'object' && x !== null
const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x)

// 항목 목록: 모두 객체이고 name은 문자열, amounts는 숫자 배열, extra 조건(결제처·카드 종류)을 만족해야 한다
const items = (a: unknown, extra: (x: any) => boolean) =>
  Array.isArray(a) && a.every(x => isObj(x) && typeof x.name === 'string' && Array.isArray(x.amounts) && x.amounts.every(num) && extra(x))

// 실패 시 사유를 담은 Error를 던진다
export function validate(x: unknown): AppData {
  if (!isObj(x)) throw new Error('JSON 객체가 아닙니다.')
  if (x.schemaVersion !== 1) throw new Error(`지원하지 않는 schemaVersion: ${x.schemaVersion}`)
  const s = x.settings
  if (!isObj(s) || !isObj(s.ratios) || !isObj(s.opening) || !isObj(s.overtime) || !num(s.rakutenCharge) || !num(s.savingsRoundingUnit) || typeof s.updatedAt !== 'string' ||
    !['fixed', 'spending', 'savings'].every(k => num(s.ratios[k])) ||
    !['denominator', 'multiplier', 'includedHours'].every(k => num(s.overtime[k])) ||
    !num(s.opening.savingsBalance) || !num(s.opening.rakutenBalance))
    throw new Error('settings 필드가 올바르지 않습니다.')
  if (!isObj(x.months)) throw new Error('months 필드가 없습니다.')
  for (const [ym, m] of Object.entries<any>(x.months)) {
    const ok = /^\d{4}-(0[1-9]|1[0-2])$/.test(ym) && isObj(m) && isObj(m.work) && num(m.work.totalHours) && num(m.work.scheduledHours) &&
      num(m.takeHome) && num(m.grossBase) && num(m.cash) && num(m.savingsTransfer) && typeof m.updatedAt === 'string' &&
      items(m.cardItems, i => i.card === 'paypay' || i.card === 'line') &&
      items(m.recurring, r => r.paidBy === 'account' || r.paidBy === 'rakuten' || r.paidBy === 'mitsui') &&
      Array.isArray(m.savingsAdjustments) && m.savingsAdjustments.every((a: any) => isObj(a) && num(a.amount))
    if (!ok) throw new Error(`월 데이터(${ym})가 올바르지 않습니다.`)
  }
  return {
    schemaVersion: 1, exportedAt: x.exportedAt, settings: { ...s, opening: { ...s.opening, nisaBalance: s.opening.nisaBalance ?? 0 } } as AppData['settings'], months: x.months,
    meta: { lastExportedAt: x.meta?.lastExportedAt ?? null, lastModifiedAt: x.meta?.lastModifiedAt ?? new Date().toISOString() },
  }
}

export type Diff = 'new' | 'incoming' | 'current' | 'same'
const diff = (cur: string | undefined, inc: string): Diff => {
  if (cur === undefined) return 'new'
  const a = Date.parse(cur), b = Date.parse(inc)
  return b > a ? 'incoming' : b < a ? 'current' : 'same'
}

export function compare(cur: AppData | null, inc: AppData) {
  return {
    settings: diff(cur?.settings.updatedAt, inc.settings.updatedAt),
    months: Object.fromEntries(Object.entries(inc.months).map(([ym, m]) => [ym, diff(cur?.months[ym]?.updatedAt, m.updatedAt)])) as Record<string, Diff>,
  }
}

// 월·설정 단위로 updatedAt이 더 최신인 쪽 채택
export function merge(cur: AppData, inc: AppData): AppData {
  const cmp = compare(cur, inc)
  const months = { ...cur.months }
  for (const [ym, d] of Object.entries(cmp.months)) if (d === 'new' || d === 'incoming') months[ym] = inc.months[ym]
  const settings = cmp.settings === 'incoming' ? inc.settings : cur.settings
  return { ...cur, settings, months, meta: { ...cur.meta, lastModifiedAt: new Date().toISOString() } }
}

// inc에 cur보다 새로운 월·설정이 하나라도 있는가 — 동기화에서 올릴지/받을지 판정
export function hasNewer(cur: AppData | null, inc: AppData) {
  const c = compare(cur, inc)
  return [c.settings, ...Object.values(c.months)].some(d => d === 'new' || d === 'incoming')
}

// 전부 "방금 수정"으로 표시 — 덮어쓰기·되돌리기 결과가 다음 동기화에서 클라우드의 값에 지지 않게
export function restamp(d: AppData, t = new Date().toISOString()): AppData {
  return {
    ...d,
    settings: { ...d.settings, updatedAt: t },
    months: Object.fromEntries(Object.entries(d.months).map(([ym, m]) => [ym, { ...m, updatedAt: t }])),
  }
}
