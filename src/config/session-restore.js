/**
 * Re-validate a saved project login on page load.
 *
 * Distinguishes "credentials rejected" (clear the saved session) from transient
 * failures such as a network error (keep it, so a reload can retry) — a flaky
 * request must not sign the user out of every page.
 */

/**
 * @typedef {{ status: 'ok', login: any }
 *   | { status: 'invalid' }
 *   | { status: 'superadmin' }
 *   | { status: 'error', error: unknown }} RestoreResult
 */

/**
 * @param {{ email: string, password: string } | null} saved
 * @param {(creds: { email: string, password: string }) => Promise<any>} authenticate
 *   `authenticateNavmeAccount` — resolves null for rejected credentials, throws on
 *   transport/server errors.
 * @returns {Promise<RestoreResult>}
 */
export async function revalidateSavedLogin(saved, authenticate) {
  if (!saved?.email || !saved?.password) return { status: 'invalid' };
  let auth;
  try {
    auth = await authenticate({ email: saved.email, password: saved.password });
  } catch (error) {
    return { status: 'error', error };
  }
  if (!auth) return { status: 'invalid' };
  if (auth.isSuperadmin || auth.role === 'superadmin') return { status: 'superadmin' };
  if (!auth.poiType || !auth.mapCode) return { status: 'invalid' };
  return { status: 'ok', login: auth };
}

/** Marks an error as a definitive credential rejection (vs. a transient failure). */
export class AuthRejectedError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'AuthRejectedError';
  }
}
