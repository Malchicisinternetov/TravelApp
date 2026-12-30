import { locale, setLanguage, subscribe, t } from './language.js'
import { useSyncExternalStore, useLayoutEffect, useCallback, useEffect, useMemo, useState } from 'react'
import { clearSession, createApi, readSession } from './api'
import { AppContext, useRemote } from './state'
import { Alert, Avatar, Button, Field, Form, Icon, Loading, Modal } from './components'
import { routeFromHash } from './utils'
import { passwordHint, passwordError } from './password'
import { Inbox } from './Social'
import AccountMenu from './AccountMenu'
import Trips from './Trips'
import TripDetail from './TripDetail'
import Settings from './Settings'
import Weather from './Weather'
import Currency from './Currency'
import './App.css'
import './travel-tools.css'

function Auth({ onLogin, notice }) {
  const [mode, setMode] = useState('login')
  const [password, setPassword] = useState('')
  const api = useMemo(() => createApi(null), [])
  return <div className="auth-layout"><section className="auth-story"><a className="brand" href="#/"><span className="brand-symbol"><Icon size={26}/></span>{t("попутно", "poputno")}<span className="brand-dot">.</span></a><div className="auth-story-content"><span className="eyebrow">{t("ВАШ ЛИЧНЫЙ ТРЕВЕЛ-АССИСТЕНТ", "YOUR PERSONAL TRAVEL ASSISTANT")}</span><h1>{t("Больше впечатлений.", "More adventures.")}<br/><em>{t("Меньше забот.", "Fewer worries.")}</em></h1><p>{t("От первого билета до последнего общего счёта — всё путешествие в одном месте.", "From the first ticket to the last shared bill, your entire trip in one place.")}</p><div className="ticket-art"><div className="ticket-top"><span>{t("ВАШ СЛЕДУЮЩИЙ МАРШРУТ", "YOUR NEXT ROUTE")}</span><Icon name="plane"/></div><div className="ticket-route"><strong>{t("Отсюда", "From here")}</strong><span className="flight-line"><Icon name="plane"/></span><strong>{t("К мечте", "To a dream")}</strong></div><div className="ticket-dashed"/><div className="ticket-bottom"><span>{t("МАРШРУТ", "ROUTE")}<br/><b>{t("Только ваш", "Yours alone")}</b></span><span>{t("ПОПУТЧИКИ", "TRAVELLERS")}<br/><b>{t("Свои люди", "Your people")}</b></span><span className="ticket-barcode"/></div></div><div className="story-features"><span><Icon name="pin"/>{t("Поездки и маршруты", "Trips and routes")}</span><span><Icon name="wallet"/>{t("Общие расходы", "Shared expenses")}</span><span><Icon name="bell"/>{t("Напоминания в Telegram", "Telegram reminders")}</span></div></div><div className="auth-footer">{t("Планы становятся путешествиями.", "Turn plans into journeys.")}</div></section><main className="auth-main"><div className="auth-form"><div className="auth-mobile-brand"><Icon/> {t("попутно.", "poputno.")}</div><span className="eyebrow teal">{t("НАЧНЁМ ПУТЕШЕСТВИЕ", "LET’S GET GOING")}</span><h2>{mode === 'login' ? t("С возвращением!", "Welcome back!") : t("Впереди целый мир", "A whole world awaits")}</h2><p>{mode === 'login' ? t("Войдите, чтобы продолжить строить планы.", "Sign in to keep planning.") : t("Создайте аккаунт и соберите свою первую поездку.", "Create an account to plan your first trip.")}</p><div className="segmented auth-tabs"><button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setPassword('') }}>{t("Вход", "Sign in")}</button><button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setPassword('') }}>{t("Регистрация", "Register")}</button></div><Alert kind="info">{notice}</Alert><Form key={mode} submit={mode === 'login' ? t("Войти в аккаунт →", "Sign in →") : t("Создать аккаунт →", "Create account →")} onSubmit={async data => {
    const body = Object.fromEntries(data)
    if (mode === 'register' && passwordError(body.password)) throw new Error(passwordError(body.password))
    onLogin(await (mode === 'login' ? api.login(body) : api.register(body)))
  }}>
    {mode === 'register' && <Field label={t("Как вас зовут", "Your name")} name="name" placeholder={t("Введите имя", "Enter your name")} maxLength={255} autoComplete="name" required/>}
    <Field label={t("Логин", "Username")} name="username" placeholder={t("Ваш логин", "Your username")} autoComplete="username" pattern="[a-zA-Z0-9_.\-]{3,50}" minLength={3} maxLength={50} hint={mode === 'register' ? t("3–50 символов: латинские буквы, цифры, точка, дефис или _", "3–50 characters using Latin letters, digits, periods, hyphens or underscores") : null} required/>
    <Field label={t("Пароль", "Password")} name="password" type="password" placeholder={mode === 'register' ? t("Придумайте надёжный пароль", "Choose a strong password") : t("Введите пароль", "Enter your password")} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'register' ? 10 : undefined} maxLength={72} value={password} onChange={event => setPassword(event.target.value)} hint={mode === 'register' ? passwordHint() : null} required/>
    {mode === 'register' && password && <p className={`password-status ${passwordError(password) ? 'negative' : 'positive'}`} role="status">{passwordError(password) || t("Пароль подходит", "Password looks good")}</p>}
    </Form><div className="auth-note"><Icon name="shield" size={18}/><span>{t("Один аккаунт для сайта и Telegram-бота.", "One account for the website and Telegram bot.")}<br/>{t("Привязать Telegram можно после входа.", "Link Telegram after signing in.")}</span></div></div></main></div>
}

export default function App() {
  const language = useSyncExternalStore(subscribe, locale)
  useLayoutEffect(() => {
    document.documentElement.lang = language
    document.title = t('попутно. — Мои поездки', 'poputno. — My trips')
  }, [language])
  const [session, setSession] = useState(readSession)
  const [booting, setBooting] = useState(!session)
  const [expired, setExpired] = useState(false)
  const [reauth, setReauth] = useState(false)
  const [route, setRoute] = useState(routeFromHash)
  const [menu, setMenu] = useState(false)
  const [toast, setToast] = useState('')
  const [theme, setTheme] = useState('WHITE')
  const onExpired = useCallback(() => setExpired(true), [])
  const onUpdated = useCallback(value => { setSession(value); setExpired(false) }, [])
  // The client keeps its current token internally. Refreshing it must not remount forms.
  const api = useMemo(() => createApi(session, onExpired, onUpdated), [session?.userId, onExpired, onUpdated])
  useEffect(() => {
    if (session) return
    let active = true
    api.renewSession(true).catch(() => {}).finally(() => { if (active) setBooting(false) })
    return () => { active = false }
  }, [])
  useEffect(() => { const changed = () => { setRoute(routeFromHash()); setMenu(false); window.scrollTo(0, 0) }; window.addEventListener('hashchange', changed); return () => window.removeEventListener('hashchange', changed) }, [])
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 4500); return () => clearTimeout(timer) }, [toast])
  useEffect(() => { document.documentElement.dataset.theme = theme === 'DARK' || theme === 'BLACK' ? 'dark' : 'light' }, [theme])
  useEffect(() => {
    if (!session) return
    const refresh = () => { if (document.visibilityState === 'visible') api.renewSession().catch(() => {}) }
    const timer = setTimeout(refresh, Math.max(1000, session.expiresAt - Date.now() - 60000))
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh) }
  }, [api, session])
  const loggedIn = response => { api.acceptSession(response); setReauth(false); setExpired(false); setBooting(false) }
  const logout = async () => {
    try { await api.logout() }
    catch { setToast(t("Не удалось завершить сессию на сервере. Проверьте соединение и повторите выход.", "Could not sign out. Check your connection and try again.")); return }
    clearSession(); setSession(null); setTheme('WHITE'); setExpired(false); setReauth(false); window.location.hash = '#/trips'
  }
  if (booting && !session) return <Loading label={t("Открываем ваше пространство…", "Opening your workspace…")}/>
  if (!session) return <Auth onLogin={loggedIn}/>
  return <><Workspace key={session.userId} {...{ session, api, route, menu, setMenu, logout, toast, setToast, setTheme, expired }} onReauth={() => setReauth(true)}/>
    {reauth && <Modal title={t("Продолжить работу", "Continue")} subtitle={t("Открытая страница и заполненные формы сохранятся.", "Your page and forms will stay open.")} onClose={() => setReauth(false)}><Form submit={t("Войти", "Sign in")} onCancel={() => setReauth(false)} onSubmit={async data => { loggedIn(await api.login(Object.fromEntries(data))) }}><Field label={t("Логин", "Username")} name="username" autoComplete="username" required/><Field label={t("Пароль", "Password")} name="password" type="password" autoComplete="current-password" required/></Form></Modal>}
  </>
}

function Workspace({ session, api, route, menu, setMenu, logout, toast, setToast, setTheme, expired, onReauth }) {
  const account = useRemote(async () => { const [profile, settings] = await Promise.all([api.profile(), api.settings()]); return { profile, settings } }, [api])
  const social = useRemote(api.social, [api], 60000)
  useLayoutEffect(() => {
    if (account.data) setLanguage(account.data.settings.language)
  }, [account.data])
  const [names, setNames] = useState({})
  const rememberUsers = useCallback(users => setNames(previous => ({ ...previous, ...Object.fromEntries(users.map(user => [user.userId, user.name])) })), [])
  useEffect(() => { if (account.data?.settings?.theme) setTheme(account.data.settings.theme) }, [account.data?.settings?.theme, setTheme])
  const profile = account.data?.profile ? { ...account.data.profile, participantNames: names } : null
  const connected = account.data?.settings?.telegramVerified && account.data?.settings?.telegramId
  const value = { social: social.data, setSocial: social.setData, api, session, profile, settings: account.data?.settings, refreshAccount: account.reload, rememberUsers, sessionExpired: expired, requestLogin: onReauth, notify: setToast, logout, setTheme }
  return <AppContext.Provider value={value}><a className="skip-link" href="#main-content" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus() }}>{t("К содержимому", "Skip to content")}</a><div className="app-shell">
    {menu && <button className="sidebar-overlay" aria-label={t("Закрыть меню", "Close menu")} onClick={() => setMenu(false)}/>}
    <aside className={`sidebar ${menu ? 'open' : ''}`}><a href="#/trips" className="brand"><span className="brand-symbol"><Icon size={25}/></span>{t("попутно", "poputno")}<span className="brand-dot">.</span></a><div className="nav-label">{t("ВАШЕ ПРОСТРАНСТВО", "YOUR WORKSPACE")}</div><nav aria-label={t("Основная навигация", "Main navigation")}><a href="#/trips" className={['trips', 'trip'].includes(route.page) ? 'nav-link active' : 'nav-link'}><Icon name="compass"/>{t("Мои поездки", "My trips")}<Icon name="arrow" size={16}/></a><a href="#/weather" className={route.page === 'weather' ? 'nav-link active' : 'nav-link'}><Icon name="sun"/>{t("Погода", "Weather")}</a><a href="#/currency" className={route.page === 'currency' ? 'nav-link active' : 'nav-link'}><Icon name="exchange"/>{t("Курсы валют", "Exchange rates")}</a><a href="#/settings" className={route.page === 'settings' ? 'nav-link active' : 'nav-link'}><Icon name="settings"/>{t("Профиль и настройки", "Profile & settings")}</a></nav>{!connected && <div className="sidebar-tip"><span className="tip-icon"><Icon name="plane" size={23}/></span><h4>{t("Планы всегда под рукой", "Your plans on hand")}</h4><p>{t("Подключите Telegram — и напоминание о вылете придёт прямо в чат.", "Link Telegram to get flight reminders in your chat.")}</p><a href="#/settings">{t("Подключить бота", "Connect bot")} <Icon name="arrow" size={15}/></a></div>}<div className={`sidebar-bottom ${connected ? 'without-tip' : ''}`}><a href="#/settings" className="sidebar-user"><Avatar name={profile?.name || '?'}/><span><strong>{profile?.name || t("Мой аккаунт", "My account")}</strong><small>ID {session.userId}</small></span></a><button className="icon-button" title={t("Выйти из аккаунта", "Sign out")} aria-label={t("Выйти из аккаунта", "Sign out")} onClick={logout}><Icon name="logout"/></button></div></aside>
    <div className="workspace"><header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" aria-label={t("Открыть меню", "Open menu")} onClick={() => setMenu(true)}><Icon name="menu"/></button><span>{t("Личный кабинет", "Workspace")}</span><span className="breadcrumb-separator">/</span><strong>{route.page === 'weather' ? t("Погода", "Weather") : route.page === 'currency' ? t("Курсы валют", "Exchange rates") : route.page === 'settings' ? t("Профиль и настройки", "Profile & settings") : route.page === 'trip' ? t("Моя поездка", "My trip") : t("Мои поездки", "My trips")}</strong></div><div className="account-tools">{social.data && <Inbox/>}<AccountMenu {...{ profile, session, logout }}/></div></header><main id="main-content" className="main-content" tabIndex={-1}>
      {expired && <div className="session-notice" role="status"><span>{t("Не удалось продлить вход. Ваши данные и формы остаются на странице.", "Could not renew your session. Your data and forms are still here.")}</span><Button variant="secondary" onClick={onReauth}>{t("Продолжить работу", "Continue")}</Button></div>}
      {account.loading ? <Loading label={t("Открываем ваше пространство…", "Opening your workspace…")}/> : account.error ? <div className="panel"><Alert>{account.error}</Alert><Button variant="secondary" onClick={account.reload}>{t("Повторить загрузку", "Reload")}</Button>{expired && <Button variant="ghost" onClick={onReauth}>{t("Войти", "Sign in")}</Button>}</div> : route.page === 'weather' ? <Weather/> : route.page === 'currency' ? <Currency/> : route.page === 'settings' ? <><Alert>{social.error}</Alert><Settings/></> : route.page === 'trip' ? <TripDetail key={route.id} id={route.id} tab={route.tab}/> : <Trips/>}
    </main><footer className="workspace-footer"><span>{t("попутно. — всё складывается в путешествие", "poputno. — where journeys come together")}</span><span>{t("Планируйте. Делитесь. Отправляйтесь.", "Plan. Share. Go.")}</span></footer></div>
    {toast && <div className="toast" role="status"><Icon name="check"/>{toast}<button className="icon-button" aria-label={t("Закрыть уведомление", "Dismiss notification")} onClick={() => setToast('')}><Icon name="close" size={16}/></button></div>}
  </div></AppContext.Provider>
}
