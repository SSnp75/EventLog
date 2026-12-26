import type { User } from './types'

export class AuthRequiredError extends Error {
  constructor() {
    super('Log in to continue.')
    this.name = 'AuthRequiredError'
  }
}

export class ForbiddenError extends Error {
  constructor() {
    super('You do not have permission to do that.')
    this.name = 'ForbiddenError'
  }
}

export function requireUser(actor: User | null): User {
  if (!actor) {
    throw new AuthRequiredError()
  }
  return actor
}

// Admin is the lowercased email appearing in the ADMIN_EMAILS list. Matching ignores case.
export function requireAdmin(actor: User | null, adminEmails: readonly string[]): User {
  const user = requireUser(actor)
  const admins = adminEmails.map((email) => email.toLowerCase())
  if (!admins.includes(user.email.toLowerCase())) {
    throw new ForbiddenError()
  }
  return user
}
