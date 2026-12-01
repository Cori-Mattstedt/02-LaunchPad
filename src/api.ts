/** Read useful API errors even when a proxy returns text or HTML. */
export async function api<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let data: unknown
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    if (response.ok) throw new Error(`API returned invalid JSON (HTTP ${response.status}).`)
  }
  if (!response.ok) {
    let detail = data
    while (detail && typeof detail === 'object' && 'detail' in detail) detail = detail.detail
    const message =
      typeof detail === 'string'
        ? detail
        : text && !text.trim().startsWith('<')
          ? text.slice(0, 300)
          : 'Check the API server and try again.'
    throw new Error(`HTTP ${response.status}: ${message}`)
  }
  return data as T
}
