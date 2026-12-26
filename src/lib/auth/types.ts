// The signed-in user as the app sees it. Never includes the password hash.
export type User = {
  id: string
  email: string
  displayName: string
}
