import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
export const root = fileURLToPath(new URL('../', import.meta.url))

export function options() {
  const file = resolve(root, '.env')
  if (existsSync(file)) process.loadEnvFile(file)
  const env = process.env
  const address = env.GOAT_PUBLIC_URL ? new URL(env.GOAT_PUBLIC_URL) : null
  if (address && (address.protocol !== 'https:' || address.href !== address.origin + '/'))
    throw Error('GOAT_PUBLIC_URL must be an HTTPS origin with no path or query')
  const origin = address?.origin || ''
  const prize = (env.GOAT_PRIZE || '').trim()
  const challenge = {
    id: env.GOAT_CONTEST || (prize ? 'opening' : 'practice'),
    level: Number(env.GOAT_SHIFT || 1),
    goal: Number(env.GOAT_TARGET || 600),
    prize,
  }
  const facebook = {
    enabled: env.GOAT_FACEBOOK === 'on', page: env.FACEBOOK_PAGE_ID,
    token: env.FACEBOOK_PAGE_ACCESS_TOKEN, version: env.FACEBOOK_VERSION || 'v27.0',
  }
  if (facebook.enabled && (!origin || !prize || !/^\d+$/.test(facebook.page || '') ||
      !facebook.token || !/^v\d+\.\d+$/.test(facebook.version))) {
    throw Error('Page posting needs the public game URL, prize, Page ID, API version and Page access token.')
  }
  return {
    directory: resolve(root, env.GOAT_DATA || '.data'), key: env.GOAT_KEY,
    host: env.HOST || '127.0.0.1', port: Number(env.PORT || 4317),
    challenge, origin, facebook,
  }
}
