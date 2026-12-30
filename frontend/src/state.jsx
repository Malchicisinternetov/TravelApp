import { createContext, useContext, useEffect, useRef, useState } from 'react'

export const AppContext = createContext(null)
export function useApp() { return useContext(AppContext) }
export function useParticipantNames(ids) {
  const { api, rememberUsers } = useApp()
  const key = [...new Set(ids)].sort((a,b) => a-b).join(',')
  useEffect(() => {
    if (!key) return
    let active = true
    api.userSummaries(key.split(',').map(Number)).then(users => { if (active) rememberUsers(users) }).catch(() => {})
    return () => { active = false }
  }, [api, key, rememberUsers])
}
export function useRemote(load, dependencies, interval = 0) {
  const [state, setState] = useState({ data: null, loading: true, error: '' })
  const [version, setVersion] = useState(0)
  const generation = useRef(0)
  useEffect(() => {
    let active = true
    let busy = false
    async function refresh(initial = false) {
      if (busy || (!initial && document.hidden)) return
      busy = true
      const token = ++generation.current
      try {
        const data = await load()
        if (active && token === generation.current) setState(old =>
          !old.error && !old.loading && JSON.stringify(old.data) === JSON.stringify(data)
            ? old : { data, loading: false, error: '' })
      } catch (error) {
        if (active && token === generation.current) setState(old =>
          !initial && old.data && ![403, 404].includes(error.status)
            ? old : { data: null, loading: false, error: error.message })
      } finally { busy = false }
    }
    setState({ data: null, loading: true, error: '' })
    refresh(true)
    const resume = () => refresh()
    const timer = interval && setInterval(resume, interval)
    if (interval) document.addEventListener('visibilitychange', resume)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [...dependencies, version, interval])
  return { ...state, reload: () => setVersion(v => v + 1), setData: data => {
    generation.current++
    setState({ data, loading: false, error: '' })
  } }
}
