// Maps each form field to its first validation message. Issues without a string field name are skipped.
export function fieldErrorsFrom(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const issue of issues) {
    const field = issue.path[0]
    if (typeof field === 'string' && !Object.hasOwn(errors, field)) {
      errors[field] = issue.message
    }
  }
  return errors
}
