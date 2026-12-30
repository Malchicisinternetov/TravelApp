import { t } from './language.js'
import { useEffect, useState } from 'react'
import { Alert, Avatar, Button, Field, Form, Modal } from './components'
import { useApp, useParticipantNames, useRemote } from './state'
import { ROLES, userLabel } from './utils'

export function UserSearch({ exclude, onPick }) {
  const { api, rememberUsers } = useApp()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!query.trim()) return
    let active = true
    const timer = setTimeout(async () => {
      try {
        const users = await api.search(query.trim())
        if (active) { rememberUsers(users); setResults(users) }
      } catch (err) { if (active) setError(err.message) }
    }, 300)
    return () => { active = false; clearTimeout(timer) }
  }, [api, query, rememberUsers])
  const matches = results?.filter(u => !exclude.includes(u.userId))
  return <>
    <Field label={t("Имя или ID", "Name or ID")} placeholder={t("Найти человека", "Find someone")} value={query} maxLength={255}
      onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}
      onChange={e => { setResults(null); setError(''); setQuery(e.target.value) }}/>
    <Alert>{error}</Alert>
    {query.trim() && !error && <div className="people-results">
      {!matches ? <small>{t("Ищем…", "Searching…")}</small> : !matches.length ? <small>{t("Нет доступных пользователей", "No available users")}</small> :
        matches.map(user => <button key={user.userId} type="button" className="people-choice" onClick={() => {
          onPick(user); setResults(null); setQuery('')
        }}><Avatar small name={user.name}/><strong>{user.name}</strong><small>#{user.userId}</small></button>)}
    </div>}
  </>
}

export default function AddMember({ trip, onAdded, onClose }) {
  const { api, notify } = useApp()
  const [person, pick] = useState(null)
  const [invite, setInvite] = useState(true)
  const ids = trip.participants.map(p => p.userId)
  return <Modal title={t("Пригласить попутчика", "Invite a traveller")} onClose={onClose}>
    <Form onCancel={onClose} submit={invite ? t("Отправить приглашение", "Send invitation") : t("Добавить участника", "Add member")} onSubmit={async data => {
      if (!person || ids.includes(person.userId)) throw new Error(t("Выберите нового участника.", "Choose a new member."))
      const updated = await api.addMember(trip.id, { userId: person.userId, role: data.get('role'), invite })
      onAdded(updated)
      notify(updated.participants.some(p => p.userId === person.userId) ? t("Участник добавлен", "Member added") : t("Приглашение отправлено", "Invitation sent"))
    }}>
      {person ? <div className="found-user"><Avatar name={person.name}/><div><strong>{person.name}</strong>#{person.userId}</div>
        <Button variant="ghost" onClick={() => pick(null)}>{t("Изменить", "Change")}</Button></div> :
        <UserSearch exclude={ids} onPick={user => { pick(user); setInvite(true) }}/>}
      <Field label={t("Права в поездке", "Trip permissions")}><select name="role" defaultValue="MEMBER">
        {Object.entries(ROLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select></Field>
      {person?.access === 'DIRECT' ? <label className="check-line"><input type="checkbox" checked={invite}
        onChange={e => setInvite(e.target.checked)}/>{t("Запросить подтверждение", "Ask for confirmation")}</label> :
        person && <Alert kind="info">{t("Этот человек принимает только приглашения.", "This person requires an invitation.")}</Alert>}
    </Form>
  </Modal>
}

export function Pending({ id }) {
  const { api, profile, session, notify } = useApp()
  const pending = useRemote(() => api.pending(id), [api, id], 5000)
  useParticipantNames(pending.data?.map(item => item.recipient) || [])
  if (pending.error) return <Alert>{pending.error}</Alert>
  if (!pending.data?.length) return null
  return <section className="panel inbox-list"><h3>{t("Ожидают ответа", "Awaiting a reply")}</h3>
    {pending.data.map(item => <div className="notice-row" key={item.id}>
      <div>{userLabel(item.recipient, session, profile)} · {ROLES[item.role]}</div>
      <Button variant="ghost" onClick={async () => {
        try { await api.answer(item, 'cancel'); pending.reload() } catch (err) { notify(err.message) }
      }}>{t("Отозвать", "Withdraw")}</Button>
    </div>)}
  </section>
}
