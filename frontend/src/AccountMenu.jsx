import { t } from './language.js'
import { useEffect, useRef, useState } from 'react'
import { Avatar, Icon } from './components'

export default function AccountMenu({ profile, session, logout }) {
  const [open, setOpen] = useState(false)
  const container = useRef(null)
  const trigger = useRef(null)
  useEffect(() => {
    if (!open) return
    let pointer = null
    const down = event => { pointer = event.button === 0 && !container.current?.contains(event.target) ? event.pointerId : null }
    const outside = event => {
      if (pointer === event.pointerId && !container.current?.contains(document.elementFromPoint(event.clientX, event.clientY))) setOpen(false)
      pointer = null
    }
    const keyboard = event => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', outside, true)
    document.addEventListener('keydown', keyboard)
    container.current?.querySelector('[role="menuitem"]')?.focus()
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('pointerup', outside, true); document.removeEventListener('keydown', keyboard) }
  }, [open])
  return <div className="account-menu" ref={container}>
    <button className="topbar-account" type="button" ref={trigger} aria-haspopup="menu" aria-expanded={open} aria-label={t("Меню аккаунта", "Account menu")} onClick={() => setOpen(value => !value)} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); setOpen(true) } }}>
      <span>{profile?.name || t(`Аккаунт #${session.userId}`, `Account #${session.userId}`)}</span><Avatar small name={profile?.name}/><Icon name="chevron" size={14}/>
    </button>
    {open && <div className="account-dropdown" role="menu" aria-label={t("Действия аккаунта", "Account actions")} onKeyDown={event => {
      const items = [...event.currentTarget.querySelectorAll('[role="menuitem"]')]
      const index = items.indexOf(document.activeElement)
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); items[(index + (event.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus() }
    }}><div className="account-dropdown-heading"><strong>{profile?.name || t("Мой аккаунт", "My account")}</strong><small>ID {session.userId}</small></div><a role="menuitem" href="#/settings" onClick={() => setOpen(false)}><Icon name="settings" size={18}/>{t("Настройки профиля", "Profile settings")}</a><button role="menuitem" type="button" onClick={() => { setOpen(false); logout() }}><Icon name="logout" size={18}/>{t("Выйти из аккаунта", "Sign out")}</button></div>}
  </div>
}
