import { getSuperadminSession } from '../config/superadmin.js';
import { acceptRbacInvitation, manageRbacAccess } from '../services/supabase.js';
import { iconAdd, iconBox, iconUsers } from './icons.js';
import '../styles/rbac-management.css';

const environmentLabel = { production: 'Production', testing: 'Development', poc: 'POC' };

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function errorMessage(error) {
  if (error.code === 'PGRST202') return 'The RBAC management migration is required before this page can load.';
  if (error.status === 401 || error.status === 403) return 'Your account does not have access to complete this request.';
  if (error.code === '23505') return 'This account or assignment already exists.';
  return 'The request could not be completed. Check your entries and try again.';
}

export async function ensureProjectTeamAssignment(credentials, project, accountId, roleCode) {
  const { projects, assignments } = await manageRbacAccess(credentials, 'overview');
  const deployment = projects.find((row) => String(row.deployment_id) === String(project.id));
  if (!deployment || !accountId) throw new Error('The account was saved, but its project assignment could not be confirmed.');
  if (assignments.some((row) => row.account_id === accountId && row.project_environment_id === deployment.project_environment_id)) return;
  await manageRbacAccess(credentials, 'assign_projects', {
    account_id: accountId,
    projects: [{ project_environment_id: deployment.project_environment_id, role_code: roleCode }],
  });
}

export async function initProjectAssignments(container, project) {
  const credentials = getSuperadminSession();
  const request = document.createElement('div');
  request.className = 'rbac-management rbac-project-team';
  container.replaceChildren(request);
  const showError = (error) => {
    request.textContent = errorMessage(error);
  };
  request.textContent = 'Loading assigned users…';
  if (!credentials) return;
  try {
    const { users, projects, assignments, roles } = await manageRbacAccess(credentials, 'overview');
    if (!request.isConnected) return;
    const deployment = projects.find((row) => String(row.deployment_id) === String(project.id));
    if (!deployment) {
      request.textContent = 'This project is not registered for role assignments yet. The project registration database update is required.';
      return;
    }
    const people = new Map(users.map((user) => [user.id, user]));
    const roleNames = new Map(roles.map((role) => [role.code, role.label]));
    const members = assignments.filter((row) => row.project_environment_id === deployment.project_environment_id);
    const eligible = users.filter((user) => user.is_active && !user.is_superadmin);
    const activeAdmins = members.filter((member) => member.role_code === 'admin' && people.get(member.account_id)?.is_active).length;
    request.innerHTML = `
      <div class="rbac-team-metrics">
        <div><span class="access-settings-icon" aria-hidden="true">${iconUsers()}</span><span><strong>${members.length}</strong><small>Assigned Users</small></span></div>
        <div><span class="access-settings-icon" aria-hidden="true">${iconUsers()}</span><span><strong>${activeAdmins}</strong><small>Active Admins</small></span></div>
        <div><span class="access-settings-icon" aria-hidden="true">${iconBox()}</span><span><strong>${html(environmentLabel[deployment.environment_code])}</strong><small>Environment</small></span></div>
      </div>
      <div class="rbac-assigned-card">
      <header class="rbac-assigned-header">
        <span class="access-settings-icon" aria-hidden="true">${iconUsers()}</span>
        <div><h3>Assigned Users</h3><p>Manage the users and roles that have access to this project.</p></div>
        <button type="button" class="access-save-btn" data-focus-assignment>${iconAdd()} Assign User</button>
      </header>
      ${members.length ? `<div class="workspace-table-scroll"><table class="workspace-table">
        <thead><tr><th scope="col">User</th><th scope="col">Project role</th><th scope="col">Status</th><th scope="col">Access</th></tr></thead>
        <tbody>${members.map((member) => {
          const user = people.get(member.account_id);
          const name = user?.display_name || user?.email || 'Unknown account';
          const initials = name.split(/[. @_-]+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
          return `<tr><td><div class="rbac-member"><span class="rbac-member-avatar" aria-hidden="true">${html(initials)}</span>
            <span><strong>${html(name)}</strong>${user?.display_name ? `<br><small>${html(user.email)}</small>` : ''}</span></div></td>
            <td><span class="rbac-member-role">${html(roleNames.get(member.role_code) || member.role_code)}</span></td>
            <td><span class="rbac-member-status${user?.is_active ? ' is-active' : ''}">${user?.is_active ? 'Active' : 'Account inactive'}</span></td>
            <td><button class="workspace-link-button" type="button" data-revoke="${html(member.id)}">Revoke</button></td></tr>`;
        }).join('')}</tbody></table></div>` : '<p>No users have role assignments for this project.</p>'}
      <form class="rbac-project-assignment-form">
        <label>Existing account <select name="account_id" required><option value="">Select an account</option>${eligible.map((user) => `<option value="${html(user.id)}">${html(user.email)}</option>`).join('')}</select></label>
        <label>Project role <select name="role_code" required><option value="">Select a role</option>${roles.filter((role) => role.code !== 'legacy_sub_admin').map((role) => `<option value="${html(role.code)}">${html(role.label)}</option>`).join('')}</select></label>
        ${deployment.environment_code === 'production' ? '<label><input type="checkbox" name="allow_production_write" /> Allow Production editing</label>' : ''}
        <button class="access-save-btn" type="submit">Assign to this project</button>
      </form>
      <p role="status"></p></div>`;
    request.querySelector('[data-focus-assignment]').addEventListener('click', () => {
      request.querySelector('[name="account_id"]').focus();
    });
    let saving = false;
    async function save(action, data) {
      if (saving) return;
      saving = true;
      const status = request.querySelector('[role="status"]');
      status.textContent = 'Saving project access…';
      try {
        await manageRbacAccess(credentials, action, data);
        if (request.isConnected) await initProjectAssignments(container, project);
      } catch (error) {
        status.textContent = errorMessage(error);
      } finally {
        saving = false;
      }
    }
    request.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      void save('assign_projects', {
        account_id: form.elements.account_id.value,
        projects: [{ project_environment_id: deployment.project_environment_id,
          role_code: form.elements.role_code.value, allow_production_write: Boolean(form.elements.allow_production_write?.checked) }],
      });
    });
    request.addEventListener('click', (event) => {
      const revoke = event.target.closest('[data-revoke]');
      if (revoke && window.confirm('Revoke this user’s access to this project?')) {
        void save('revoke_assignment', { assignment_id: revoke.dataset.revoke });
      }
    });
  } catch (error) {
    showError(error);
  }
}

export async function initRbacManagement(container) {
  const credentials = getSuperadminSession();
  container.innerHTML = `<div class="rbac-management">
    <p id="rbac-status" role="status">Loading access records…</p><div id="rbac-content"></div>
  </div>`;
  const status = container.querySelector('#rbac-status');
  const content = container.querySelector('#rbac-content');
  if (!credentials) {
    status.textContent = 'Sign in as Super Admin to manage access.';
    return;
  }

  let data;
  let busy = false;
  async function refresh() {
    data = await manageRbacAccess(credentials, 'overview');
    const { users, projects, roles, permissions, assignments, audit } = data;
    const accountOptions = users.map((u) => `<option value="${html(u.id)}">${html(u.email)}</option>`).join('');
    const rolesOptions = roles.filter((r) => r.code !== 'legacy_sub_admin')
      .map((r) => `<option value="${html(r.code)}">${html(r.label)}</option>`).join('');
    const projectById = new Map(projects.map((p) => [p.project_environment_id, p]));
    const userById = new Map(users.map((u) => [u.id, u]));
    const roleByCode = new Map(roles.map((r) => [r.code, r.label]));

    content.innerHTML = `<section class="workspace-panel rbac-access-guide"><h2>Manage people and project access</h2>
      <ol><li><strong>Invite a new user</strong> and share the invitation link.</li><li><strong>Assign a project</strong> once the user accepts. Open that project’s Team &amp; Access tab to see its users or assign access there.</li><li><strong>Ask the user to sign in.</strong> Their assignments appear under My Projects.</li></ol>
      <a href="/access">Browse projects</a></section>
    <details class="workspace-panel"><summary>Environment summary</summary><ul>${Object.entries(environmentLabel).map(([code, label]) => {
      const ids = new Set(projects.filter((p) => p.environment_code === code).map((p) => p.project_environment_id));
      const accounts = new Set(assignments.filter((a) => ids.has(a.project_environment_id) && userById.get(a.account_id)?.is_active).map((a) => a.account_id));
      return `<li>${label} · ${ids.size} projects · ${accounts.size} assigned active accounts</li>`;
    }).join('')}</ul></details><div class="rbac-grid">
      <section class="workspace-panel"><h2>Accounts</h2>
        <form data-action="invite"><label>Email <input type="email" name="email" required maxlength="254" /></label>
          <button class="workspace-primary-button" type="submit">Create invitation link</button></form>
        <label id="rbac-invitation-link" hidden>Invitation link <input readonly /></label>
        <details><summary>Edit account details</summary><form data-action="update_user"><label>Account <select name="account_id" required><option value="">Select user</option>${users.filter((u) => !u.is_superadmin).map((u) => `<option value="${html(u.id)}">${html(u.email)}</option>`).join('')}</select></label>
          <label>Display name <input name="display_name" maxlength="120" /></label>
          <label><input type="checkbox" name="is_active" /> Active</label>
          <button class="workspace-primary-button" type="submit">Save account</button></form></details>
        <details><summary>Manage platform administrators</summary><form data-action="set_platform_admin"><label>Platform role account <select name="account_id" required><option value="">Select user</option>${users.filter((u) => u.is_active && u.email.toLowerCase() !== credentials.email.toLowerCase()).map((u) => `<option value="${html(u.id)}">${html(u.email)}</option>`).join('')}</select></label>
          <label>Super Admin access <select name="is_superadmin" required><option value="">Select action</option><option value="true">Grant</option><option value="false">Revoke</option></select></label>
          <button class="workspace-primary-button" type="submit">Save platform role</button></form></details>
        <label>Search accounts <input type="search" id="rbac-user-search" /></label>
        <div class="workspace-table-scroll"><table class="workspace-table"><thead><tr><th scope="col">Account</th><th scope="col">Status</th></tr></thead>
          <tbody>${users.map((u) => `<tr data-user-row><td>${html(u.display_name || u.email)}${u.display_name ? `<br><small>${html(u.email)}</small>` : ''}</td><td>${u.is_active ? 'Active' : 'Inactive'}${u.is_superadmin ? ' · Super Admin' : ''}</td></tr>`).join('')}</tbody></table></div>
      </section>
      <section class="workspace-panel"><h2>Assign projects</h2>
        <form data-action="assign_projects"><label>Account <select name="account_id" required><option value="">Select user</option>${accountOptions}</select></label>
        <fieldset><legend>Select projects and roles</legend>${projects.map((p) => `<fieldset data-project="${html(p.project_environment_id)}">
          <legend>${html(p.poi_type)} · ${html(environmentLabel[p.environment_code])}</legend>
          <label><input type="checkbox" name="selected" /> Assign</label>
          <label>Role <select name="role_code">${rolesOptions}</select></label>
          ${p.environment_code === 'production' ? '<label><input type="checkbox" name="allow_production_write" /> Permit Production writes</label>' : ''}
        </fieldset>`).join('')}</fieldset><button class="workspace-primary-button" type="submit">Save assignments</button></form>
      </section>
    </div>
    <details class="workspace-panel"><summary>Project roles &amp; permissions</summary>
      <label>Load an existing role <select id="rbac-edit-role"><option value="">New role</option>${rolesOptions}</select></label>
      <form data-action="save_project_role"><label>Role code <input name="role_code" pattern="[a-z][a-z0-9_]{1,39}" required /></label>
        <label>Label <input name="label" maxlength="80" required /></label>
        <fieldset><legend>Permissions</legend>${permissions.map((permission) => `<label><input type="checkbox" name="permissions" value="${html(permission)}" ${permission === 'PROJECT_VIEW' ? 'checked required' : ''}/> ${html(permission.toLowerCase().replaceAll('_', ' '))}</label>`).join('')}</fieldset>
        <button class="workspace-primary-button" type="submit">Save role</button></form>
    </details>
    <section class="workspace-panel"><h2>Project assignments</h2>
      <label>Filter assignments <input id="rbac-assignment-search" type="search" placeholder="User, project, environment, role, or status" /></label>
      <div class="workspace-table-scroll"><table class="workspace-table"><thead><tr><th scope="col">User</th><th scope="col">Environment</th><th scope="col">Project</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
      <tbody>${assignments.map((a) => { const p = projectById.get(a.project_environment_id); const u = userById.get(a.account_id); return `<tr data-assignment-row>
        <td>${html(u?.email)}</td><td>${html(environmentLabel[p?.environment_code])}</td><td>${html(p?.poi_type || 'Unavailable')}</td>
        <td>${html(roleByCode.get(a.role_code) || a.role_code)}${a.allow_production_write ? ' · Production write' : ''}</td><td>${u?.is_active ? 'Active' : 'Account inactive'}</td>
        <td><button class="workspace-link-button" type="button" data-revoke="${html(a.id)}">Revoke</button></td></tr>`; }).join('')}</tbody></table></div>
    </section>
    <details class="workspace-panel"><summary>Access activity</summary><ul>${audit.map((event) => `<li>${html(event.action.replaceAll('_', ' '))} · ${html(userById.get(event.actor_account_id)?.email || 'Former account')} · ${html(new Date(event.created_at).toLocaleString())}</li>`).join('')}</ul></details>`;

    const edit = content.querySelector('[data-action="update_user"]');
    edit.elements.account_id.addEventListener('change', () => {
      const user = userById.get(edit.elements.account_id.value);
      edit.elements.display_name.value = user?.display_name || '';
      edit.elements.is_active.checked = Boolean(user?.is_active);
    });
    const roleForm = content.querySelector('[data-action="save_project_role"]');
    content.querySelector('#rbac-edit-role').addEventListener('change', (event) => {
      const role = roles.find((item) => item.code === event.target.value);
      roleForm.elements.role_code.value = role?.code || '';
      roleForm.elements.role_code.readOnly = Boolean(role);
      roleForm.elements.label.value = role?.label || '';
      roleForm.querySelectorAll('[name="permissions"]').forEach((input) => {
        input.checked = role?.permissions.includes(input.value) || input.value === 'PROJECT_VIEW';
      });
    });
    const bindFilter = (id, rowSelector) => {
      const input = content.querySelector(id);
      input.addEventListener('input', () => {
        const filter = input.value.trim().toLowerCase();
        content.querySelectorAll(rowSelector).forEach((row) => { row.hidden = !row.textContent.toLowerCase().includes(filter); });
      });
    };
    bindFilter('#rbac-user-search', '[data-user-row]');
    bindFilter('#rbac-assignment-search', '[data-assignment-row]');
  }

  async function submit(action, payload) {
    if (busy) return;
    busy = true;
    status.textContent = 'Saving…';
    try {
      const result = await manageRbacAccess(credentials, action, payload);
      if (action === 'invite') {
        const url = new URL('/?rbac=invite', window.location.origin);
        url.hash = result.token;
        const field = content.querySelector('#rbac-invitation-link');
        field.querySelector('input').value = url.toString();
        field.hidden = false;
        field.querySelector('input').select();
        status.textContent = 'Invitation created. Share this link with the intended recipient. It expires in 24 hours.';
      } else {
        await refresh();
        status.textContent = 'Access changes saved.';
      }
    } catch (error) {
      status.textContent = errorMessage(error);
    } finally {
      busy = false;
    }
  }

  content.addEventListener('submit', (event) => {
    event.preventDefault();
    const form = event.target;
    const action = form.dataset.action;
    const fields = new FormData(form);
    const values = Object.fromEntries(fields);
    if (action === 'update_user') values.is_active = form.elements.is_active.checked;
    if (action === 'set_platform_admin') {
      if (!window.confirm('Change this account’s platform-wide access?')) return;
      values.is_superadmin = values.is_superadmin === 'true';
    }
    if (action === 'save_project_role') values.permissions = fields.getAll('permissions');
    if (action === 'assign_projects') {
      values.projects = [...form.querySelectorAll('[data-project]')].filter((row) => row.querySelector('[name="selected"]').checked).map((row) => ({
        project_environment_id: row.dataset.project,
        role_code: row.querySelector('[name="role_code"]').value,
        allow_production_write: Boolean(row.querySelector('[name="allow_production_write"]')?.checked),
      }));
      if (!values.projects.length) { status.textContent = 'Select at least one project.'; return; }
    }
    void submit(action, values);
  });
  content.addEventListener('click', (event) => {
    const button = event.target.closest('[data-revoke]');
    if (button && window.confirm('Revoke this project assignment?')) {
      void submit('revoke_assignment', { assignment_id: button.dataset.revoke });
    }
  });
  try {
    await refresh();
    status.textContent = '';
  } catch (error) {
    status.textContent = errorMessage(error);
    if (error.code === 'PGRST202') {
      const link = document.createElement('a');
      link.className = 'workspace-link-button';
      link.href = '/access';
      link.textContent = 'Manage existing projects and members';
      content.replaceChildren(link);
    }
  }
}

export function initRbacInvitation(container) {
  const token = window.location.hash.slice(1);
  if (token) window.history.replaceState(window.history.state, '', '/?rbac=invite');
  container.innerHTML = `<main class="rbac-invitation workspace-panel"><h1>Accept NavMe invitation</h1>
    <p role="status">${token ? '' : 'Open your invitation link to continue.'}</p>
    ${token ? `<form><label>Display name <input name="display_name" autocomplete="name" maxlength="120" /></label>
      <label>New password <input type="password" name="password" autocomplete="new-password" minlength="12" maxlength="256" required /></label>
      <button class="workspace-primary-button" type="submit">Accept invitation</button></form>` : ''}<a href="/">Back to sign in</a></main>`;
  const form = container.querySelector('form');
  const status = container.querySelector('[role="status"]');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await acceptRbacInvitation({ token, password: form.elements.password.value, displayName: form.elements.display_name.value });
      form.reset();
      form.hidden = true;
      status.textContent = 'Invitation accepted. Sign in with your NavMe account.';
    } catch (error) {
      status.textContent = errorMessage(error);
      button.disabled = false;
    }
  });
}
