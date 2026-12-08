import { DEMO_LOGINS, clearLocalDemoSession, getLocalDemoSession, isDemoLoginEnabled, setLocalDemoSession } from '../config/demo-logins.js';
import { bindThemeToggle } from '../config/theme.js';
import '../styles/local-demo-workspace.css';

const PROJECT_USER_ID = 'demo-project-user';
const ENVIRONMENTS = ['Production', 'Development', 'POC'];

const INITIAL_PROJECTS = [
  { id: 'visitor-center', name: 'Visitor Center', owner: 'visitor@example.test', mapCode: 'VC-2048', environment: 'Production', features: 11, members: 3, pois: 26, updated: 'Today · 09:12', tone: 'blue' },
  { id: 'campus-wayfinding', name: 'Campus Wayfinding', owner: 'campus@example.test', mapCode: 'CW-3190', environment: 'Development', features: 9, members: 4, pois: 42, updated: 'Today · 10:36', tone: 'green' },
  { id: 'innovation-lab', name: 'Innovation Lab', owner: 'lab@example.test', mapCode: 'IL-7812', environment: 'POC', features: 6, members: 2, pois: 18, updated: 'Yesterday · 16:20', tone: 'purple' },
  { id: 'north-pavilion', name: 'North Pavilion', owner: 'north@example.test', mapCode: 'NP-4407', environment: 'Production', features: 12, members: 5, pois: 34, updated: 'Yesterday · 14:05', tone: 'amber' },
  { id: 'east-atrium', name: 'East Atrium', owner: 'east@example.test', mapCode: 'EA-1153', environment: 'Development', features: 8, members: 3, pois: 21, updated: 'Nov 28 · 11:47', tone: 'cyan' },
];

const INITIAL_USERS = [
  { id: PROJECT_USER_ID, name: 'Demo Project User', email: 'demo.subadmin@navme.local', role: 'Developer', status: 'Active' },
  { id: 'avery-morgan', name: 'Avery Morgan', email: 'avery@example.test', role: 'Project Manager', status: 'Active' },
  { id: 'jordan-lee', name: 'Jordan Lee', email: 'jordan@example.test', role: 'Viewer', status: 'Active' },
  { id: 'sam-taylor', name: 'Sam Taylor', email: 'sam@example.test', role: 'Developer', status: 'Active' },
];

const INITIAL_ASSIGNMENTS = [
  { userId: PROJECT_USER_ID, projectId: 'visitor-center', role: 'Viewer' },
  { userId: PROJECT_USER_ID, projectId: 'campus-wayfinding', role: 'Developer' },
  { userId: PROJECT_USER_ID, projectId: 'innovation-lab', role: 'Project Manager' },
  { userId: PROJECT_USER_ID, projectId: 'north-pavilion', role: 'Admin' },
  { userId: PROJECT_USER_ID, projectId: 'east-atrium', role: 'Developer' },
  { userId: 'avery-morgan', projectId: 'visitor-center', role: 'Project Manager' },
  { userId: 'avery-morgan', projectId: 'campus-wayfinding', role: 'Developer' },
  { userId: 'jordan-lee', projectId: 'innovation-lab', role: 'Viewer' },
  { userId: 'jordan-lee', projectId: 'north-pavilion', role: 'Viewer' },
  { userId: 'jordan-lee', projectId: 'east-atrium', role: 'Project Manager' },
  { userId: 'sam-taylor', projectId: 'visitor-center', role: 'Developer' },
];

const INITIAL_INVITES = [
  { email: 'new.member@example.test', role: 'Developer', sent: 'Today · 08:42' },
  { email: 'operations@example.test', role: 'Viewer', sent: 'Yesterday · 15:10' },
];

const INITIAL_ACTIVITY = [
  { time: '2 hours ago', actor: 'Sarah Johnson', action: 'was assigned to Project A in Development', target: 'Project A', environment: 'Development' },
  { time: '3 hours ago', actor: 'Project B', action: 'role updated to Developer for Mike Khan', target: 'Project B', environment: 'Production' },
  { time: '4 hours ago', actor: 'David Lee', action: 'invited to NavMe Spatial Studio', target: 'Invitation', environment: '' },
  { time: '5 hours ago', actor: 'Emily Clark', action: 'access revoked on Project C', target: 'Project C', environment: 'POC' },
  { time: 'Yesterday', actor: 'Demo Project User', action: 'opened Campus Wayfinding', target: 'Campus Wayfinding', environment: 'Development' },
];

const PERMISSION_NAMES = [
  'View projects',
  'Edit project settings',
  'Manage users',
  'Assign projects',
  'Manage permissions',
  'View audit logs',
];

const INITIAL_PERMISSIONS = {
  Viewer: ['View projects'],
  Developer: ['View projects', 'Edit project settings'],
  'Project Manager': ['View projects', 'Edit project settings', 'Manage users', 'Assign projects'],
  Admin: PERMISSION_NAMES.slice(0, 5),
  'Super Admin': PERMISSION_NAMES,
};

const NAV_BY_ROLE = {
  admin: [
    ['overview', 'Overview', '◈'],
    ['environments', 'Environments', '⬡'],
    ['projects', 'Projects', '▰'],
    ['users', 'User Management', '♟'],
    ['assignments', 'Project Assignments', '◉'],
    ['roles', 'Roles & Permissions', '⬟'],
    ['audit', 'Audit Logs', '▤'],
    ['settings', 'Settings', '⚙'],
  ],
  user: [
    ['overview', 'My Overview', '◈'],
    ['environments', 'Environments', '⬡'],
    ['projects', 'My Projects', '▰'],
    ['schedule', 'Working Schedule', '◷'],
    ['activity', 'My Activity', '▤'],
  ],
};

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}[char]));

function initials(name) {
  return String(name).split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function toSlug(value) {
  return String(value).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function projectArtwork(project) {
  const palettes = {
    blue: ['#6c9bc8', '#9bb9d8'],
    green: ['#709c88', '#a8c3ad'],
    purple: ['#8d7caf', '#b6a8cc'],
    amber: ['#b58968', '#d2b18c'],
    cyan: ['#67a0a9', '#97c1bf'],
  };
  const [front, roof] = palettes[project.tone] ?? palettes.blue;
  const key = escapeHtml(project.id);
  return `
    <svg viewBox="0 0 640 300" role="img" aria-label="Illustrated preview of ${escapeHtml(project.name)}" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sky-${key}" x2="0" y2="1"><stop stop-color="#dceafe"/><stop offset="1" stop-color="#f8fbff"/></linearGradient>
        <linearGradient id="land-${key}" x2="0" y2="1"><stop stop-color="#dce7f1"/><stop offset="1" stop-color="#b6c8db"/></linearGradient>
      </defs>
      <rect width="640" height="210" fill="url(#sky-${key})"/>
      <path d="M0 204 640 176v124H0Z" fill="url(#land-${key})"/>
      <path d="m0 252 640-56M0 278l640-53" stroke="#fff" stroke-opacity=".7" stroke-width="3"/>
      <path d="m177 188 146-62 139 45-146 67z" fill="${roof}"/>
      <path d="m177 188 139 50v-81l-139-43z" fill="${front}" opacity=".82"/>
      <path d="m316 157 146 14v67l-146 0z" fill="${front}"/>
      <path d="m193 169 123-53 121 34-121 52z" fill="#eaf1f8"/>
      <path d="m208 170 108-46 105 29-105 47z" fill="${roof}"/>
      <path d="M235 176v-34l18-8v48m34 12v-52l19-8v68m55-15v-41l19 2v37m36-35v39l16 2v-39" fill="#f3f7fb" opacity=".92"/>
      <g fill="#6a9c7d"><circle cx="128" cy="197" r="13"/><path d="M125 204h6v25h-6z"/><circle cx="520" cy="184" r="16"/><path d="M517 192h6v31h-6z"/></g>
      <path d="M0 229h640" stroke="#fff" stroke-opacity=".75" stroke-width="4"/>
    </svg>`;
}

function environmentPill(environment) {
  return `<span class="workspace-env" data-env="${escapeHtml(environment.toLowerCase())}">${escapeHtml(environment)}</span>`;
}

function actionButton(action, label, icon) {
  return `<button type="button" class="workspace-quick-action" data-action="${action}"><span aria-hidden="true">${icon}</span><strong>${label}</strong></button>`;
}

function renderProjectCards(projects, assignments, userId) {
  if (!projects.length) return '<div class="workspace-empty">No projects match your search.</div>';
  return `<div class="workspace-project-grid">${projects.map((project) => {
    const assignment = assignments.find((item) => item.projectId === project.id && item.userId === userId);
    return `
      <article class="workspace-project-card">
        <div class="workspace-project-art" data-tone="${escapeHtml(project.tone)}">${projectArtwork(project)}<span>SPATIAL PROJECT</span></div>
        <div class="workspace-project-info">
          <div class="workspace-project-title"><div><h3>${escapeHtml(project.name)}</h3><span>${escapeHtml(project.owner)} · ${escapeHtml(project.mapCode)}</span></div>${environmentPill(project.environment)}</div>
          <div class="workspace-project-meta"><span>${project.features} of 14 features enabled</span><strong>${escapeHtml(assignment?.role ?? 'Full access')}</strong></div>
          <button type="button" class="workspace-primary-action" data-project="${escapeHtml(project.id)}">Open Project <span aria-hidden="true">→</span></button>
        </div>
      </article>`;
  }).join('')}</div>`;
}

function renderSchedule(scheduleUser) {
  const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
  return `
    <section class="workspace-panel workspace-schedule">
      <div class="workspace-panel-heading"><div><span class="workspace-eyebrow">WORK PATTERN</span><h2>Working schedule</h2><p>Weekly schedule in ${escapeHtml(scheduleUser.timezone)}</p></div><span class="workspace-status">Active</span></div>
      <div class="workspace-schedule-summary">
        <div><small>Work days</small><strong>Mon – Fri</strong></div>
        <div><small>Daily hours</small><strong>${escapeHtml(scheduleUser.start)} – ${escapeHtml(scheduleUser.end)}</strong></div>
        <div><small>Break</small><strong>1 hour</strong></div>
        <div><small>Weekly total</small><strong>37.5 hours</strong></div>
      </div>
      <div class="workspace-schedule-days">${days.map((day) => `<div><span>${day}</span><strong>${escapeHtml(scheduleUser.start)} – ${escapeHtml(scheduleUser.end)}</strong><small>${escapeHtml(scheduleUser.timezone)}</small></div>`).join('')}</div>
      <p class="workspace-note">Sample schedule only. This offline demo does not track attendance or actual time worked.</p>
    </section>`;
}

function getAssignmentCount(assignments, userId) {
  return assignments.filter((assignment) => assignment.userId === userId).length;
}

export function initLocalDemoPage(container) {
  if (!isDemoLoginEnabled()) {
    window.location.replace('/');
    return;
  }
  const session = getLocalDemoSession();
  if (!session) {
    container.innerHTML = `<main class="workspace-live-status">
      <h1>Offline demo</h1>
      <p>Choose a role to explore the sample workspace.</p>
      ${DEMO_LOGINS.map(({ role, roleKey }) => `<button class="workspace-primary-button" type="button" data-demo-role="${roleKey}">${role}</button>`).join(' ')}
      <p><a href="/">Back to NavMe sign-in</a></p>
    </main>`;
    container.querySelectorAll('[data-demo-role]').forEach((button) => button.addEventListener('click', () => {
      const account = DEMO_LOGINS.find(({ roleKey }) => roleKey === button.dataset.demoRole);
      if (!account) return;
      setLocalDemoSession({ role: account.roleKey, email: account.email, displayName: account.displayName });
      initLocalDemoPage(container);
    }));
    return;
  }

  const isAdmin = session.role === 'superadmin';
  const viewerId = isAdmin ? null : PROJECT_USER_ID;
  const viewer = {
    id: PROJECT_USER_ID,
    name: 'Demo Project User',
    email: 'demo.subadmin@navme.local',
    start: '09:00',
    end: '17:30',
    timezone: 'Asia/Kolkata',
  };
  let projects = INITIAL_PROJECTS.map((project) => ({ ...project }));
  let users = INITIAL_USERS.map((user) => ({ ...user }));
  let assignments = INITIAL_ASSIGNMENTS.map((assignment) => ({ ...assignment }));
  let invites = INITIAL_INVITES.map((invite) => ({ ...invite }));
  let activities = INITIAL_ACTIVITY.map((activity) => ({ ...activity }));
  let permissions = Object.fromEntries(Object.entries(INITIAL_PERMISSIONS).map(([role, items]) => [role, [...items]]));
  let activeTab = 'overview';
  let globalSearch = '';
  let projectEnvironment = 'All';
  let projectFeatureFilter = 'all';
  let toastTimer;

  const navItems = isAdmin ? NAV_BY_ROLE.admin : NAV_BY_ROLE.user;
  const tabTitles = {
    overview: isAdmin ? 'Platform Overview' : 'My Workspace',
    environments: 'Environments',
    projects: isAdmin ? 'Projects' : 'My Projects',
    users: 'User Management',
    assignments: 'Project Assignments',
    roles: 'Roles & Permissions',
    audit: 'Audit Logs',
    settings: 'Settings',
    schedule: 'Working Schedule',
    activity: 'My Activity',
  };

  container.innerHTML = `
    <main class="workspace-shell">
      <aside class="workspace-sidebar">
        <a href="/demo" class="workspace-brand" aria-label="NavMe Spatial Studio home"><span class="workspace-brand-symbol">◆</span><span>NAVME<small>SPATIAL STUDIO</small></span></a>
        <nav class="workspace-nav" aria-label="Main navigation">
          ${navItems.map(([id, label, icon]) => `<button type="button" class="workspace-nav-item${id === activeTab ? ' active' : ''}" data-tab="${id}"><span aria-hidden="true">${icon}</span>${label}</button>`).join('')}
        </nav>
        <div class="workspace-sidebar-footer"><span class="workspace-mini-shield">⬡</span><span>NavMe Spatial Studio<small>Offline demo · v1.0</small></span></div>
      </aside>
      <section class="workspace-main">
        <header class="workspace-topbar">
          <button type="button" class="workspace-menu-toggle" id="workspace-menu-toggle" aria-label="Toggle navigation">☰</button>
          <label class="workspace-global-search"><span aria-hidden="true">⌕</span><input id="workspace-global-search" type="search" placeholder="Search projects, users..." autocomplete="off"></label>
          <div class="workspace-top-actions">
            <button type="button" class="workspace-notifications" id="workspace-notifications" aria-label="${isAdmin ? `${invites.length} pending invitations` : 'Project notifications'}">♟${isAdmin ? `<i>${invites.length}</i>` : ''}</button>
            <button type="button" id="local-demo-theme" class="workspace-theme-toggle" aria-label="Toggle theme">☼</button>
            <button type="button" class="workspace-profile" id="workspace-profile"><span>${isAdmin ? 'SA' : 'PU'}</span><strong>${isAdmin ? 'Super Admin' : 'Project User'}</strong><b>⌄</b></button>
            <button type="button" class="workspace-signout" id="workspace-signout">Sign out</button>
          </div>
        </header>
        <div class="workspace-page-wrap">
          <div id="workspace-content" aria-live="polite"></div>
        </div>
      </section>
      <dialog class="workspace-dialog" id="workspace-dialog" aria-labelledby="workspace-dialog-title">
        <button type="button" class="workspace-dialog-close" data-close-dialog aria-label="Close dialog">×</button>
        <div id="workspace-dialog-content"></div>
      </dialog>
      <div class="workspace-toast" id="workspace-toast" role="status" aria-live="polite"></div>
    </main>`;

  bindThemeToggle(container.querySelector('#local-demo-theme'));
  const content = container.querySelector('#workspace-content');
  const dialog = container.querySelector('#workspace-dialog');
  const dialogContent = container.querySelector('#workspace-dialog-content');
  const globalSearchInput = container.querySelector('#workspace-global-search');
  const shell = container.querySelector('.workspace-shell');

  function showToast(message) {
    const toast = container.querySelector('#workspace-toast');
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('visible'), 3000);
  }

  function syncNotificationCount() {
    const button = container.querySelector('#workspace-notifications');
    button.setAttribute('aria-label', isAdmin ? `${invites.length} pending invitations` : 'Project notifications');
    button.innerHTML = `♟${isAdmin && invites.length ? `<i>${invites.length}</i>` : ''}`;
  }

  function addActivity(actor, action, target, environment = '') {
    activities.unshift({ time: 'Just now', actor, action, target, environment });
    activities = activities.slice(0, 20);
  }

  function visibleProjects() {
    const assignedIds = new Set(assignments.filter((item) => item.userId === viewerId).map((item) => item.projectId));
    const query = globalSearch.trim().toLowerCase();
    return projects.filter((project) => {
      const inScope = isAdmin || assignedIds.has(project.id);
      const matchesQuery = !query || [project.name, project.owner, project.mapCode].some((value) => value.toLowerCase().includes(query));
      const matchesEnvironment = activeTab !== 'projects' || projectEnvironment === 'All' || project.environment === projectEnvironment;
      const matchesFeatures = activeTab !== 'projects' || projectFeatureFilter === 'all' || project.features >= 10;
      return inScope && matchesQuery && matchesEnvironment && matchesFeatures;
    });
  }

  function visibleUsers() {
    const query = globalSearch.trim().toLowerCase();
    return users.filter((user) => !query || [user.name, user.email, user.role].some((value) => value.toLowerCase().includes(query)));
  }

  function getProject(id) {
    return projects.find((project) => project.id === id);
  }

  function getUser(id) {
    return users.find((user) => user.id === id);
  }

  function renderHeading(title, subtitle, badge = '') {
    return `
      <div class="workspace-page-heading">
        <div class="workspace-heading-icon" aria-hidden="true">${isAdmin ? '✓' : '◈'}</div>
        <div class="workspace-heading-copy"><h1>${title}</h1><p>${subtitle}</p></div>
        ${badge ? `<span class="workspace-health"><i></i>${badge}</span>` : ''}
      </div>`;
  }

  function renderMetric(label, value, icon, tone, tab = '') {
    return `<button type="button" class="workspace-metric" data-open-tab="${tab}" ${tab ? '' : 'disabled'}>
      <span class="workspace-metric-icon ${tone}" aria-hidden="true">${icon}</span>
      <span class="workspace-metric-value"><strong>${value}</strong><small>${label}</small></span>
    </button>`;
  }

  function renderEnvironmentCard(environment, description, tone, sourceProjects = projects) {
    const matches = sourceProjects.filter((project) => project.environment === environment);
    const projectIds = new Set(matches.map((project) => project.id));
    const memberCount = new Set(assignments.filter((assignment) => projectIds.has(assignment.projectId)).map((assignment) => assignment.userId)).size;
    const icon = environment === 'Production' ? '▥' : environment === 'Development' ? '</>' : '⚗';
    return `
      <article class="workspace-environment-card ${tone}">
        <div class="workspace-environment-art" aria-hidden="true">${icon}</div>
        <div class="workspace-environment-body">
          <div class="workspace-env-title"><h3>${environment}</h3><span class="workspace-status">Active</span></div>
          <p>${description}</p>
          <div class="workspace-env-footer"><span><strong>${matches.length}</strong><small>Projects</small></span><span><strong>${memberCount}</strong><small>Users</small></span><button type="button" data-environment="${environment}">View Projects <b>→</b></button></div>
        </div>
      </article>`;
  }

  function renderProjectRows(items, limit = Infinity) {
    const rows = items.slice(0, limit);
    if (!rows.length) return '<tr><td colspan="6" class="workspace-empty-cell">No projects found.</td></tr>';
    return rows.map((project) => {
      const projectAssignments = assignments.filter((assignment) => assignment.projectId === project.id);
      const assignedUsers = projectAssignments.map((assignment) => getUser(assignment.userId)).filter(Boolean);
      return `<tr>
        <td><span class="workspace-table-project"><span class="workspace-project-mini">${escapeHtml(initials(project.name))}</span><strong>${escapeHtml(project.name)}</strong></span></td>
        <td>${environmentPill(project.environment)}</td>
        <td><span class="workspace-avatar-stack">${assignedUsers.slice(0, 3).map((user) => `<i title="${escapeHtml(user.name)}">${escapeHtml(initials(user.name))}</i>`).join('')}<small>${assignedUsers.length > 3 ? `+${assignedUsers.length - 3}` : ''}</small></span></td>
        <td><span class="workspace-status">Active</span></td>
        <td>${escapeHtml(project.updated)}</td>
        <td><button type="button" class="workspace-icon-button" data-project="${escapeHtml(project.id)}" aria-label="View ${escapeHtml(project.name)}">⋮</button></td>
      </tr>`;
    }).join('');
  }

  function renderUserRows(items, limit = Infinity) {
    const rows = items.slice(0, limit);
    if (!rows.length) return '<tr><td colspan="6" class="workspace-empty-cell">No users found.</td></tr>';
    return rows.map((user) => {
      const userAssignments = assignments.filter((assignment) => assignment.userId === user.id);
      const envs = [...new Set(userAssignments.map((assignment) => getProject(assignment.projectId)?.environment).filter(Boolean))];
      return `<tr>
        <td><span class="workspace-user-cell"><i>${escapeHtml(initials(user.name))}</i><span><strong>${escapeHtml(user.name)}</strong><small>${escapeHtml(user.email)}</small></span></span></td>
        <td><span class="workspace-role-pill">${escapeHtml(user.role)}</span></td>
        <td>${userAssignments.length}</td>
        <td>${envs.map(environmentPill).join(' ') || '<span class="workspace-subtle">—</span>'}</td>
        <td><span class="workspace-status">${escapeHtml(user.status)}</span></td>
        <td><button type="button" class="workspace-icon-button" data-user="${escapeHtml(user.id)}" aria-label="View ${escapeHtml(user.name)}">⋮</button></td>
      </tr>`;
    }).join('');
  }

  function renderProjectsTable(items, limit = Infinity) {
    return `<div class="workspace-table-scroll"><table class="workspace-table">
      <thead><tr><th>Project Name</th><th>Environment</th><th>Assigned Users</th><th>Status</th><th>Last Updated</th><th>Actions</th></tr></thead>
      <tbody>${renderProjectRows(items, limit)}</tbody>
    </table></div>`;
  }

  function renderUsersTable(items, limit = Infinity) {
    return `<div class="workspace-table-scroll"><table class="workspace-table">
      <thead><tr><th>User</th><th>Role</th><th>Projects</th><th>Environment Access</th><th>Status</th><th>Actions</th></tr></thead>
      <tbody>${renderUserRows(items, limit)}</tbody>
    </table></div>`;
  }

  function renderActivityList(items, limit = 4) {
    return `<div class="workspace-activity-list">${items.slice(0, limit).map((item, index) => `
      <div class="workspace-activity-row">
        <span class="workspace-activity-icon tone-${index % 4}" aria-hidden="true">${['♟', '⬟', '✉', '⊗'][index % 4]}</span>
        <span><strong>${escapeHtml(item.actor)}</strong> ${escapeHtml(item.action)}${item.target ? ` <b>${escapeHtml(item.target)}</b>` : ''}</span>
        <small>${escapeHtml(item.time)}</small>
      </div>`).join('') || '<div class="workspace-empty-cell">No recent activity.</div>'}</div>`;
  }

  function renderOverviewAdmin() {
    const prodCount = projects.filter((project) => project.environment === 'Production').length;
    const devCount = projects.filter((project) => project.environment === 'Development').length;
    const pocCount = projects.filter((project) => project.environment === 'POC').length;
    const filteredProjects = visibleProjects();
    const filteredUsers = visibleUsers();
    return `
      ${renderHeading('Platform Overview', 'Monitor and manage your Spatial Studio platform.', 'All Systems Operational')}
      <div class="workspace-metrics">
        ${renderMetric('Total Projects', projects.length, '▰', 'blue', 'projects')}
        ${renderMetric('Active Users', users.filter((user) => user.status === 'Active').length, '♟', 'violet', 'users')}
        ${renderMetric('Production Projects', prodCount, '▤', 'green', 'environments')}
        ${renderMetric('Development Projects', devCount, '</>', 'blue', 'environments')}
        ${renderMetric('POC Projects', pocCount, '⚗', 'orange', 'environments')}
        ${renderMetric('Pending Invites', invites.length, '✉', 'amber', 'users')}
      </div>
      <div class="workspace-environment-grid">
        ${renderEnvironmentCard('Production', 'Live and client-facing projects', 'production')}
        ${renderEnvironmentCard('Development', 'Development and testing projects', 'development')}
        ${renderEnvironmentCard('POC', 'Proof of concept projects', 'poc')}
      </div>
      <div class="workspace-overview-columns">
        <section class="workspace-panel">
          <div class="workspace-panel-heading"><h2>Projects</h2><button type="button" class="workspace-link-button" data-open-tab="projects">View All →</button></div>
          ${renderProjectsTable(filteredProjects, 3)}
        </section>
        <section class="workspace-panel">
          <div class="workspace-panel-heading"><h2>Users</h2><button type="button" class="workspace-link-button" data-open-tab="users">View All →</button></div>
          ${renderUsersTable(filteredUsers, 3)}
        </section>
      </div>
      <div class="workspace-overview-columns lower">
        <section class="workspace-panel">
          <div class="workspace-panel-heading"><h2>Recent Activity</h2><button type="button" class="workspace-link-button" data-open-tab="audit">View All →</button></div>
          ${renderActivityList(activities)}
        </section>
        <section class="workspace-panel">
          <div class="workspace-panel-heading"><h2>Quick Actions</h2></div>
          <div class="workspace-quick-actions">
            ${actionButton('invite', 'Invite User', '♟')}
            ${actionButton('create-project', 'Create Project', '▣')}
            ${actionButton('assign', 'Assign Project', '⬟')}
            ${actionButton('permissions', 'Manage Permissions', '✓')}
          </div>
        </section>
      </div>
      <p class="workspace-demo-notice">Offline demo data. Actions are simulated in this browser session and are not saved to Supabase.</p>`;
  }

  function renderOverviewUser() {
    const userProjects = visibleProjects();
    const assignedCount = getAssignmentCount(assignments, viewer.id);
    return `
      ${renderHeading('My Workspace', 'Your projects, access levels, and scheduled working time.')}
      <div class="workspace-metrics user-metrics">
        ${renderMetric('Assigned Projects', assignedCount, '▰', 'blue')}
        ${renderMetric('Scheduled Hours / Week', '37.5', '◷', 'green')}
        ${renderMetric('Working Days', '5', '◷', 'violet')}
        ${renderMetric('Environments', new Set(userProjects.map((project) => project.environment)).size, '⬡', 'orange')}
      </div>
      <section class="workspace-panel workspace-user-projects">
        <div class="workspace-panel-heading"><div><h2>My Assigned Projects</h2><p>Project access is scoped to your five assignments.</p></div><button type="button" class="workspace-link-button" data-open-tab="projects">View All →</button></div>
        ${renderProjectCards(userProjects.slice(0, 3), assignments, viewer.id)}
      </section>
      ${renderSchedule(viewer)}
      <div class="workspace-panel workspace-user-activity">
        <div class="workspace-panel-heading"><h2>Recent Activity</h2><button type="button" class="workspace-link-button" data-open-tab="activity">View All →</button></div>
        ${renderActivityList(activities.filter((item) => item.actor === viewer.name || item.target && userProjects.some((project) => project.name === item.target)), 3)}
      </div>
      <p class="workspace-demo-notice">Offline preview. Your access and schedule are sample data; changes are not saved.</p>`;
  }

  function renderEnvironments() {
    const accessible = visibleProjects();
    return `
      ${renderHeading('Environments', isAdmin ? 'Manage project environments and deployment stages.' : 'Environments available to your assigned projects.')}
      <div class="workspace-environment-grid expanded">
        ${ENVIRONMENTS.map((environment) => renderEnvironmentCard(
          environment,
          environment === 'Production' ? 'Live and client-facing projects' : environment === 'Development' ? 'Development and testing projects' : 'Proof of concept projects',
          environment.toLowerCase(),
          accessible,
        )).join('')}
      </div>
      <section class="workspace-panel">
        <div class="workspace-panel-heading"><h2>${isAdmin ? 'All Environment Projects' : 'Your Environment Access'}</h2></div>
        ${renderProjectsTable(accessible)}
      </section>`;
  }

  function renderProjectsPage() {
    const items = visibleProjects();
    return `
      ${renderHeading(isAdmin ? 'Projects' : 'My Projects', isAdmin ? 'Review projects, environments, and project health.' : 'Projects and roles assigned to your account.')}
      <section class="workspace-panel">
        <div class="workspace-list-toolbar">
          <div><h2>${isAdmin ? 'All Projects' : 'Assigned Projects'}</h2><p>${items.length} projects available${isAdmin ? '' : ' to this account'}</p></div>
          <div class="workspace-filter-controls">
            <select id="workspace-env-filter" aria-label="Filter projects by environment">
              <option value="All">All Environments</option>
              ${ENVIRONMENTS.map((environment) => `<option value="${environment}"${projectEnvironment === environment ? ' selected' : ''}>${environment}</option>`).join('')}
            </select>
            <select id="workspace-feature-filter" aria-label="Filter projects by features">
              <option value="all"${projectFeatureFilter === 'all' ? ' selected' : ''}>All Feature Status</option>
              <option value="10"${projectFeatureFilter === '10' ? ' selected' : ''}>10+ Features</option>
            </select>
            ${isAdmin ? '<button type="button" class="workspace-primary-button" data-action="create-project">＋ Create Project</button>' : ''}
          </div>
        </div>
        ${renderProjectsTable(items)}
      </section>
      ${!isAdmin ? `<section class="workspace-panel workspace-user-projects"><div class="workspace-panel-heading"><h2>Project Previews</h2></div>${renderProjectCards(items, assignments, viewer.id)}</section>` : ''}`;
  }

  function renderUsersPage() {
    const allRows = visibleUsers().concat(invites.map((invite) => ({
      id: `invite-${invite.email}`,
      name: invite.email.split('@')[0].replace(/[._-]/g, ' '),
      email: invite.email,
      role: invite.role,
      status: 'Invited',
    })));
    return `
      ${renderHeading('User Management', 'Manage user accounts, invitations, and project access.')}
      <section class="workspace-panel">
        <div class="workspace-list-toolbar">
          <div><h2>Users & Invitations</h2><p>${users.length} active demo users · ${invites.length} pending invitations</p></div>
          <button type="button" class="workspace-primary-button" data-action="invite">＋ Invite User</button>
        </div>
        ${renderUsersTable(allRows)}
      </section>
      <p class="workspace-demo-notice">Invites are simulated only and are not sent to email.</p>`;
  }

  function renderAssignmentsPage() {
    const rows = assignments.filter((assignment) => getUser(assignment.userId) && getProject(assignment.projectId));
    return `
      ${renderHeading('Project Assignments', 'Control which users can access each project and at what level.')}
      <section class="workspace-panel">
        <div class="workspace-list-toolbar"><div><h2>Access Assignments</h2><p>${rows.length} sample user-to-project assignments</p></div><button type="button" class="workspace-primary-button" data-action="assign">＋ Assign Project</button></div>
        <div class="workspace-table-scroll"><table class="workspace-table">
          <thead><tr><th>User</th><th>Project</th><th>Environment</th><th>Role</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows.map((assignment) => {
            const user = getUser(assignment.userId);
            const project = getProject(assignment.projectId);
            return `<tr><td>${escapeHtml(user.name)}<small class="workspace-subline">${escapeHtml(user.email)}</small></td><td><strong>${escapeHtml(project.name)}</strong></td><td>${environmentPill(project.environment)}</td><td><span class="workspace-role-pill">${escapeHtml(assignment.role)}</span></td><td><span class="workspace-status">Active</span></td><td><button type="button" class="workspace-link-button" data-user="${escapeHtml(user.id)}">View user</button></td></tr>`;
          }).join('')}</tbody>
        </table></div>
      </section>`;
  }

  function renderRolesPage() {
    return `
      ${renderHeading('Roles & Permissions', 'Review the capabilities granted to each project role.')}
      <section class="workspace-panel">
        <div class="workspace-panel-heading"><div><h2>Role Permission Matrix</h2><p>Sample RBAC policy for the local demo.</p></div><button type="button" class="workspace-primary-button" data-action="permissions">Manage Permissions</button></div>
        <div class="workspace-table-scroll"><table class="workspace-table workspace-permission-table">
          <thead><tr><th>Role</th>${PERMISSION_NAMES.map((permission) => `<th>${escapeHtml(permission)}</th>`).join('')}<th>Action</th></tr></thead>
          <tbody>${Object.entries(permissions).map(([role, granted]) => `<tr><td><span class="workspace-role-pill">${escapeHtml(role)}</span></td>${PERMISSION_NAMES.map((permission) => `<td><span class="${granted.includes(permission) ? 'workspace-permission-yes' : 'workspace-permission-no'}">${granted.includes(permission) ? '✓' : '—'}</span></td>`).join('')}<td><button type="button" class="workspace-link-button" data-edit-role="${escapeHtml(role)}">Edit</button></td></tr>`).join('')}</tbody>
        </table></div>
      </section>
      <p class="workspace-demo-notice">Permission edits only affect this temporary browser session.</p>`;
  }

  function renderAuditPage() {
    const visibleActivities = isAdmin
      ? activities
      : activities.filter((item) => item.actor === viewer.name || visibleProjects().some((project) => project.name === item.target));
    return `
      ${renderHeading(isAdmin ? 'Audit Logs' : 'My Activity', 'A chronological sample of access and project events.')}
      <section class="workspace-panel">
        <div class="workspace-panel-heading"><div><h2>${isAdmin ? 'Platform Activity' : 'Your Project Activity'}</h2><p>Sample audit events · newest first</p></div></div>
        <div class="workspace-table-scroll"><table class="workspace-table">
          <thead><tr><th>When</th><th>Actor</th><th>Event</th><th>Target</th><th>Environment</th></tr></thead>
          <tbody>${visibleActivities.map((item) => `<tr><td>${escapeHtml(item.time)}</td><td>${escapeHtml(item.actor)}</td><td>${escapeHtml(item.action)}</td><td>${escapeHtml(item.target || '—')}</td><td>${item.environment ? environmentPill(item.environment) : '—'}</td></tr>`).join('') || '<tr><td colspan="5" class="workspace-empty-cell">No activity for your projects.</td></tr>'}</tbody>
        </table></div>
      </section>
      <p class="workspace-demo-notice">These are static and locally generated example events, not production audit records.</p>`;
  }

  function renderSchedulePage() {
    return `
      ${renderHeading('Working Schedule', 'Your expected working hours and weekly schedule.')}
      ${renderSchedule(viewer)}
      <section class="workspace-panel workspace-schedule-info"><div class="workspace-panel-heading"><h2>Schedule details</h2></div><p>Timezone: <strong>Asia/Kolkata</strong></p><p>Scheduled total: <strong>37.5 hours per week</strong></p><p>This is planned availability only. It is not attendance or time tracking.</p></section>`;
  }

  function renderSettings() {
    return `
      ${renderHeading('Settings', 'Local preview preferences and environment details.')}
      <section class="workspace-panel workspace-settings-panel">
        <div class="workspace-panel-heading"><h2>Workspace Preferences</h2></div>
        <div class="workspace-setting-row"><span><strong>Appearance</strong><small>Switch between light and dark themes.</small></span><button type="button" id="workspace-theme-setting" class="workspace-secondary-button">Toggle theme</button></div>
        <div class="workspace-setting-row"><span><strong>Demo data</strong><small>Five sample projects, four sample users, two pending invites.</small></span><span class="workspace-status">Local only</span></div>
        <div class="workspace-setting-row"><span><strong>Data persistence</strong><small>Changes are kept in memory until this page is refreshed.</small></span><span class="workspace-subtle">Not connected to Supabase</span></div>
      </section>`;
  }

  function renderContent() {
    syncNotificationCount();
    shell.querySelectorAll('[data-tab]').forEach((button) => {
      const current = button.dataset.tab === activeTab;
      button.classList.toggle('active', current);
      if (current) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    const renderers = {
      overview: isAdmin ? renderOverviewAdmin : renderOverviewUser,
      environments: renderEnvironments,
      projects: renderProjectsPage,
      users: renderUsersPage,
      assignments: renderAssignmentsPage,
      roles: renderRolesPage,
      audit: renderAuditPage,
      settings: renderSettings,
      schedule: renderSchedulePage,
      activity: renderAuditPage,
    };
    content.innerHTML = (renderers[activeTab] ?? renderers.overview)();
    const currentNavItem = navItems.find(([id]) => id === activeTab);
    document.title = `NavMe Spatial Studio · ${tabTitles[activeTab] ?? currentNavItem?.[1] ?? 'Overview'}`;
  }

  function openProject(projectId) {
    const project = getProject(projectId);
    if (!project) return;
    const projectAssignments = assignments.filter((assignment) => assignment.projectId === project.id);
    const assignment = projectAssignments.find((item) => item.userId === viewer.id);
    const role = isAdmin ? 'Full platform access' : assignment?.role ?? 'No access';
    dialogContent.innerHTML = `
      <p class="workspace-dialog-eyebrow">PROJECT DETAILS</p>
      <h2 id="workspace-dialog-title">${escapeHtml(project.name)}</h2>
      <p class="workspace-dialog-description">${escapeHtml(project.owner)} · ${escapeHtml(project.mapCode)}</p>
      <div class="workspace-dialog-stats"><span>${environmentPill(project.environment)}</span><span>${project.features} / 14 features</span><span>${project.pois} sample POIs</span><span>${project.members} users</span></div>
      <div class="workspace-detail-row"><span>Your access</span><strong>${escapeHtml(role)}</strong></div>
      <div class="workspace-detail-row"><span>Assigned users</span><strong>${new Set(projectAssignments.map((item) => item.userId)).size}</strong></div>
      <p class="workspace-note">Read-only sample details. No project data is loaded or changed.</p>`;
    dialog.showModal();
  }

  function openUser(userId) {
    const user = getUser(userId);
    if (!user) return;
    const userAssignments = assignments.filter((assignment) => assignment.userId === user.id);
    dialogContent.innerHTML = `
      <p class="workspace-dialog-eyebrow">USER PROFILE</p>
      <h2 id="workspace-dialog-title">${escapeHtml(user.name)}</h2>
      <p class="workspace-dialog-description">${escapeHtml(user.email)}</p>
      <div class="workspace-dialog-stats"><span>${escapeHtml(user.role)}</span><span>${userAssignments.length} projects</span><span>${escapeHtml(user.status)}</span></div>
      <div class="workspace-detail-row"><span>Assigned projects</span><strong>${userAssignments.map((assignment) => escapeHtml(getProject(assignment.projectId)?.name ?? '')).join(', ') || 'None'}</strong></div>`;
    dialog.showModal();
  }

  function openActionDialog(action, roleToEdit = '') {
    const contentByAction = {
      invite: `
        <p class="workspace-dialog-eyebrow">QUICK ACTION</p><h2 id="workspace-dialog-title">Invite User</h2>
        <p class="workspace-dialog-description">Add a sample invitation to this local demo.</p>
        <form id="workspace-action-form" data-action-type="invite">
          <label>Email address<input name="email" type="email" required placeholder="name@example.test"></label>
          <label>Starting role<select name="role"><option>Viewer</option><option>Developer</option><option>Project Manager</option><option>Admin</option></select></label>
          <p class="workspace-form-note">No email will be sent; this stays in the current browser session.</p>
          <div class="workspace-dialog-actions"><button type="button" class="workspace-secondary-button" data-close-dialog>Cancel</button><button type="submit" class="workspace-primary-button">Create Invite</button></div>
        </form>`,
      'create-project': `
        <p class="workspace-dialog-eyebrow">QUICK ACTION</p><h2 id="workspace-dialog-title">Create Project</h2>
        <p class="workspace-dialog-description">Create a sample project for this temporary preview.</p>
        <form id="workspace-action-form" data-action-type="create-project">
          <label>Project name<input name="name" required maxlength="60" placeholder="e.g. North Campus"></label>
          <label>Environment<select name="environment">${ENVIRONMENTS.map((environment) => `<option>${environment}</option>`).join('')}</select></label>
          <label>Project email<input name="owner" type="email" required value="project@example.test"></label>
          <div class="workspace-dialog-actions"><button type="button" class="workspace-secondary-button" data-close-dialog>Cancel</button><button type="submit" class="workspace-primary-button">Create Project</button></div>
        </form>`,
      assign: `
        <p class="workspace-dialog-eyebrow">QUICK ACTION</p><h2 id="workspace-dialog-title">Assign Project</h2>
        <p class="workspace-dialog-description">Grant a sample user access to a project.</p>
        <form id="workspace-action-form" data-action-type="assign">
          <label>User<select name="userId" required>${users.map((user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.name)}</option>`).join('')}</select></label>
          <label>Project<select name="projectId" required>${projects.map((project) => `<option value="${escapeHtml(project.id)}">${escapeHtml(project.name)} · ${escapeHtml(project.environment)}</option>`).join('')}</select></label>
          <label>Role<select name="role"><option>Viewer</option><option>Developer</option><option>Project Manager</option><option>Admin</option></select></label>
          <p class="workspace-form-error" id="workspace-form-error" role="alert"></p>
          <div class="workspace-dialog-actions"><button type="button" class="workspace-secondary-button" data-close-dialog>Cancel</button><button type="submit" class="workspace-primary-button">Save Assignment</button></div>
        </form>`,
      permissions: roleEditorContent(roleToEdit || 'Developer'),
    };
    dialogContent.innerHTML = contentByAction[action] ?? contentByAction.permissions;
    dialogContent.querySelector('input[name="email"]')?.addEventListener('input', (event) => {
      event.target.setCustomValidity('');
    });
    dialog.showModal();
  }

  function roleEditorContent(role) {
    const roleOptions = Object.keys(permissions);
    return `
      <p class="workspace-dialog-eyebrow">ACCESS CONTROL</p><h2 id="workspace-dialog-title">Manage Permissions</h2>
      <p class="workspace-dialog-description">Update a role’s demo capabilities for this session.</p>
      <form id="workspace-action-form" data-action-type="permissions">
        <label>Role<select name="role" id="workspace-permission-role">${roleOptions.map((item) => `<option${item === role ? ' selected' : ''}>${escapeHtml(item)}</option>`).join('')}</select></label>
        <fieldset class="workspace-permission-options"><legend>Allowed actions</legend>${PERMISSION_NAMES.map((permission) => `<label><input type="checkbox" name="permissions" value="${escapeHtml(permission)}"${permissions[role].includes(permission) ? ' checked' : ''}>${escapeHtml(permission)}</label>`).join('')}</fieldset>
        <div class="workspace-dialog-actions"><button type="button" class="workspace-secondary-button" data-close-dialog>Cancel</button><button type="submit" class="workspace-primary-button">Save Permissions</button></div>
      </form>`;
  }

  function submitAction(form) {
    const data = new FormData(form);
    const type = form.dataset.actionType;
    if (type === 'invite') {
      const email = String(data.get('email')).trim().toLowerCase();
      if (users.some((user) => user.email.toLowerCase() === email) || invites.some((invite) => invite.email.toLowerCase() === email)) {
        form.querySelector('[name="email"]').setCustomValidity('This email already exists in the demo.');
        form.reportValidity();
        return;
      }
      invites.unshift({ email, role: String(data.get('role')), sent: 'Just now' });
      addActivity(session.displayName, 'created an invitation for', email);
      showToast(`Demo invite created for ${email}`);
    } else if (type === 'create-project') {
      const name = String(data.get('name')).trim();
      const id = `${toSlug(name)}-${Date.now().toString(36)}`;
      const environment = String(data.get('environment'));
      projects.unshift({
        id,
        name,
        owner: String(data.get('owner')).trim(),
        mapCode: `${environment.slice(0, 2).toUpperCase()}-${String(projects.length + 1).padStart(4, '0')}`,
        environment,
        features: 0,
        members: 1,
        pois: 0,
        updated: 'Just now',
        tone: ['blue', 'green', 'purple', 'amber', 'cyan'][projects.length % 5],
      });
      addActivity(session.displayName, 'created project', name, environment);
      showToast(`${name} added to this demo session`);
    } else if (type === 'assign') {
      const userId = String(data.get('userId'));
      const projectId = String(data.get('projectId'));
      if (assignments.some((assignment) => assignment.userId === userId && assignment.projectId === projectId)) {
        const error = form.querySelector('#workspace-form-error');
        error.textContent = 'This user is already assigned to that project.';
        return;
      }
      const role = String(data.get('role'));
      assignments.push({ userId, projectId, role });
      const user = getUser(userId);
      const project = getProject(projectId);
      addActivity(session.displayName, `assigned ${user.name} as ${role} to`, project.name, project.environment);
      showToast(`${user.name} assigned to ${project.name}`);
    } else if (type === 'permissions') {
      const role = String(data.get('role'));
      permissions[role] = data.getAll('permissions').map(String);
      addActivity(session.displayName, 'updated permissions for', role);
      showToast(`${role} permissions updated for this session`);
    }
    dialog.close();
    renderContent();
  }

  shell.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.matches('[data-tab]')) {
      activeTab = button.dataset.tab;
      projectEnvironment = 'All';
      globalSearch = '';
      globalSearchInput.value = '';
      shell.classList.remove('menu-open');
      renderContent();
    } else if (button.matches('[data-open-tab]') && button.dataset.openTab) {
      activeTab = button.dataset.openTab;
      if (activeTab === 'environments') projectEnvironment = 'All';
      renderContent();
    } else if (button.matches('[data-environment]')) {
      activeTab = 'projects';
      projectEnvironment = button.dataset.environment;
      renderContent();
    } else if (button.matches('[data-project]')) {
      openProject(button.dataset.project);
    } else if (button.matches('[data-user]')) {
      openUser(button.dataset.user);
    } else if (button.matches('[data-action]')) {
      openActionDialog(button.dataset.action);
    } else if (button.matches('[data-edit-role]')) {
      openActionDialog('permissions', button.dataset.editRole);
    } else if (button.matches('[data-close-dialog]')) {
      dialog.close();
    } else if (button.id === 'workspace-notifications') {
      showToast(isAdmin && invites.length ? `${invites.length} pending demo invitations` : 'No new project notifications');
    } else if (button.id === 'workspace-profile') {
      showToast(`${session.displayName} · ${isAdmin ? 'Super Admin' : 'Project User'}`);
    } else if (button.id === 'workspace-menu-toggle') {
      shell.classList.toggle('menu-open');
    } else if (button.id === 'workspace-theme-setting') {
      container.querySelector('#local-demo-theme')?.click();
    } else if (button.id === 'workspace-signout') {
      clearLocalDemoSession();
      window.location.assign('/');
    }
  });

  shell.addEventListener('input', (event) => {
    if (event.target.id === 'workspace-global-search') {
      globalSearch = event.target.value;
      renderContent();
      globalSearchInput.focus();
      globalSearchInput.setSelectionRange(globalSearch.length, globalSearch.length);
    }
  });

  shell.addEventListener('change', (event) => {
    if (event.target.id === 'workspace-env-filter') {
      projectEnvironment = event.target.value;
      renderContent();
    } else if (event.target.id === 'workspace-feature-filter') {
      projectFeatureFilter = event.target.value;
      renderContent();
    } else if (event.target.id === 'workspace-permission-role') {
      const form = event.target.closest('form');
      const role = event.target.value;
      form.querySelectorAll('[name="permissions"]').forEach((checkbox) => {
        checkbox.checked = permissions[role].includes(checkbox.value);
      });
    }
  });

  shell.addEventListener('submit', (event) => {
    if (event.target.id !== 'workspace-action-form') return;
    event.preventDefault();
    submitAction(event.target);
  });

  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  syncNotificationCount();
  renderContent();
}
