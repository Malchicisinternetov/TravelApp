import { t } from './language.js'
import { useState } from 'react'
import { Alert, Button, Confirm, CurrencyInput, Empty, Field, Form, Icon, Loading, Modal } from './components'
import { useApp, useParticipantNames, useRemote } from './state'
import { decimal, money, userLabel } from './utils'

export function PaymentForm({ trip, transfer = false, onClose, onSave }) {
  const { session, profile } = useApp()
  const title = transfer ? t("Записать перевод", "Record transfer") : t("Добавить событие", "Add event")
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return <Modal title={title} onClose={onClose}>
    <Form onCancel={onClose} submit={title} onSubmit={async data => {
      const body = {
        kind: transfer ? 'TRANSFER' : 'EVENT', amount: decimal(data.get('amount') || '0'),
        description: data.get('description').trim() || (transfer ? 'Transfer' : ''),
        currency: data.get('currency').toUpperCase()
      }
      if (transfer) body.recipient = Number(data.get('recipient'))
      else {
        body.startsAt = new Date(data.get('start')).toISOString()
        body.eventZone = zone
        body.paidBy = Number(data.get('payer'))
      }
      await onSave(body)
    }}>
      {transfer ? <Alert kind="info">{t("Запишите уже переданные деньги. Приложение пересчитает долги, списания со счёта не будет.", "Record money you already sent. This adjusts balances without moving money from your account.")}</Alert> :
        <Field label={t("Дата и время", "Date and time")} name="start" type="datetime-local" hint={zone} required/>}
      <Field label={transfer ? t("Комментарий", "Note") : t("Название события", "Event name")} name="description" maxLength={255} required={!transfer}/>
      <div className="form-grid">
        <Field label={transfer ? t("Сумма", "Amount") : t("Стоимость", "Cost")} name="amount" inputMode="decimal" placeholder="0"
          pattern="[0-9]+([.,][0-9]{1,3})?" required={transfer}/>
        <Field label={t("Валюта", "Currency")}><CurrencyInput defaultValue={profile.currency || 'RUB'}/></Field>
      </div>
      <Field label={transfer ? t("Получатель", "Recipient") : t("Кто оплатил", "Paid by")}>
        <select name={transfer ? 'recipient' : 'payer'} defaultValue={transfer ? '' : session.userId} required>
          {transfer && <option value="" disabled>{t("Выберите участника", "Choose a member")}</option>}
          {trip.participants.filter(p => !transfer || p.userId !== session.userId).map(p =>
            <option key={p.userId} value={p.userId}>{userLabel(p.userId, session, profile)}</option>)}
        </select>
      </Field>
      {!transfer && <p className="form-hint">{t("Оставьте стоимость пустой для бесплатного события. Оплаченная сумма разделится поровну между текущими участниками.", "Leave the cost blank for a free event. Paid costs are split equally among current members.")}</p>}
    </Form>
  </Modal>
}

export function Events({ trip, role }) {
  const { api, profile, session, notify } = useApp()
  const [modal, setModal] = useState(null)
  const resource = useRemote(() => api.expenses(trip.id), [api, trip.id], 5000)
  const events = (resource.data || []).filter(e => e.kind === 'EVENT').sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
  useParticipantNames(events.map(event => event.paidBy))
  const writer = role === 'MEMBER' || role === 'OWNER'
  const close = () => setModal(null)
  return <>
    <div className="section-heading">
      <div><h2>{t("События поездки", "Trip events")}</h2><a className="text-link" href="#/settings">{t("Настроить напоминания", "Reminder settings")}</a></div>
      {writer && <Button icon="plus" onClick={() => setModal('create')}>{t("Добавить событие", "Add event")}</Button>}
    </div>
    {resource.loading ? <Loading/> : resource.error ? <Alert>{resource.error}</Alert> :
      <section className="panel expense-panel">
        {!events.length && <Empty icon="calendar" title={t("Пока нет событий", "No events yet")}>{t("Здесь появятся планы на каждый день поездки.", "Your daily plans will appear here.")}</Empty>}
        {events.map(item => <article key={item.id} className="expense-item">
          <span className="expense-symbol"><Icon name="calendar"/></span>
          <div className="expense-content">
            <div className="expense-title"><h3>{item.description}</h3>
              <strong>{item.amount ? money(item.amount, item.currency) : t("Бесплатно", "Free")}</strong></div>
            <div className="expense-meta">
              <time dateTime={item.startsAt}>{new Date(item.startsAt).toLocaleString(document.documentElement.lang, {
                dateStyle: 'medium', timeStyle: 'short', timeZone: item.eventZone
              })} · {item.eventZone}</time>
              {item.amount > 0 && <span>{t("Оплатил:", "Paid by")} {userLabel(item.paidBy, session, profile)}</span>}
            </div>
          </div>
          {writer && (role === 'OWNER' || item.createdBy === session.userId) &&
            <button type="button" className="icon-button danger-hover" aria-label={t("Удалить событие", "Delete event")} onClick={() => setModal(item)}><Icon name="trash" size={17}/></button>}
        </article>)}
      </section>}
    {modal === 'create' && <PaymentForm trip={trip} onClose={close} onSave={async body => {
      await api.addExpense(trip.id, body); resource.reload(); close(); notify(t("Событие добавлено", "Event added"))
    }}/>}
    {modal?.id && <Confirm title={t("Удалить событие?", "Delete event?")} onClose={close} onConfirm={async () => {
      await api.deleteExpense(trip.id, modal.id); close(); resource.reload(); notify(t("Событие удалено", "Event deleted"))
    }}><p>{modal.description}</p><p>{t("Связанный расход тоже будет удалён.", "This also deletes the related expense.")}</p></Confirm>}
  </>
}
