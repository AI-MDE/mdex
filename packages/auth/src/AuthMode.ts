/**
 * How an application authenticates (AUTH_MODE):
 *   - `none`: no login; the caller names its role (an early prototype's role picker). Never security.
 *   - `local`: users log in with email and password, and carry a signed session.
 */
export const AuthMode = {
  None: "none",
  Local: "local",
} as const;

export type AuthModeValue = (typeof AuthMode)[keyof typeof AuthMode];
