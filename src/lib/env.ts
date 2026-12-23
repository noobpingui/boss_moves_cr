import { z } from 'zod'

// Every environment variable the app needs, and what a valid value looks like.
// When a new variable is introduced, it is declared here first.
const envSchema = z.object({
  // Safe to expose: the NEXT_PUBLIC_ prefix means it ends up in the browser bundle.
  NEXT_PUBLIC_SITE_NAME: z.string().min(1),

  // Deliberately no default: a missing APP_ENV must fail loudly, not silently
  // fall back to "development" (which could hide a misconfigured production server).
  APP_ENV: z.enum(['development', 'test', 'production']),
})

const parsed = envSchema.safeParse(process.env)

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => {
      const name = issue.path.join('.')
      // Zod reports "missing" and "invalid" with the same message, so we tell them apart ourselves.
      const problem =
        process.env[name] === undefined ? 'is missing' : `is invalid (${issue.message})`
      return `  - ${name} ${problem}`
    })
    .join('\n')

  // Throwing (instead of process.exit) works in every Next.js runtime and shows
  // the message in both the terminal and the browser error overlay.
  throw new Error(`Invalid or missing environment variables:\n${details}`)
}

export const env = parsed.data
