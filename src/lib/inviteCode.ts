const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export const INVITE_TTL_DAYS = 7

export function generateInviteCode() {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  let code = ''
  for (const b of bytes) code += CHARS[b % CHARS.length]
  return code
}

export function inviteExpiryISO(days: number = INVITE_TTL_DAYS) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString()
}
