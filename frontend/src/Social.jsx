import { t } from './language.js'
import { useState } from 'react'
import { Alert, Button, Field, Form, Icon, Modal } from './components'
import { useApp, useParticipantNames, useRemote } from './state'
import { ROLES, userLabel } from './utils'
import { UserSearch } from './AddMember'

function categories() {
  return {
    INVITE: t("Приглашения", "Invitations"), RESPONSE: t("Ответы на приглашения", "Invitation replies"), ROLE: t("Изменение роли", "Role changes"),
    MEMBERSHIP: t("Добавление и удаление из поездки", "Joining and leaving trips"), TRIP: t("Изменения поездки и маршрута", "Trip and route updates"),
    EVENT: t("Новые события", "New events"), REMINDER: t("Напоминания о событиях", "Event reminders"), EXPENSE: t("Новые расходы", "New expenses"),
    TRANSFER: t("Переводы", "Transfers")
  }
}

function Access({ label, name, value }) {
  return <Field label={label}><select name={name} defaultValue={value}>
    <option value="DIRECT">{t("Можно добавлять сразу", "Allow direct adds")}</option>
    <option value="INVITE">{t("Только по приглашению", "By invitation only")}</option>
    <option value="BLOCK">{t("Запретить", "Block")}</option>
  </select></Field>
}

export function Preferences() {
  const { api, social, setSocial, notify, session, profile } = useApp()
  const [ids, setIds] = useState(social.whitelist)
  useParticipantNames(ids)
  return <section className="panel settings-section">
    <div className="settings-title"><span className="stat-icon teal-bg"><Icon name="shield"/></span>
      <div><h2>{t("Кто может добавить меня", "Who can add me")}</h2><p>{t("Запрет также скрывает вас из поиска для этой группы.", "Blocking a group also hides you from their search results.")}</p></div></div>
    <Form onSubmit={async data => {
      const updated = await api.updateSocial({
        whitelist: ids, trustedAccess: data.get('trusted'), otherAccess: data.get('others'),
        muted: Object.keys(categories()).filter(key => !data.has(key)),
        reminderMinutes: Number(data.get('minutes'))
      })
      setSocial(updated)
      notify(t("Настройки сохранены", "Settings saved"))
    }}>
      <div className="form-grid">
        <Access label={t("Белый список", "Allowlist")} name="trusted" value={social.trustedAccess}/>
        <Access label={t("Остальные", "Everyone else")} name="others" value={social.otherAccess}/>
      </div>
      <h3>{t("Белый список", "Allowlist")}</h3>
      {ids.map(id => <div key={id} className="notice-row"><span>{userLabel(id, session, profile)} · #{id}</span>
        <Button variant="ghost" onClick={() => setIds(ids.filter(item => item !== id))}>{t("Убрать", "Remove")}</Button></div>)}
      <UserSearch exclude={ids} onPick={user => setIds([...ids, user.userId])}/>
      <h3>{t("Уведомления на сайте", "Website notifications")}</h3>
      <p className="form-hint">{t("Новые уведомления появятся у колокольчика. Даже без оповещений вы сможете ответить на приглашения.", "Look for updates under the bell. You can still respond to invitations when alerts are off.")}</p>
      <div className="alert-options">{Object.entries(categories()).map(([key, label]) =>
        <label key={key} className="check-line"><input type="checkbox" name={key}
          defaultChecked={!social.muted.includes(key)}/>{label}</label>)}</div>
      <Field label={t("За сколько минут напомнить о событии", "Minutes before an event")} name="minutes" type="number" min="0" max="10080"
        defaultValue={social.reminderMinutes} required hint={t("0 отключает напоминания. Они появляются, пока сайт открыт, до начала события.", "Set to 0 to disable. Reminders appear on the website before the event starts.")}/>
    </Form>
  </section>
}

const group = { ADDED: 'MEMBERSHIP', REMOVED: 'MEMBERSHIP', ACCEPTED: 'RESPONSE', DECLINED: 'RESPONSE', DELETED: 'TRIP' }
function title(item) {
  const labels = {
    ADDED: t("Вас добавили в поездку", "You were added to a trip"), REMOVED: t("Вас удалили из поездки", "You were removed from a trip"), ROLE: t("Ваша роль изменилась", "Your role changed"),
    ACCEPTED: t("Приглашение принято", "Invitation accepted"), DECLINED: t("Приглашение отклонено", "Invitation declined"),
    TRIP: t("Поездка обновлена", "Trip updated"), DELETED: t("Поездка удалена", "Trip deleted"), INVITE: t("Вас приглашают", "You’re invited"),
    EXPENSE: t("Новый расход", "New expense"), TRANSFER: t("Перевод", "Transfer"), EVENT: t("Новое событие", "New event"), REMINDER: t("Скоро начнётся", "Starting soon")
  }
  return labels[item.kind]
}

export function Inbox() {
  const { api, social, profile, session } = useApp()
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const storage = 'travelapp.read.' + session.userId
  const [readAt, setReadAt] = useState(() => {
    try { return Number(localStorage.getItem(storage) || 0) } catch { return 0 }
  })
  const inbox = useRemote(api.inbox, [api], 5000)
  const activity = useRemote(async () => ({ items: await api.activity(), now: Date.now() }), [api], 20000)
  const invitations = inbox.data?.invitations || []
  const notices = [...(inbox.data?.notices || [])]
  for (const item of activity.data?.items || []) {
    if (item.actor !== session.userId) notices.push(item)
    const start = Date.parse(item.startsAt)
    const remind = start - social.reminderMinutes * 60000
    if (remind <= activity.data.now && activity.data.now < start)
      notices.push({ ...item, kind: 'REMINDER', createdAt: new Date(Math.max(remind, Date.parse(item.createdAt))).toISOString() })
  }
  const enabled = item => !social.muted.includes(group[item.kind] || item.kind)
  const history = notices.filter(enabled).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
  const entries = [...invitations, ...history]
  useParticipantNames(open ? entries.map(n => n.actor) : [])
  const count = entries.filter(n => enabled(n) && Date.parse(n.createdAt) > readAt).length
  async function answer(item, decision) {
    setBusy(true); setError('')
    try {
      await api.answer(item, decision)
      inbox.setData({ ...inbox.data, invitations: invitations.filter(n => n.id !== item.id) })
      if (decision === 'accept') { setOpen(false); window.location.hash = '#/trips/' + item.tripId }
    } catch (err) { setError(err.message); inbox.reload() }
    finally { setBusy(false) }
  }
  return <>
    <button className="icon-button inbox-button" type="button" aria-label={t("Уведомления", "Notifications")} onClick={() => {
      setOpen(true); setError('')
      const timestamp = entries.reduce((latest, item) => Math.max(latest, Date.parse(item.createdAt)), readAt)
      setReadAt(timestamp)
      try { localStorage.setItem(storage, String(timestamp)) } catch { /* session only */ }
    }}><Icon name="bell"/>{count > 0 && <b>{count}</b>}</button>
    {open && <Modal title={t("Уведомления", "Notifications")} onClose={() => setOpen(false)}>
      <Alert>{error || inbox.error || activity.error}</Alert>
      <div className="inbox-list">
        {!entries.length && !inbox.loading && <p>{t("Пока нет уведомлений", "No notifications yet")}</p>}
        {entries.map(item => <article key={item.kind + item.id} className="notice-row">
          <div><strong>{title(item)}{item.kind === 'TRANSFER' && item.description === 'Transfer' ? '' : ' · ' + (item.tripName || item.description)}</strong>
            <small>{userLabel(item.actor, session, profile)} · #{item.tripId} {item.role && ROLES[item.role]}</small>
            <small>{new Date(item.startsAt || item.createdAt).toLocaleString(document.documentElement.lang)}</small></div>
          {item.pending ? <div className="inline-actions">
            <Button disabled={busy} onClick={() => answer(item, 'accept')}>{t("Принять", "Accept")}</Button>
            <Button disabled={busy} variant="ghost" onClick={() => answer(item, 'decline')}>{t("Отклонить", "Decline")}</Button></div> :
            !['REMOVED', 'DELETED'].includes(item.kind) && <a className="text-link" onClick={() => setOpen(false)}
              href={'#/trips/' + item.tripId + (item.startsAt ? '/events' : item.description ? '/expenses' : '')}>{t("Открыть", "Open")}</a>}
        </article>)}
      </div>
      <a className="text-link" href="#/settings" onClick={() => setOpen(false)}>{t("Настроить уведомления", "Notification settings")}</a>
    </Modal>}
  </>
}
