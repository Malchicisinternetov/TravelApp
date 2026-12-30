let language = 'ru'
try { if (localStorage.getItem('travelapp.language') === 'en') language = 'en' } catch { /* optional cache */ }

const listeners = new Set()
export function subscribe(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
export function locale() { return language }
export function t(ru, en) { return language === 'en' ? en : ru }

export function setLanguage(value) {
  language = value === 'en' ? 'en' : 'ru'
  try { localStorage.setItem('travelapp.language', language) } catch { /* settings are stored on the server */ }
  for (const listener of listeners) listener()
}
