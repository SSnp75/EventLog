import {
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
  type ScryptOptions,
} from 'node:crypto'

function scrypt(password: string, salt: Buffer, keyLength: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error)
      else resolve(key)
    })
  })
}

const N = 16384
const R = 8
const P = 1
const KEY_LENGTH = 64
const SALT_LENGTH = 16

// Stored format: scrypt$N$r$p$saltBase64$hashBase64
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH)
  const key = await scrypt(password, salt, KEY_LENGTH, { N, r: R, p: P })
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`
}

// Returns false for a malformed stored value instead of throwing.
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false
  }
  const [, nText, rText, pText, saltBase64, hashBase64] = parts
  if (![nText, rText, pText].every((value) => /^[1-9]\d*$/.test(value))) {
    return false
  }
  const salt = Buffer.from(saltBase64, 'base64')
  const expected = Buffer.from(hashBase64, 'base64')
  if (salt.length === 0 || expected.length === 0) {
    return false
  }
  try {
    const actual = await scrypt(password, salt, expected.length, {
      N: Number(nText),
      r: Number(rText),
      p: Number(pText),
    })
    return timingSafeEqual(actual, expected)
  } catch {
    // Node rejects scrypt parameters that exceed its memory limit.
    return false
  }
}
