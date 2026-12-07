// Google Identity Services token client. The access token lives in memory only:
// never localStorage, never IndexedDB. Closing the app forgets it.

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GIS_SRC = 'https://accounts.google.com/gsi/client'

export const CLIENT_ID: string = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''

interface TokenResponse {
  access_token?: string
  expires_in?: number
  scope?: string
  error?: string
}
interface TokenClient {
  requestAccessToken(o?: { prompt?: string }): void
  callback: (r: TokenResponse) => void
  error_callback?: (e: { type: string }) => void
}
interface GoogleOAuth2 {
  initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { type: string }) => void }): TokenClient
  revoke(token: string, done?: () => void): void
  hasGrantedAllScopes(r: TokenResponse, ...scopes: string[]): boolean
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth2 } }
  }
}

let token: { value: string; expiresAt: number } | null = null
let client: TokenClient | null = null
let loading: Promise<void> | null = null

function loadGis(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve()
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GIS_SRC
    s.async = true
    s.onload = () => resolve()
    s.onerror = () => {
      loading = null
      reject(new Error('Could not load Google sign-in (offline?)'))
    }
    document.head.appendChild(s)
  })
  return loading
}

export const hasValidToken = () => !!token && token.expiresAt - Date.now() > 60_000

/**
 * Gets an access token. `interactive` must be true only when called from a tap (browsers block
 * the Google popup otherwise). With consent already given, the popup opens and closes by itself.
 */
export async function getAccessToken(interactive: boolean, firstTime = false): Promise<string> {
  if (hasValidToken()) return token!.value
  if (!interactive) throw new NeedsSignIn()
  if (!CLIENT_ID) throw new Error('This build has no Google client ID configured')
  await loadGis()
  return new Promise((resolve, reject) => {
    const onToken = (r: TokenResponse) => {
      if (r.error || !r.access_token) return reject(new Error(r.error ?? 'Google sign-in was cancelled'))
      if (!window.google!.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return reject(new Error('Drive access was not granted'))
      token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 }
      resolve(token.value)
    }
    const onError = (e: { type: string }) => reject(new Error(e.type === 'popup_closed' ? 'Sign-in window was closed' : `Sign-in failed (${e.type})`))
    client ??= window.google!.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPE, callback: onToken, error_callback: onError })
    client.callback = onToken
    client.error_callback = onError
    client.requestAccessToken({ prompt: firstTime ? 'consent' : '' })
  })
}

/** Token for API calls made outside a tap: valid token or NeedsSignIn. */
export const currentToken = () => getAccessToken(false)

export function forgetToken() {
  token = null
}

export async function signOut() {
  if (token && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(token.value)
  token = null
}

export class NeedsSignIn extends Error {
  constructor() {
    super('Tap to reconnect Google')
  }
}
