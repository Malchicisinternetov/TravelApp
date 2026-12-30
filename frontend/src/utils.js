import { t } from './language.js'
export const ROLES = {
  get OWNER() { return t('Владелец', 'Owner') },
  get MEMBER() { return t('Участник', 'Member') },
  get READ_ONLY() { return t('Наблюдатель', 'Viewer') }
}
export const CURRENCIES = ['RUB', 'USD', 'EUR', 'GBP', 'TRY', 'AED', 'CNY', 'JPY', 'KZT', 'GEL', 'THB', 'KWD']
export const ZONES = [...new Set(['Europe/Moscow', 'Europe/Istanbul', 'Europe/London', 'Europe/Paris', 'Asia/Dubai', 'Asia/Tbilisi', 'Asia/Almaty', 'Asia/Bangkok', 'Asia/Tokyo', 'America/New_York', 'UTC', ...Intl.supportedValuesOf('timeZone')])]
export function userLabel(id, session, profile) {
  return Number(id) === Number(session.userId) ? t(`${profile?.name || 'Вы'} (вы)`, `${profile?.name ?? 'You'} (you)`) : profile?.participantNames?.[id] || t(`Участник #${id}`, `Member #${id}`)
}
export function money(amount, currency = 'RUB') {
  try { return new Intl.NumberFormat(t('ru-RU', 'en-US'), { style: 'currency', currency, maximumFractionDigits: 3 }).format(amount) }
  catch { return `${amount} ${currency}` }
}
export function localDate(value, withTime = false) {
  if (!value) return t("Дата пока не указана", "No date set")
  // A leg contains local wall-clock time. Do not reinterpret it in the browser's zone.
  const [date, time] = value.split('T')
  const [year, month, day] = date.split('-')
  return t(`${day}.${month}.${year}`, `${month}/${day}/${year}`) + `${withTime && time ? `, ${time.slice(0, 5)}` : ''}`
}
export function tripPayload(trip, changes = {}) {
  return { revision: trip.revision, name: trip.name, description: trip.description || '', destinationPoint: trip.destinationPoint, legs: trip.legs || [], ...changes }
}
export function decimal(value) { return String(value).trim().replace(',', '.') }
export function flightCount(count) {
  const form = new Intl.PluralRules('ru').select(count)
  return t(`${count} ${{ one: 'перелёт', few: 'перелёта', many: 'перелётов', other: 'перелёта' }[form]}`, `${count} ${count === 1 ? 'flight' : 'flights'}`)
}
export function isPositiveId(value) { return /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) }
export function currencyStep(currency) {
  try { const digits = new Intl.NumberFormat('ru', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits; return digits ? `0.${'0'.repeat(digits - 1)}1` : '1' }
  catch { return '0.01' }
}
export function routeFromHash(hash = window.location.hash) {
  const match = hash.match(/^#\/trips\/([1-9]\d*)(?:\/(route|members|events|expenses|summary))?$/)
  if (match && isPositiveId(match[1])) return { page: 'trip', id: Number(match[1]), tab: match[2] || 'route' }
  if (hash === '#/settings') return { page: 'settings' }
  if (hash === '#/weather') return { page: 'weather' }
  if (hash === '#/currency') return { page: 'currency' }
  return { page: 'trips' }
}
