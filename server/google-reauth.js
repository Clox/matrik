export function googleReauthResult(login, account, identity, now = Date.now()) {
  if (!account || account.id !== login.reauthAccountId || account.googleSub !== login.reauthGoogleSub)
    return "session_changed";
  if (identity.sub !== account.googleSub) return "wrong_account";
  if (identity.nonce !== login.nonce) return "failed";
  if (!Number.isFinite(identity.authTime) || identity.authTime < login.startedAt - 30_000 ||
    identity.authTime > now + 30_000 || now - identity.authTime > 5 * 60_000)
    return "not_fresh";
  return "success";
}
