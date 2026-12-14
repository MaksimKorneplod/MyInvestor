export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function messageOf(body, status) {
  if (!body) return `Сервер ответил ${status}`
  if (typeof body.error === 'string') return body.message || body.error
  if (body.error && typeof body.error === 'object') return body.error.message || body.error.code || `Сервер ответил ${status}`
  return `Сервер ответил ${status}`
}

export async function api(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers.Authorization = `Bearer ${token}`
  let response, text
  try {
    response = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    text = await response.text()
  } catch {
    throw new ApiError(0, 'Нет соединения с сервером')
  }
  let parsed = null
  if (text) {
    try { parsed = JSON.parse(text) } catch { parsed = { error: text } }
  }
  if (!response.ok) throw new ApiError(response.status, messageOf(parsed, response.status))
  return parsed
}

export const SHARES = { engine: 'stock', market: 'shares', board: 'TQBR' }

export function registerSchool(login, email, password) {
  return api('/api/v1/schools/register', { method: 'POST', body: { login, email, password } })
}

export function loginSchool(email, password) {
  return api('/api/v1/schools/login', { method: 'POST', body: { email, password } })
}

export function loginStudent(email, password) {
  return api('/api/v1/student/login', { method: 'POST', body: { email, password } })
}

export function logout(token) {
  return api('/api/v1/logout', { method: 'POST', token })
}

export function schoolStudents({ q = '', limit = 50, offset = 0 } = {}, token) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (q) params.set('q', q)
  return api(`/api/v1/schools/students?${params}`, { token })
}

export function schoolStudent(studentId, token) {
  return api(`/api/v1/schools/students/${encodeURIComponent(studentId)}`, { token })
}

export function updateSchoolStudentAccess(studentId, update, token) {
  return api(`/api/v1/schools/students/${encodeURIComponent(studentId)}/access`, {
    method: 'PATCH',
    body: update,
    token,
  })
}

export async function schoolStudentReport({ q = '', limit = 5000, offset = 0 } = {}, token) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (q) params.set('q', q)
  const headers = { Accept: 'text/csv' }
  if (token) headers.Authorization = `Bearer ${token}`
  let response
  try {
    response = await fetch(`/api/v1/schools/reports/students.csv?${params}`, { headers })
  } catch {
    throw new ApiError(0, 'Нет соединения с сервером')
  }
  if (!response.ok) {
    const text = await response.text()
    let parsed = null
    try { parsed = JSON.parse(text) } catch { parsed = { error: text } }
    throw new ApiError(response.status, messageOf(parsed, response.status))
  }
  return {
    blob: await response.blob(),
    total: Number(response.headers.get('X-Total-Count')) || 0,
    nextOffset: response.headers.has('X-Next-Offset') ? Number(response.headers.get('X-Next-Offset')) : null,
  }
}

export function instruments({ q = '', limit = 50, offset = 0 } = {}) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  if (q) params.set('q', q)
  return api(`/api/v1/instruments?${params}`)
}

export function quoteBatch(tickers) {
  const normalized = Array.from(new Set(tickers.map(ticker => String(ticker).trim().toUpperCase()).filter(Boolean)))
  return api('/api/v1/quotes:batch', { method: 'POST', body: { ...SHARES, tickers: normalized } })
}

export function oneQuote(ticker) {
  const normalized = String(ticker).trim().toUpperCase()
  const q = new URLSearchParams({ board: SHARES.board })
  return api(`/api/v1/quotes/${SHARES.engine}/${SHARES.market}/${encodeURIComponent(normalized)}?${q}`)
}

export function history(ticker, period) {
  const q = new URLSearchParams({ period })
  return api(`/api/v1/instruments/${encodeURIComponent(String(ticker).trim().toUpperCase())}/history?${q}`)
}

export function news(limit = 30, offset = 0) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return api(`/api/v1/news?${params}`)
}

export function studentHome(token) {
  return api('/api/v1/home', { token })
}

export function studentPortfolio(token) {
  return api('/api/v1/student/portfolio', { token })
}

export function studentFavorites(token) {
  return api('/api/v1/student/favorites', { token })
}

export function updateStudentFavorite(ticker, favorite, token) {
  return api(`/api/v1/student/favorites/${encodeURIComponent(ticker)}`, { method: favorite ? 'PUT' : 'DELETE', token })
}

export function submitTrade(side, isin, quantity, token) {
  return api(`/api/v1/student/trades/${side}`, { method: 'POST', body: { isin, quantity }, token })
}

export function createSchoolStudent(student, token) {
  return api('/api/v1/schools/students', { method: 'POST', body: student, token })
}

export function studentRating({ limit, offset }, token) {
  const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
  return api(`/api/v1/rating?${params}`, { token })
}
