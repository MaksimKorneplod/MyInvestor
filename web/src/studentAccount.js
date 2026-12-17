import { useCallback, useEffect, useRef, useState } from 'react'
import { studentFavorites, studentHome, studentPortfolio, submitTrade, updateStudentFavorite } from './api'

function errorText(error) {
  return error?.message || 'Не удалось получить данные'
}

export function useStudentAccount(token, onExpired, autoRefresh) {
  const [portfolio, setPortfolio] = useState(null)
  // Observe total portfolio value during this session; historical valuations are not provided.
  const [observations, setObservations] = useState([])
  const [home, setHome] = useState(null)
  const [favorites, setFavorites] = useState(null)
  const [errors, setErrors] = useState({})
  const [trading, setTrading] = useState(false)
  const [savingFavorite, setSavingFavorite] = useState(false)
  const portfolioRequest = useRef(0)
  const homeRequest = useRef(0)
  const tradeLock = useRef(false)
  const favoriteLock = useRef(false)
  const active = useRef(false)

  const showError = useCallback((key, error) => {
    if (error.status === 401) onExpired()
    else setErrors(value => ({ ...value, [key]: errorText(error) }))
  }, [onExpired])

  const refreshPortfolio = useCallback(async () => {
    const request = ++portfolioRequest.current
    try {
      const result = await studentPortfolio(token)
      if (!active.current || request !== portfolioRequest.current) return false
      setPortfolio(result)
      const time = Date.now()
      setObservations(previous => result.total_value == null ? [] : [
        ...previous.filter(p => p.time < time).slice(-719), { time, value: Number(result.total_value) },
      ])
      setErrors(value => ({ ...value, portfolio: '' }))
      return true
    } catch (error) {
      if (active.current && request === portfolioRequest.current) showError('portfolio', error)
      return false
    }
  }, [token, showError])

  const refreshHome = useCallback(async () => {
    const request = ++homeRequest.current
    try {
      const result = await studentHome(token)
      if (!active.current || request !== homeRequest.current) return
      setHome(result)
      setErrors(value => ({ ...value, home: '' }))
      if (result.favorites != null) {
        setFavorites(result.favorites)
        return
      }
    } catch (error) {
      if (!active.current || request !== homeRequest.current) return
      showError('home', error)
      if (error.status === 401) return
    }

    try {
      const result = await studentFavorites(token)
      if (active.current && request === homeRequest.current) setFavorites(result.tickers)
    } catch (error) {
      if (active.current && request === homeRequest.current) showError('home', error)
    }
  }, [token, showError])

  const refresh = useCallback(() => {
    if (!tradeLock.current && !favoriteLock.current) return Promise.all([refreshHome(), refreshPortfolio()])
  }, [refreshHome, refreshPortfolio])

  useEffect(() => {
    if (!token) return undefined
    active.current = true
    refresh()
    return () => {
      active.current = false
      portfolioRequest.current++
      homeRequest.current++
    }
  }, [token, refresh])

  useEffect(() => {
    if (!token || !autoRefresh) return undefined
    const id = setInterval(() => {
      if (!document.hidden && !tradeLock.current && !favoriteLock.current) refresh()
    }, 45000)
    return () => clearInterval(id)
  }, [token, autoRefresh, refresh])

  async function toggleFavorite(ticker) {
    if (!favorites || favoriteLock.current) return
    const adding = !favorites.includes(ticker)
    favoriteLock.current = true
    homeRequest.current++
    setSavingFavorite(true)
    setErrors(value => ({ ...value, favorites: '' }))
    try {
      await updateStudentFavorite(ticker, adding, token)
      if (!active.current) return
      setFavorites(current => adding ? [...new Set([...current, ticker])].sort() : current.filter(item => item !== ticker))
      await refreshHome()
    } catch (error) {
      if (!active.current) return
      showError('favorites', error)
      if (error.status !== 401) await refreshHome()
    } finally {
      favoriteLock.current = false
      if (active.current) setSavingFavorite(false)
    }
  }

  async function trade(side, isin, quantity) {
    if (tradeLock.current || !isin || !Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) return null
    tradeLock.current = true
    portfolioRequest.current++
    setTrading(true)
    try {
      const result = await submitTrade(side, isin, quantity, token)
      if (!active.current) return null
      await refreshPortfolio()
      return result
    } catch (error) {
      if (!active.current) return null
      if (error.status === 401) onExpired()
      if (!error.status || error.status >= 500) await refreshPortfolio()
      throw error
    } finally {
      tradeLock.current = false
      if (active.current) setTrading(false)
    }
  }

  return { portfolio, observations, home, favorites, errors, trading, savingFavorite, refresh, toggleFavorite, trade }
}
