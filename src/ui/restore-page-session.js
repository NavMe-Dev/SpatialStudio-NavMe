/**
 * Restore the saved project login on standalone pages (/wayfinding, /analytics,
 * /media) — the same account check the editor uses (`authenticateNavmeAccount`,
 * which falls back to legacy `navme_logins`), so RBAC-only accounts restore too.
 *
 * Only a rejected login clears the saved session. A transient failure (network,
 * 5xx) keeps it so a reload can retry, instead of signing the user out of every
 * page that shares it.
 */

import { t } from '../config/i18n.js';
import { authenticateNavmeAccount } from '../services/supabase.js';
import { setPoiSession } from '../config/poi-session.js';
import { getProjectSession, clearProjectSession } from '../config/project-session.js';
import { revalidateSavedLogin } from '../config/session-restore.js';

/**
 * @param {{
 *   formUI: { hide(): void, show(): void, enable(): void, disable(): void, setError(msg: string): void },
 *   onRestored: () => Promise<void> | void,
 * }} opts
 */
export async function restorePageSession({ formUI, onRestored }) {
  const saved = getProjectSession();
  if (!saved) return;
  formUI.hide();
  formUI.disable();

  const result = await revalidateSavedLogin(saved, authenticateNavmeAccount);
  if (result.status === 'ok') {
    setPoiSession({
      poiType: result.login.poiType,
      mapCode: result.login.mapCode,
      organizationId: result.login.organizationId,
    });
    formUI.hide();
    try {
      await onRestored();
    } catch (err) {
      // A page-load failure is not an auth failure — stay signed in.
      console.error('[session] page load failed after restore:', err);
    }
    return;
  }

  if (result.status === 'invalid') clearProjectSession();
  formUI.enable();
  formUI.show();
  if (result.status === 'error') {
    console.error('[session] restore failed:', result.error);
    formUI.setError(t('session.restoreTemporarilyFailed'));
  }
}
