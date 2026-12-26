import { getSql } from '@/db/client'
import { hashPassword } from '@/lib/auth/passwords'
import { insertUser } from '@/lib/auth/users-store'
import { signupSchema } from '@/lib/auth/validation'
import { getConfig } from '@/lib/config'

// Creates one ADMIN_EMAILS account. Self-service signup refuses those addresses, so this is
// the only way to create an admin. The password comes from EVENTLOG_ADMIN_PASSWORD, not argv,
// so it stays out of shell history. Usage: npm run admin:create -- <email> <display name>
async function main(): Promise<void> {
  const [email = '', displayName = ''] = process.argv.slice(2)
  try {
    const parsed = signupSchema.safeParse({
      email,
      displayName,
      password: process.env.EVENTLOG_ADMIN_PASSWORD ?? '',
    })
    if (!parsed.success) {
      throw new Error(parsed.error.issues.map((issue) => issue.message).join('\n'))
    }
    if (!getConfig().ADMIN_EMAILS.includes(parsed.data.email)) {
      throw new Error('The email must be listed in ADMIN_EMAILS.')
    }
    const user = await insertUser({
      email: parsed.data.email,
      passwordHash: await hashPassword(parsed.data.password),
      displayName: parsed.data.displayName,
    })
    console.log(`Created admin account ${user.email}.`)
  } finally {
    await getSql().end()
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exitCode = 1
})
