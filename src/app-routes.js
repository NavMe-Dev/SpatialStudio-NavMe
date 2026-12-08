/**
 * Lightweight path routing for Vite SPA (Render rewrites all paths to index.html).
 */

export const WORKSPACE_PATH = '/?workspace';
export const ACCESS_MANAGEMENT_PATH = '/access?view=rbac';
export const ADMIN_PROJECT_SELECTION_KEY = 'navme_admin_project_selection';

export function projectEditorPath(projectName) {
  const name = String(projectName ?? '').trim();
  return name ? `/project/${encodeURIComponent(name)}` : '/';
}

export function getAppRoute() {
  const path = (window.location.pathname || '/').replace(/\/$/, '') || '/';
  if (path === '/') {
    const rbac = new URLSearchParams(window.location.search).get('rbac');
    if (rbac === 'manage') return 'rbac-management';
    if (rbac === 'invite') return 'rbac-invitation';
  }
  if (path === '/' && new URLSearchParams(window.location.search).has('workspace')) return 'workspace';
  if (path === '/demo') return 'local-demo';
  if (/^\/project\/[^/]+$/.test(path)) return 'editor';
  if (path === '/media' || path.endsWith('/media') || path === '/ar-media' || path.endsWith('/ar-media')) {
    return 'media-admin';
  }
  if (path === '/access' || path.endsWith('/access')) {
    return 'access-control';
  }
  if (path === '/analytics' || path.endsWith('/analytics')) {
    return 'user-analytics';
  }
  if (path === '/wayfinding' || path.endsWith('/wayfinding')) {
    return 'wayfinding';
  }
  if (/^\/c\/[a-zA-Z0-9_-]+$/.test(path) || /\/c\/[a-zA-Z0-9_-]+$/.test(path)) {
    return 'credential';
  }
  return 'editor';
}

/** @returns {string | null} */
export function getCredentialPublicIdFromPath() {
  const path = (window.location.pathname || '/').replace(/\/$/, '') || '/';
  const match = path.match(/\/c\/([a-zA-Z0-9_-]+)$/);
  return match?.[1] ? String(match[1]).toLowerCase() : null;
}
