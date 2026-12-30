import { t } from './language.js'
export const passwordHint = () => t("Минимум 10 символов: строчная и прописная буквы, цифра и спецсимвол.", "At least 10 characters with uppercase and lowercase letters, a digit and a special character.")

export function passwordError(password) {
  if ([...password].length < 10 || new TextEncoder().encode(password).length > 72
    || !/\p{Ll}/u.test(password) || !/\p{Lu}/u.test(password) || !/\p{Nd}/u.test(password)
    || !/[^\p{L}\p{N}\s]/u.test(password)) return t(`${passwordHint()} Не больше 72 байт UTF-8.`, `${passwordHint()} Maximum 72 UTF-8 bytes.`)
  const letters = password.toLowerCase().replace(/[^a-zа-яё]/g, '')
  if (['password','qwerty','qwertyuiop','admin','administrator','welcome','letmein','iloveyou','travelapp','пароль'].includes(letters)) {
    return t("Это слишком распространённый пароль. Выберите менее очевидный.", "This password is too common. Choose a less obvious one.")
  }
  return ''
}
