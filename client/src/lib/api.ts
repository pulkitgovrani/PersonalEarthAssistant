export async function apiJson<T>(
  path: string,
  getToken: () => Promise<string>,
  init?: RequestInit,
): Promise<T> {
  const token = await getToken()
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string>),
    Authorization: `Bearer ${token}`,
  }
  if (init?.body != null) headers['Content-Type'] = 'application/json'

  const res = await fetch(path, {
    ...init,
    headers,
  })
  const text = await res.text()
  const body = text ? (JSON.parse(text) as unknown) : null
  if (!res.ok) {
    const err = body as { error?: string; detail?: string } | null
    throw new Error(err?.detail ?? err?.error ?? res.statusText)
  }
  return body as T
}
