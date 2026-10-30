export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response
  try { response = await fetch('/api'+path, init) }
  catch { throw new Error('Cannot reach the backend. Start the Python server and try again.') }
  if (!response.ok) {
    const data = await response.json().catch(()=>null)
    throw new Error(typeof data?.detail === 'string' ? data.detail : `Request failed (${response.status}). Check the input values and try again.`)
  }
  return response.json()
}
export const json = (body: unknown, method='POST'): RequestInit => ({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
