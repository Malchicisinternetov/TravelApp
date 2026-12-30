import { t } from './language.js'
const SESSION_KEY = 'travelapp.session'

export function readSession() {
  try {
    const session = JSON.parse(sessionStorage.getItem(SESSION_KEY))
    if (session?.accessToken && session?.userId && Number.isFinite(session.expiresAt)) return session
  } catch { /* An unavailable or invalid session starts at the login screen. */ }
  sessionStorage.removeItem(SESSION_KEY)
  return null
}

export function saveSession(response) {
  const session = { ...response, expiresAt: Date.now() + response.expiresIn * 1000 }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
  return session
}

export function clearSession() { sessionStorage.removeItem(SESSION_KEY) }

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status }
}

const messages = () => ({
  'User not found or invitations disabled': t("Пользователь не найден или отключил приглашения.", "User not found or invitations disabled."),
  'Invitation already pending': t("Приглашение уже отправлено.", "An invitation is already pending."),
  'Invitation not found': t("Приглашение уже недоступно.", "This invitation is no longer available."),
  'Trip was edited by someone else': t("Поездка изменилась. Откройте форму заново, чтобы увидеть изменения.", "Someone edited the trip. Reopen this form to see their changes."),
  'Invalid whitelist': t("Проверьте ID в белом списке.", "Check the IDs on your allowlist."),
  'Amount must be positive': t("Сумма должна быть больше нуля.", "Enter an amount above zero."),
  'Invalid transfer': t("Выберите другого участника поездки.", "Choose another trip member."),
  'Invalid username or password': t("Неверный логин или пароль.", "Incorrect username or password."),
  'Username is already taken': t("Этот логин уже занят.", "This username is taken."),
  'User is already a trip participant': t("Этот пользователь уже участвует в поездке.", "This person is already a trip member."),
  'A trip must have at least one owner': t("В поездке должен остаться хотя бы один владелец.", "A trip needs at least one owner."),
  'Arrival must be after departure': t("Прибытие должно быть позже отправления с учётом часовых поясов.", "Arrival must be after departure, accounting for time zones."),
  'Route legs must not overlap and must be ordered': t("Участки маршрута должны идти по порядку и не пересекаться по времени.", "Flights must be in order and cannot overlap."),
  'Shares must add up to the expense amount': t("Сумма долей должна совпадать с общей суммой расхода.", "Shares must add up to the expense total."),
  'Amount has too many decimal places for this currency': t("Для этой валюты указано слишком много знаков после запятой.", "Too many decimal places for this currency."),
  'Payer must be a trip participant': t("Плательщик должен быть участником поездки.", "The payer must be a trip member."),
  'User is not a trip participant': t("У вас больше нет доступа к этой поездке.", "You no longer have access to this trip."),
  'Only owners can manage participants or delete trips': t("Это действие доступно только владельцу поездки.", "Only a trip owner can do this."),
  'Read-only participants cannot edit trips': t("Ваша роль разрешает только просмотр поездки.", "Your role allows you to view this trip only."),
  'Trip service is unavailable': t("Сервис поездок временно недоступен. Попробуйте позже.", "Trips are temporarily unavailable. Try again later."),
  'Unsupported currency': t("Эта валюта не поддерживается.", "This currency is not supported."),
  'Invalid request body': t("Проверьте формат полей, валюту и часовой пояс.", "Check the fields, currency and time zone."),
  'Data conflicts with an existing record': t("Такая запись уже существует. Проверьте данные.", "This record already exists. Check the details."),
})

export function createApi(initialSession, onExpired = () => {}, onSessionUpdated = () => {}) {
  let session = initialSession
  let refreshPromise = null
  let generation = 0
  let active = true

  function acceptSession(response) {
    generation++
    session = response.expiresAt ? response : saveSession(response)
    onSessionUpdated(session)
    return session
  }

  async function renewSession(force = false) {
    if (!active) throw new ApiError(t("Вы вышли из аккаунта.", "You have signed out."), 401)
    if (!force && session?.expiresAt > Date.now() + 60000) return session
    if (!refreshPromise) {
      const startedAt = generation
      refreshPromise = request('users', '/auth/refresh', { method: 'POST', publicRequest: true })
        .then(response => {
          if (!active || startedAt !== generation) throw new ApiError(t("Сессия уже изменилась.", "The session has changed."), 401)
          if (session && response.userId !== session.userId) {
            onExpired()
            throw new ApiError(t("В другой вкладке выполнен вход в другой аккаунт. Войдите здесь, чтобы продолжить.", "Another account signed in in a different tab. Sign in here to continue."), 401)
          }
          return acceptSession(response)
        }).catch(error => { if (active && startedAt === generation && error.status === 401) onExpired(); throw error })
        .finally(() => { refreshPromise = null })
    }
    return refreshPromise
  }

  async function request(service, path, { method = 'GET', body, signal, publicRequest = false, retried = false } = {}) {
    if (!publicRequest) await renewSession()
    let response
    try {
      response = await fetch(`/api/${service}${path}`, {
        method, signal, credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          ...(service === 'users' && path.startsWith('/auth/') ? { 'X-TravelApp-Client': 'web' } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(!publicRequest ? { Authorization: `Bearer ${session.accessToken}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      })
    } catch (error) {
      if (error.name === 'AbortError') throw error
      throw new ApiError(t("Не удалось связаться с сервером. Проверьте соединение и повторите попытку.", "Could not reach the server. Check your connection and try again."), 0)
    }
    const text = await response.text()
    let data
    try { data = text ? JSON.parse(text) : null } catch { data = null }
    if (!response.ok) {
      if (response.headers?.get?.('X-TravelApp-Site-Access') === 'required') {
        throw new ApiError(t("Доступ к сайту истёк или отозван. Попросите новую ссылку-приглашение.", "Site access expired or was revoked. Ask for a new invite link."), 403)
      }
      if (response.status === 401 && !publicRequest && !retried) {
        await renewSession(true)
        return request(service, path, { method, body, signal, retried: true })
      }
      if (response.status === 401 && !publicRequest) onExpired()
      const fallback = {
        400: t("Проверьте заполненные поля.", "Check the form fields."), 401: publicRequest ? t("Неверный логин или пароль.", "Incorrect username or password.") : t("Сессия истекла. Войдите снова.", "Your session expired. Sign in again."),
        403: t("Недостаточно прав для этого действия.", "You do not have permission to do this."), 404: t("Запись не найдена.", "Record not found."), 409: t("Данные конфликтуют с существующей записью.", "This conflicts with an existing record."),
        503: t("Сервис временно недоступен. Попробуйте позже.", "Service temporarily unavailable. Try again later."),
      }[response.status] || t("Не удалось выполнить запрос. Попробуйте ещё раз.", "Request failed. Please try again.")
      const message = data?.message || data?.detail
      throw new ApiError(messages()[message] || message || fallback, response.status)
    }
    if (text && data === null) throw new ApiError(t("Сервер вернул неожиданный ответ. Проверьте настройку API.", "Unexpected server response. Check the API configuration."), 502)
    return data
  }
  return {
    acceptSession,
    renewSession,
    dispose: () => { active = false; generation++ },
    logout: async () => {
      const previous = session
      active = false; generation++
      try {
        await request('users', '/auth/logout', { method: 'POST', publicRequest: true })
        session = null; clearSession()
      } catch (error) { active = true; session = previous; throw error }
    },
    login: body => request('users', '/auth/login', { method: 'POST', body, publicRequest: true }),
    register: body => request('users', '/auth/register', { method: 'POST', body, publicRequest: true }),
    profile: () => request('users', `/users/${session.userId}`),
    updateProfile: body => request('users', `/users/${session.userId}`, { method: 'PUT', body }),
    userSummaries: async userIds => {
      const ids = [...new Set(userIds)]
      const result = []
      for (let start = 0; start < ids.length; start += 500) {
        result.push(...await request('users', '/users/directory', { method: 'POST', body: { userIds: ids.slice(start, start + 500) } }))
      }
      return result
    },
    search: query => request('users', '/users/search', { method: 'POST', body: { query } }),
    social: () => request('users', `/users/${session.userId}/settings/social`),
    updateSocial: body => request('users', `/users/${session.userId}/settings/social`, { method: 'PUT', body }),
    inbox: () => request('trips', '/trips/inbox'),
    activity: () => request('expenses', '/activity'),
    pending: id => request('trips', `/trips/${id}/invitations`),
    answer: (invite, decision) => request('trips', `/trips/${invite.tripId}/invitations/${invite.id}/${decision}`, { method: 'POST' }),
    settings: () => request('users', `/users/${session.userId}/settings`),
    updateSettings: body => request('users', `/users/${session.userId}/settings`, { method: 'PUT', body }),
    telegramCode: () => request('users', '/auth/telegram/code', { method: 'POST' }),
    unlinkTelegram: () => request('users', '/auth/telegram', { method: 'DELETE' }),
    weatherLocations: city => request('weather', `/weather/locations?${new URLSearchParams({ city })}`),
    weather: query => request('weather', `/weather?${new URLSearchParams(query)}`),
    currencies: () => request('currency', '/currencies'),
    rates: base => request('currency', `/currencies/rates?${new URLSearchParams({ base })}`),
    convert: query => request('currency', `/currencies/convert?${new URLSearchParams(query)}`),
    trips: () => request('trips', '/trips'),
    trip: id => request('trips', `/trips/${id}`),
    createTrip: body => request('trips', '/trips', { method: 'POST', body }),
    updateTrip: (id, body) => request('trips', `/trips/${id}`, { method: 'PUT', body }),
    deleteTrip: id => request('trips', `/trips/${id}`, { method: 'DELETE' }),
    addMember: (id, body) => request('trips', `/trips/${id}/participants`, { method: 'POST', body }),
    changeRole: (id, userId, role) => request('trips', `/trips/${id}/participants/${userId}/role`, { method: 'PUT', body: { role } }),
    removeMember: (id, userId) => request('trips', `/trips/${id}/participants/${userId}`, { method: 'DELETE' }),
    expenses: (id, mine = false) => request('expenses', `/trips/${id}/expenses${mine ? '/me' : ''}`),
    summary: (id, mine = false) => request('expenses', `/trips/${id}/expenses/summary${mine ? '/me' : ''}`),
    addExpense: (id, body) => request('expenses', `/trips/${id}/expenses`, { method: 'POST', body }),
    deleteExpense: (id, expenseId) => request('expenses', `/trips/${id}/expenses/${expenseId}`, { method: 'DELETE' }),
  }
}
