import { t } from './language.js'
import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Field, Icon, Loading } from './components'
import { useApp, useRemote } from './state'
import { decimal, localDate, money } from './utils'

const displayNames = ['ru', 'en'].map(lang => new Intl.DisplayNames([lang], { type: 'currency' }))
const currencyName = code => t(displayNames[0], displayNames[1]).of(code) || code
const rateNumber = value => new Intl.NumberFormat(t('ru-RU', 'en-US'), { maximumFractionDigits: 8 }).format(value)
const favorites = ['RUB', 'USD', 'EUR', 'GBP', 'TRY', 'AED', 'CNY', 'JPY', 'KZT', 'GEL', 'THB']

export default function Currency() {
  const { api, profile } = useApp()
  const catalogue = useRemote(api.currencies, [api])
  const [from, setFrom] = useState('RUB')
  const [to, setTo] = useState('USD')
  const [amount, setAmount] = useState('1000')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState('')
  const request = useRef(0)
  useEffect(() => () => { request.current++ }, [])
  useEffect(() => {
    if (!catalogue.data?.length) return
    const preferred = catalogue.data.some(c => c.code === profile?.currency) ? profile.currency : catalogue.data.some(c => c.code === 'RUB') ? 'RUB' : catalogue.data[0].code
    setFrom(preferred)
    setTo(catalogue.data.some(c => c.code === 'USD') ? 'USD' : catalogue.data[0].code)
  }, [catalogue.data, profile?.currency])
  const rates = useRemote(() => catalogue.data ? api.rates(from) : Promise.resolve(null), [api, from, catalogue.data])
  const currencies = [...(catalogue.data || [])].sort((a, b) => {
    const aRank = favorites.includes(a.code) ? favorites.indexOf(a.code) : 100
    const bRank = favorites.includes(b.code) ? favorites.indexOf(b.code) : 100
    return aRank - bRank || a.code.localeCompare(b.code)
  })
  const change = setter => event => { setter(event.target.value); setResult(null); setError('') }
  const choices = currencies.map(c => <option value={c.code} key={c.code}>{c.code} · {currencyName(c.code)}</option>)
  return <div className="travel-tool currency-page">
    <div className="page-heading"><div><span className="eyebrow teal">{t("БЮДЖЕТ БЕЗ ЛИШНИХ ВЫЧИСЛЕНИЙ", "EASY CURRENCY CONVERSION")}</span><h1>{t("Валюты", "Currencies")}<span className="heading-dot">.</span></h1><p>{t("Прикиньте стоимость в привычной валюте перед новой поездкой.", "Estimate costs in your preferred currency before a trip.")}</p></div><span className="tool-heading-icon"><Icon name="exchange" size={32}/></span></div>
    {catalogue.loading ? <Loading label={t("Загружаем доступные валюты…", "Loading currencies…")}/> : catalogue.error ? <div className="panel"><Alert>{catalogue.error}</Alert><Button variant="secondary" onClick={catalogue.reload}>{t("Повторить", "Retry")}</Button></div> : <>
      <div className="converter-layout"><section className="panel converter-form"><div className="section-heading"><div><h2>{t("Конвертер валют", "Currency converter")}</h2><p>{t("Выберите пару и введите сумму.", "Choose a currency pair and enter an amount.")}</p></div><span className="stat-icon teal-bg"><Icon name="wallet"/></span></div>
        <form onSubmit={async event => {
          event.preventDefault()
          if (busy) return
          const id = ++request.current
          setBusy(true); setError(''); setResult(null)
          try { const data = await api.convert({ from, to, amount: decimal(amount) }); if (id === request.current) setResult(data) }
          catch (err) { if (id === request.current) setError(err.message) }
          finally { if (id === request.current) setBusy(false) }
        }}><fieldset disabled={busy} className="form-fields"><Field label={t("Сумма", "Amount")} value={amount} onChange={change(setAmount)} inputMode="decimal" pattern="[0-9]{1,12}([.,][0-9]{1,6})?" maxLength={19} required placeholder="1000" hint={t("До 6 знаков после запятой", "Up to 6 decimal places")}/>
          <div className="currency-pair"><Field label={t("Из валюты", "From")}><select value={from} onChange={change(setFrom)}>{choices}</select></Field><button type="button" className="currency-swap" title={t("Поменять валюты местами", "Swap currencies")} aria-label={t("Поменять валюты местами", "Swap currencies")} onClick={() => { setFrom(to); setTo(from); setResult(null); setError('') }}><Icon name="exchange"/></button><Field label={t("В валюту", "To")}><select value={to} onChange={change(setTo)}>{choices}</select></Field></div>
        </fieldset><Alert>{error}</Alert><Button type="submit" icon="exchange" disabled={busy}>{busy ? t("Считаем…", "Calculating…") : t("Конвертировать", "Convert")}</Button></form>
      </section><section className={`conversion-result ${result ? 'has-result' : ''}`} aria-live="polite"><span className="conversion-decoration" aria-hidden="true"><Icon name="exchange" size={180}/></span><span className="eyebrow">{result ? t("РЕЗУЛЬТАТ КОНВЕРТАЦИИ", "CONVERSION RESULT") : t("ПУСТЬ ВСЁ СХОДИТСЯ", "MAKE IT ADD UP")}</span>{result ? <><p>{money(result.amount, result.from)} =</p><strong className="conversion-total">{money(result.convertedAmount, result.to)}</strong><div className="conversion-rate">1 {result.from} = {rateNumber(result.rate)} {result.to}</div><span className="conversion-date"><Icon name="calendar" size={16}/>{result.date ? t(`Курс на ${localDate(result.date)}`, `Rate on ${localDate(result.date)}`) : t("Одинаковые валюты · курс 1:1", "Same currency · rate 1:1")}</span></> : <><h2>{t("Один расчёт.", "One calculation.")}<br/>{t("Больше ясности.", "A clearer picture.")}</h2><p>{t("Здесь появится сумма после пересчёта и курс, по которому она рассчитана.", "The converted amount and exchange rate will appear here.")}</p><span className="conversion-badge"><Icon name="shield" size={16}/>{t("Курс и дата всегда под рукой", "Rate and date at a glance")}</span></>}</section></div>
      <section className="panel exchange-rates"><div className="section-heading"><div><h2>{t("Курсы к", "Rates against")} {from}</h2><p>{t("Сколько иностранной валюты можно получить за 1", "Foreign currency per 1")} {from}</p></div><div className="search-field"><Icon name="search" size={17}/><input aria-label={t("Поиск валюты", "Search currencies")} placeholder={t("Код или название…", "Code or name…")} value={filter} onChange={event => setFilter(event.target.value)}/></div></div>
        {rates.loading ? <Loading label={t("Загружаем курсы…", "Loading rates…")}/> : rates.error ? <><Alert>{rates.error}</Alert><Button variant="secondary" onClick={rates.reload}>{t("Повторить", "Retry")}</Button></> : <><div className="rates-table-wrap"><table className="rates-table"><thead><tr><th>{t("Валюта", "Currency")}</th><th>{t("За 1", "Per 1")} {from}</th><th>{t("Дата курса", "Rate date")}</th><th><span className="muted">{t("Быстрый выбор", "Quick pick")}</span></th></tr></thead><tbody>{(rates.data?.rates || []).filter(r => `${r.quote} ${currencyName(r.quote)}`.toLowerCase().includes(filter.toLowerCase())).map(r => <tr key={r.quote}><td><span className="currency-code">{r.quote}</span><span className="currency-full-name">{currencyName(r.quote)}</span></td><td className="rate-value">{rateNumber(r.rate)}</td><td>{localDate(r.date)}</td><td><button className="text-link" onClick={() => { setTo(r.quote); setResult(null); setError(''); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{t("В конвертер", "Use in converter")}</button></td></tr>)}</tbody></table>{rates.data && !rates.data.rates.some(r => `${r.quote} ${currencyName(r.quote)}`.toLowerCase().includes(filter.toLowerCase())) && <p className="rates-empty">{t("Для этого поиска курсов нет.", "No matching rates.")}</p>}</div><p className="rates-updated">{t("Получено", "Updated")} {new Intl.DateTimeFormat(t('ru-RU', 'en-US'), { dateStyle: 'short', timeStyle: 'short' }).format(new Date(rates.data?.fetchedAt || Date.now()))}</p></>}
      </section>
    </>}
    <p className="tool-source">{t("Источник:", "Source")} <a href="https://frankfurter.dev/" target="_blank" rel="noreferrer">Frankfurter</a>{t(". Справочные курсы; курс банка и комиссии могут отличаться. Долги по поездкам считаются отдельно в каждой валюте.", ". Reference rates only. Bank rates and fees may vary. Trip debts are calculated separately for each currency.")}</p>
  </div>
}
