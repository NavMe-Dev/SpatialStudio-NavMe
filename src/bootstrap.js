import './styles/global.css';
import './styles/enterprise-theme.css';
import './styles/glass-theme.css';
import './styles/media.css';
import './styles/glass-animations.css';
import './styles/spatial-decor.css';
import './styles/product-tour.css';
import './styles/floors.css';
import './styles/minimal-theme.css';
import './styles/meniscus-sidebar.css';
import { ACCESS_MANAGEMENT_PATH, getAppRoute } from './app-routes.js';
import { hasSuperadminSession } from './config/superadmin.js';
import { initTheme } from './config/theme.js';
import { initButtonRipples } from './ui/button-ripple.js';

const pages = {
  'local-demo': () => import('./ui/local-demo-workspace.js').then((page) => page.initLocalDemoPage),
  workspace: () => import('./ui/workspace-page.js').then((page) => page.initWorkspacePage),
  'rbac-invitation': () => import('./ui/rbac-management.js').then((page) => page.initRbacInvitation),
  'media-admin': () => import('./ui/media-admin-page.js').then((page) => page.initMediaAdminPage),
  'access-control': () => import('./ui/access-control-page.js').then((page) => page.initAccessControlPage),
  'user-analytics': () => import('./ui/user-analytics-page.js').then((page) => page.initUserAnalyticsPage),
  wayfinding: () => import('./ui/wayfinding-page.js').then((page) => page.initWayfindingPage),
  credential: () => import('./ui/credential-page.js').then((page) => page.initCredentialPage),
  editor: () => import('./main.js').then((page) => page.bootEditor),
};

async function openPage() {
  const app = document.getElementById('app');
  initTheme();
  initButtonRipples(app);

  const route = getAppRoute();
  if (route === 'workspace' && hasSuperadminSession()) {
    window.location.replace('/access');
    return;
  }
  if (route === 'rbac-management') {
    window.location.replace(ACCESS_MANAGEMENT_PATH);
    return;
  }

  const initialize = await pages[route]();
  const initialized = initialize(app);
  document.getElementById('app-startup')?.remove();
  await initialized;
}

void openPage().catch((error) => {
  console.error(error);
  window.dispatchEvent(new ErrorEvent('error', { error }));
});
