import { z } from 'zod'

export const signupSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email({ error: 'Enter a valid email address.' })),
  password: z
    .string()
    .min(10, { error: 'Password must be at least 10 characters.' })
    .max(256, { error: 'Password must be 256 characters or fewer.' }),
  displayName: z
    .string()
    .trim()
    .min(1, { error: 'Display name is required.' })
    .max(40, { error: 'Display name must be 40 characters or fewer.' }),
})

// Login does not explain which part failed, so the caller shows one generic message.
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().min(1).max(256),
})
