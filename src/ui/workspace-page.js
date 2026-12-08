import { ACCESS_MANAGEMENT_PATH, projectEditorPath, WORKSPACE_PATH } from '../app-routes.js';
import { clearAuthSession, getAuthSession } from '../config/auth-session.js';
import { getProjectSession } from '../config/project-session.js';
import { getSuperadminSession, clearSuperadminSession } from '../config/superadmin.js';
import { bindThemeToggle } from '../config/theme.js';
import { clearLocalDemoSession } from '../config/demo-logins.js';
import {
  adminListProjectMembers,
  authenticateLoginNavme,
  authenticateNavmeAccount,
  fetchProjectEnvironment,
  fetchProjectLogins,
  listRbacProjects,
} from '../services/supabase.js';
import { fetchVisibleUserLogs } from '../services/user-logs.js';
import { iconAdd, iconEditor3d, iconLogs, iconSearch, iconSun, iconUsers, iconZoneBlock } from './icons.js';
import '../styles/local-demo-workspace.css';
import '../styles/workspace-page.css';

const ENVIRONMENTS = [
  ['production', 'Production', 'production'],
  ['testing', 'Development', 'development'],
  ['poc', 'POC', 'poc'],
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

function normalizeProject(row) {
  return { name: String(row.poi_type ?? '').trim(), mapCode: row.map_code, environment: row.environment };
}

async function loadWorkspace() {
  const admin = getSuperadminSession();
  if (admin) {
    const projects = (await fetchProjectLogins(admin)).map(normalizeProject).filter((project) => project.name);
    return { admin: true, role: 'Super Admin', email: admin.email, projects };
  }

  const savedAccount = getAuthSession();
  const credentials = savedAccount ?? getProjectSession();
  if (!credentials) return null;

  const assignments = await listRbacProjects(credentials).catch((error) => {
    // Legacy-only logins may have no account row in deployments during the transition.
    if (!savedAccount && error.status === 401) return null;
    throw error;
  });
  if (Array.isArray(assignments)) {
    const current = savedAccount ? await authenticateNavmeAccount(credentials).catch(() => null) : null;
    return {
      admin: false, role: 'Project User', email: credentials.email,
      projects: assignments.map((row) => ({
        name: row.poi_type, environment: row.environment_code, role: row.role_code,
        canOpen: Boolean(row.permissions?.includes('PROJECT_EDIT') && (['admin', 'developer'].includes(row.role_code)
          || current?.poiType?.trim().toLowerCase() === row.poi_type.trim().toLowerCase())),
      })),
    };
  }

  const account = savedAccount ? await authenticateNavmeAccount(credentials) : null;
  const project = savedAccount ? account : await authenticateLoginNavme(credentials);
  if (!project?.poiType || project.isSuperadmin) return null;

  const environment = await fetchProjectEnvironment(project.poiType, credentials);
  return {
    admin: false,
    role: project.role === 'project_admin' ? 'Project Admin' : project.role === 'sub_admin' ? 'Sub Admin' : 'Project User',
    email: account?.email || credentials.email,
    projects: [{ name: project.poiType, mapCode: project.mapCode, environment, role: project.role }],
  };
}

function renderProjects(target, projects, isAdmin, layout) {
  if (!projects.length) {
    target.innerHTML = '<p class="workspace-live-empty">No projects match this view.</p>';
    return;
  }
  const items = projects.map((project) => {
    const environment = ENVIRONMENTS.find(([value]) => value === project.environment);
    const role = ({ admin: 'Project Admin', project_admin: 'Project Admin', sub_admin: 'Sub Admin',
      legacy_sub_admin: 'Sub Admin', developer: 'Developer', project_manager: 'Project Manager', viewer: 'Viewer' })[project.role]
      || project.role?.replaceAll('_', ' ');
    const href = isAdmin ? '/access?project=' + encodeURIComponent(project.name) : projectEditorPath(project.name);
    const action = project.canOpen === false ? '<span class="workspace-project-view-access">View access</span>'
      : `<a class="workspace-project-open" href="${escapeHtml(href)}">${iconEditor3d()} ${isAdmin ? 'Manage Project' : 'Open Project'}</a>`;
    return { project, environment, role, action };
  });
  if (layout === 'grid') {
    target.innerHTML = `<div class="workspace-project-grid">${items.map(({ project, environment, role, action }) => `
      <article class="workspace-project-card" data-tone="${environment?.[2] || ''}">
        <div class="workspace-project-cover" aria-hidden="true"></div>
        <div class="workspace-project-heading"><h3>${escapeHtml(project.name)}</h3>
          <span class="workspace-project-badge">${escapeHtml(environment?.[1] || 'Unavailable')}</span></div>
        <p>${escapeHtml(isAdmin ? project.mapCode : role) || 'Project access'}</p>
        ${action}
      </article>`).join('')}</div>`;
    return;
  }
  target.innerHTML = `<div class="workspace-table-scroll"><table class="workspace-table">
    <thead><tr><th scope="col">Project</th><th scope="col">Environment</th><th scope="col">${isAdmin ? 'Map code' : 'Role'}</th><th scope="col">Actions</th></tr></thead>
    <tbody>${items.map(({ project, environment, role, action }) => {
      return `<tr><th scope="row">${escapeHtml(project.name)}</th><td>${escapeHtml(environment?.[1] || 'Unavailable')}</td>
        <td>${escapeHtml((isAdmin ? project.mapCode : role) || '—')}</td><td>${action}</td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function bindProjectTeam(shell, credentials) {
  const select = shell.querySelector('#workspace-team-project');
  const members = shell.querySelector('#workspace-team-list');
  const manage = shell.querySelector('#workspace-manage-team');
  let request = 0;

  async function refreshTeam() {
    const poiType = select.value;
    const current = ++request;
    manage.href = '/access?project=' + encodeURIComponent(poiType);
    members.textContent = 'Loading project members…';
    try {
      const rows = await adminListProjectMembers({ ...credentials, poiType });
      if (current !== request) return;
      members.innerHTML = rows.length ? `<div class="workspace-table-scroll"><table class="workspace-table">
        <thead><tr><th scope="col">Account</th><th scope="col">Role</th><th scope="col">Status</th></tr></thead>
        <tbody>${rows.map((row) => `<tr><td>${escapeHtml(row.display_name || row.email)}${row.display_name ? `<br><small>${escapeHtml(row.email)}</small>` : ''}</td>
          <td>${escapeHtml(({ project_admin: 'Project Admin', sub_admin: 'Sub Admin' })[row.role] || row.role)}</td>
          <td>${row.is_active === true ? 'Active' : 'Inactive'}</td></tr>`).join('')}</tbody></table></div>` : '<p>No members assigned to this project.</p>';
    } catch {
      if (current === request) members.textContent = 'Project members could not be loaded.';
    }
  }

  select.addEventListener('change', refreshTeam);
  void refreshTeam();
}

async function renderRecentActivity(target) {
  try {
    const rows = await fetchVisibleUserLogs({ global: true, limit: 5 });
    target.innerHTML = rows.length ? `<ul class="workspace-live-activity">${rows.map((row) => `<li>
      <strong>${escapeHtml(row.summary || row.action)}</strong><small>${escapeHtml(row.actor_email)}${row.poi_type ? ` · ${escapeHtml(row.poi_type)}` : ''}</small>
      ${row.created_at ? `<time datetime="${escapeHtml(row.created_at)}">${escapeHtml(new Date(row.created_at).toLocaleString())}</time>` : ''}
    </li>`).join('')}</ul>` : '<p>No recent activity is visible.</p>';
  } catch {
    target.textContent = 'Recent activity could not be loaded.';
  }
}

export async function initWorkspacePage(container) {
  container.innerHTML = '<main class="workspace-live-status" aria-live="polite">Loading your workspace…</main>';
  let data;
  try {
    data = await loadWorkspace();
  } catch (error) {
    console.warn('[workspace] Could not load workspace', error);
    container.innerHTML = '<main class="workspace-live-status" role="alert"><p>Could not load your workspace.</p><a href="/?workspace">Try again</a> · <a href="/">Return to Spatial Studio</a></main>';
    return;
  }
  if (!data) {
    container.innerHTML = '<main class="workspace-live-status"><p>Sign in with your NavMe account to open your workspace.</p><a href="/">Go to sign in</a></main>';
    return;
  }

  const { admin, role, email, projects } = data;
  const heading = admin ? 'Platform Overview' : 'My Projects';
  const environments = ENVIRONMENTS.map(([value, label, tone]) => ({
    value, label, tone, count: projects.filter((project) => project.environment === value).length,
  }));
  container.innerHTML = `<main class="workspace-shell workspace-live">
    <aside class="workspace-sidebar"><a class="workspace-brand" href="${WORKSPACE_PATH}"><img width="32" height="32" src="${import.meta.env.BASE_URL}navme-site-logo.png" alt="" /><span>NAVME<small>SPATIAL STUDIO</small></span></a>
      <nav class="workspace-nav" aria-label="Workspace">
        <a class="workspace-nav-item active" href="${WORKSPACE_PATH}" aria-current="page">${iconZoneBlock()} ${heading}</a>
        ${admin ? `<a class="workspace-nav-item" href="#workspace-projects">${iconEditor3d()} Projects</a>` : ''}
        ${admin && projects.length ? `<a class="workspace-nav-item" href="#workspace-team">${iconUsers()} Project Team</a>` : ''}
        ${admin ? `<a class="workspace-nav-item" href="${ACCESS_MANAGEMENT_PATH}">${iconUsers()} Manage Users &amp; Access</a>` : ''}
        ${admin ? `<a class="workspace-nav-item" href="/access">${iconEditor3d()} Access Control</a><a class="workspace-nav-item" href="/access?view=logs">${iconLogs()} User Logs</a>` : ''}
      </nav>
    </aside>
    <section class="workspace-main">
      <header class="workspace-topbar">
        <button type="button" class="workspace-menu-toggle" aria-label="Toggle workspace navigation">☰</button>
        <div class="workspace-top-actions"><button class="workspace-theme-toggle" type="button" aria-label="Toggle theme">${iconSun()}</button>
          <span class="workspace-live-account"><strong>${escapeHtml(role)}</strong><small>${escapeHtml(email)}</small></span>
          <button class="workspace-signout" type="button">Sign out</button></div>
      </header>
      <div class="workspace-page-wrap">
        <div class="workspace-page-heading"><div><h1>${heading}</h1><p>${admin ? 'Manage your NavMe projects and environments.' : 'Open your assigned NavMe project.'}</p></div>
          ${admin ? `<a class="workspace-primary-button" href="/access?action=new-project">${iconAdd()} New Project</a>` : ''}</div>
        <div class="workspace-metrics workspace-live-metrics">
          <button class="workspace-metric" type="button" data-environment="all" aria-pressed="true"><span class="workspace-project-metric-icon">${iconZoneBlock()}</span><span>${admin ? 'Total Projects' : 'Assigned Projects'}<strong>${projects.length}</strong></span></button>
          ${environments.map(({ value, label, count, tone }) => `<button class="workspace-metric" type="button" data-environment="${value}" data-tone="${tone}" aria-pressed="false"><span class="workspace-project-metric-icon">${iconEditor3d()}</span><span>${label}<strong>${count}</strong></span></button>`).join('')}
        </div>
        ${admin ? `<div class="workspace-environment-grid">${environments.map(({ value, label, tone, count }) => `<section class="workspace-environment-card ${tone}"><h2>${label}</h2><p>${count} ${count === 1 ? 'project' : 'projects'}</p><button class="workspace-link-button" type="button" data-environment="${value}" aria-pressed="false">View Projects →</button></section>`).join('')}</div>` : ''}
        <section class="workspace-projects" id="workspace-projects"><div class="workspace-project-toolbar">
          <label class="workspace-global-search">${iconSearch()}<input type="search" placeholder="Search assigned projects" aria-label="Search projects" /></label>
          <div class="workspace-project-layout" role="group" aria-label="Project layout">
            <button type="button" data-layout="grid" aria-pressed="true">Grid</button>
            <button type="button" data-layout="list" aria-pressed="false">List</button>
          </div>
          ${admin ? '<a class="workspace-link-button" href="/access">Manage projects →</a>' : ''}</div><div id="workspace-project-list" aria-live="polite"></div></section>
        ${admin ? `<div class="workspace-overview-columns workspace-live-details">
          ${projects.length ? `<section class="workspace-panel" id="workspace-team">
            <div class="workspace-panel-heading"><h2>Project Team</h2><a class="workspace-link-button" id="workspace-manage-team" href="/access">Manage assignments →</a></div>
            <label class="workspace-live-team-picker">Project <select id="workspace-team-project">${projects.map(({ name }) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('')}</select></label>
            <div id="workspace-team-list" aria-live="polite"></div></section>` : ''}
          <section class="workspace-panel"><div class="workspace-panel-heading"><h2>Recent Activity</h2><a class="workspace-link-button" href="/access?view=logs">View logs →</a></div><div id="workspace-recent-activity" aria-live="polite">Loading recent activity…</div></section>
        </div>` : ''}
      </div>
    </section>
  </main>`;

  const shell = container.querySelector('.workspace-shell');
  const search = shell.querySelector('input[type="search"]');
  const list = shell.querySelector('#workspace-project-list');
  let environment = 'all';
  let layout = 'grid';
  const refresh = () => {
    const query = search.value.trim().toLowerCase();
    renderProjects(list, projects.filter((project) =>
      (environment === 'all' || project.environment === environment) &&
      [project.name, project.mapCode].some((value) => String(value ?? '').toLowerCase().includes(query)),
    ), admin, layout);
  };
  search.addEventListener('input', refresh);
  const layouts = shell.querySelectorAll('[data-layout]');
  layouts.forEach((button) => button.addEventListener('click', () => {
    layout = button.dataset.layout;
    layouts.forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
    refresh();
  }));
  const filters = shell.querySelectorAll('[data-environment]');
  filters.forEach((filter) => filter.addEventListener('click', () => {
    environment = filter.dataset.environment;
    filters.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.environment === environment)));
    refresh();
  }));
  const menu = shell.querySelector('.workspace-menu-toggle');
  menu.setAttribute('aria-expanded', 'false');
  menu.addEventListener('click', () => menu.setAttribute('aria-expanded', String(shell.classList.toggle('menu-open'))));
  shell.querySelector('.workspace-signout').addEventListener('click', () => {
    clearAuthSession();
    clearSuperadminSession();
    clearLocalDemoSession();
    window.location.assign('/');
  });
  bindThemeToggle(shell.querySelector('.workspace-theme-toggle'));
  refresh();
  if (admin) {
    if (projects.length) bindProjectTeam(shell, getSuperadminSession());
    void renderRecentActivity(shell.querySelector('#workspace-recent-activity'));
  }
}
