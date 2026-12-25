/**
 * Whether a signed-in visitor on /login should be sent on to the app. When the page was reached
 * with an error (for example ?error=inactive because the account was deactivated), they must stay
 * on /login to see it; otherwise /dashboard and /login would redirect to each other forever.
 */
export function shouldLeaveLogin(hasSession: boolean, path: string, search: URLSearchParams): boolean {
  return hasSession && path === "/login" && !search.has("error");
}
