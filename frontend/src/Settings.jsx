import { setLanguage, t } from './language.js'
import { useEffect, useState } from 'react'
import { Alert, Button, Confirm, CurrencyInput, Field, Form, Icon } from './components'
import { useApp } from './state'
import { Preferences } from './Social'
import { ZONES } from './utils'

function Telegram() {
  const { api, settings, refreshAccount, notify } = useApp()
  const [code, setCode] = useState(null)
  const [now, setNow] = useState(Date.now)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  useEffect(() => { if (!code) return; const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer) }, [code])
  const remaining = code ? Math.max(0, Math.ceil((code.expiresAt - now) / 1000)) : 0
  const botName = (import.meta.env.VITE_TELEGRAM_BOT_USERNAME || '').replace(/^@/, '')
  const botUrl = /^[a-zA-Z0-9_]+$/.test(botName) ? `https://t.me/${botName}${code && remaining ? `?start=${encodeURIComponent(code.code)}` : ''}` : null
  const connected = settings.telegramVerified === true && Boolean(settings.telegramId)
  async function generate() {
    setBusy(true); setError('')
    try { const result = await api.telegramCode(); setCode({ ...result, expiresAt: Date.now() + result.expiresIn * 1000 }); setNow(Date.now()) }
    catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }
  return <section className="panel settings-section telegram-section" id="telegram">
    <div className="panel-heading"><div className="settings-title"><span className="stat-icon telegram-bg"><Icon name="plane"/></span><div><h2>{t("Telegram рядом", "Telegram")}</h2><p>{t("Те же поездки и расходы — прямо в чате.", "Your trips and expenses in chat.")}</p></div></div><span className={`pill ${connected ? 'role-owner' : ''}`}>{connected ? t("Подключён", "Connected") : t("Не подключён", "Not connected")}</span></div>
    <p className="section-copy">{t("Бот поможет управлять поездками и напомнит о каждом вылете за 3 часа. Привязка объединяет сайт и Telegram одним аккаунтом.", "The bot manages trips and sends reminders 3 hours before each flight. Link it to use the same account on the website and in Telegram.")}</p><Alert>{error}</Alert>
    {connected ? <div className="connected-box"><span className="stat-icon teal-bg"><Icon name="check"/></span><div><strong>{t("Telegram привязан к вашему аккаунту", "Telegram is linked to your account")}</strong><p>{t("ID в Telegram:", "Telegram ID")} {settings.telegramId}</p></div><Button variant="ghost" onClick={() => setConfirm(true)}>{t("Отключить", "Disconnect")}</Button></div> : <>
      <ol className="steps-list"><li><span>1</span><div><strong>{t("Получите одноразовый код", "Get a one-time code")}</strong><p>{t("Он действует 5 минут и предназначен только для вас.", "It is valid for 5 minutes. Keep it private.")}</p></div></li><li><span>2</span><div><strong>{t("Отправьте команду боту", "Send the command to the bot")}</strong><p>{t("В личном чате выполните", "In a private chat, send")} <code>{t("/link ваш_код", "/link your_code")}</code> {t("или откройте бота по кнопке.", "or open the bot below.")}</p></div></li><li><span>3</span><div><strong>{t("Проверьте подключение", "Check the connection")}</strong><p>{t("Вернитесь сюда и обновите статус привязки.", "Come back here and refresh the link status.")}</p></div></li></ol>
      {settings.telegramId && !connected && <Alert kind="info">{t("В настройках есть Telegram ID, но привязка не подтверждена. Подключите бота с помощью кода.", "Your Telegram ID is saved but unverified. Connect the bot with a code.")}</Alert>}
      {code && <div className="link-code"><div className="split-heading"><strong>{t("Команда для бота", "Bot command")}</strong><span className={remaining ? 'teal' : 'negative'}>{remaining ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2,'0')}` : t("Код истёк", "Code expired")}</span></div><code className="copy-code">/link {code.code}</code><Button variant="secondary" icon="copy" disabled={!remaining} onClick={async () => { try { await navigator.clipboard.writeText(`/link ${code.code}`); notify(t("Команда скопирована", "Command copied")) } catch { setError(t("Скопируйте команду вручную: буфер обмена недоступен.", "Clipboard unavailable. Copy the command manually.")) } }}>{t("Скопировать команду", "Copy command")}</Button></div>}
      <div className="inline-actions"><Button icon="plus" disabled={busy} onClick={generate}>{busy ? t("Получаем код…", "Getting code…") : code ? t("Получить новый код", "Get a new code") : t("Получить код привязки", "Get linking code")}</Button>{botUrl && <a className="button secondary" href={botUrl} target="_blank" rel="noreferrer">{t("Открыть бота", "Open bot")}<Icon name="arrow" size={16}/></a>}<Button variant="ghost" onClick={refreshAccount}>{t("Проверить подключение", "Check connection")}</Button></div><p className="form-hint">{t("Если Telegram уже привязан к другому аккаунту, сначала отключите его там. Код никому не передавайте.", "If Telegram is linked to another account, disconnect it there first. Never share your code.")}</p>
    </>}
    {connected && botUrl && <a className="text-link" href={botUrl} target="_blank" rel="noreferrer">{t("Открыть Telegram-бота", "Open Telegram bot")}<Icon name="arrow" size={16}/></a>}
    {confirm && <Confirm title={t("Отключить Telegram?", "Disconnect Telegram?")} label={t("Отключить", "Disconnect")} onClose={() => setConfirm(false)} onConfirm={async () => { await api.unlinkTelegram(); setConfirm(false); refreshAccount(); notify(t("Telegram отключён", "Telegram disconnected")) }}><p>{t("Бот потеряет доступ к этому аккаунту, напоминания перестанут приходить. На сайт можно будет входить по логину и паролю.", "The bot will lose access and reminders will stop. You can still sign in with your username and password.")}</p></Confirm>}
  </section>
}

export default function Settings() {
  const { api, social, profile, settings, session, refreshAccount, notify, setTheme } = useApp()

  return <>
    <div className="page-heading"><div><span className="eyebrow teal">{t("ВАШЕ ПРОСТРАНСТВО", "YOUR WORKSPACE")}</span><h1>{t("Всё по-вашему", "Make it yours")}<span className="heading-dot">.</span></h1><p>{t("Профиль, предпочтения и связь с Telegram — в одном месте.", "Your profile, preferences and Telegram connection in one place.")}</p></div><span className="id-card"><Icon name="users" size={18}/>{t("Мой ID:", "My ID")} <b>{session.userId}</b></span></div>
    <div className="settings-layout"><div className="settings-main">
      <section className="panel settings-section"><div className="settings-title"><span className="stat-icon teal-bg"><Icon name="users"/></span><div><h2>{t("Личные данные", "Personal details")}</h2><p>{t("Так вас узнают в вашем пространстве.", "How others see you.")}</p></div></div>
        <Form onSubmit={async data => { await api.updateProfile({ name: data.get('name').trim(), timezone: data.get('timezone') || null, currency: data.get('currency') || null }); refreshAccount(); notify(t("Профиль сохранён", "Profile saved")) }}>
          <Field label={t("Имя", "Name")} name="name" defaultValue={profile.name || ''} maxLength={255} required/>
          <div className="form-grid"><Field label={t("Часовой пояс", "Time zone")}><input name="timezone" list="profile-timezones" defaultValue={profile.timezone || 'Europe/Moscow'} required/></Field><Field label={t("Валюта профиля", "Preferred currency")}><CurrencyInput defaultValue={profile.currency || 'RUB'}/></Field></div>
          <datalist id="profile-timezones">{ZONES.map(zone => <option key={zone} value={zone}/>)}</datalist>
        </Form>
      </section>
      <section className="panel settings-section"><div className="settings-title"><span className="stat-icon lavender-bg"><Icon name="settings"/></span><div><h2>{t("Предпочтения", "Preferences")}</h2><p>{t("Оформление и уведомления вашего аккаунта.", "Appearance and notifications.")}</p></div></div>
        <Form onSubmit={async data => { const values = Object.fromEntries(data); await api.updateSettings(values); setTheme(values.theme); setLanguage(values.language); refreshAccount(); notify(t("Настройки сохранены", "Settings saved")) }}>
          <div className="form-grid"><Field label={t("Тема интерфейса", "Theme")}><select name="theme" defaultValue={['DARK','BLACK'].includes(settings.theme) ? 'DARK' : 'WHITE'}><option value="WHITE">{t("Светлая", "Light")}</option><option value="DARK">{t("Тёмная", "Dark")}</option></select></Field><Field label={t("Язык интерфейса", "Interface language")}><select name="language" defaultValue={settings.language || 'ru'}><option value="ru">Русский</option><option value="en">English</option></select></Field></div>
          <Field label={t("Напоминания о вылетах", "Flight reminders")}><select name="notificationMethod" defaultValue={settings.notificationMethod || 'TELEGRAM'}><option value="TELEGRAM">{t("Получать в Telegram", "Receive via Telegram")}</option><option value="NONE">{t("Отключить уведомления", "Turn off reminders")}</option>{settings.notificationMethod && !['TELEGRAM','NONE'].includes(settings.notificationMethod) && <option value={settings.notificationMethod}>{settings.notificationMethod} {t("(сохранённое значение)", "(saved value)")}</option>}</select></Field>
          <Alert kind="info">{t("Для напоминаний нужен подключённый Telegram. Сообщения отправляются за 3 часа до каждого перелёта по данным маршрута.", "Link Telegram to get reminders 3 hours before each flight on your itinerary.")}</Alert>
        </Form>
      </section>
      {social && <Preferences/>}<Telegram/>
    </div><aside className="settings-aside"><div className="info-card"><Icon name="compass" size={28}/><h3>{t("Один аккаунт.", "One account.")}<br/>{t("Два способа быть на связи.", "Two ways to stay connected.")}</h3><p>{t("Создавайте большие планы на сайте, а в пути добавляйте расходы и проверяйте маршрут в боте.", "Plan on the website, then use the bot to add expenses and check your route on the go.")}</p><a className="text-link" href="#telegram" onClick={event => { event.preventDefault(); document.getElementById('telegram')?.scrollIntoView({ behavior: 'smooth' }) }}>{t("Перейти к привязке", "Link Telegram")}<Icon name="arrow" size={16}/></a></div><div className="info-card subtle"><Icon name="users"/><h4>{t("Пригласили в поездку?", "Invited on a trip?")}</h4><p>{t("Сообщите владельцу ваш ID:", "Share your ID with the owner")} <b>{session.userId}</b>{t(". Проверьте приглашения в уведомлениях.", ". Check your notifications for invitations.")}</p></div></aside></div>
  </>
}
