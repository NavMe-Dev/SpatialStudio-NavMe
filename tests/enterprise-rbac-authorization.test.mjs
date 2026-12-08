import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migrations = await Promise.all([
  '20261207074414_enterprise_rbac_foundation.sql',
  '20261207075046_enterprise_rbac_authorization.sql',
  '20261207080043_enterprise_rbac_management.sql',
  '20261207155405_sync_project_team_access.sql',
  '20261208062637_open_assigned_project.sql',
  '20261208071728_register_project_deployments_and_editors.sql',
].map((name) => readFile(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')));
const matterportReadMigration = await readFile(new URL(
  '../supabase/migrations/20261208082101_read_authorized_matterport_map.sql', import.meta.url), 'utf8');

const member = '00000000-0000-4000-8000-000000000001';
const owner = '00000000-0000-4000-8000-000000000002';

test('RBAC endpoints authenticate accounts, enforce scoped permissions, and recheck revocation', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create table public.navme_accounts (
        id uuid primary key, email text not null, password text not null,
        display_name text, updated_at timestamptz default now(),
        is_superadmin boolean not null default false, is_active boolean not null default true
      );
      alter table public.navme_accounts alter column id set default gen_random_uuid();
      create unique index rbac_test_email on public.navme_accounts (lower(btrim(email)));
      create table public.navme_logins (id bigint primary key, email text, poi_type text, environment text,
        password text, map_code text, client_id text, client_secret text, created_at timestamptz default now());
      create table public.navme_project_features (poi_type text not null, media boolean, updated_at timestamptz default now());
      create table public.navme_media (id bigint primary key, poi_type text, media_type text, mime_type text,
        media_url text, is_active boolean, created_at timestamptz default now());
      insert into public.navme_media (id,poi_type,media_type,mime_type,media_url,is_active) values
        (1,'Library','model','application/vnd.matterport.space','https://my.matterport.com/show/?m=ActiveFixture',true),
        (2,'Library','model','application/vnd.matterport.space','https://my.matterport.com/show/?m=InactiveFixture',false),
        (3,'Unassigned','matterport',null,'https://my.matterport.com/show/?m=OtherFixture',true);
      alter table public.navme_media enable row level security;
      grant select on public.navme_media to anon;
      create table public.navme_project_members (id uuid primary key default gen_random_uuid(), account_id uuid, poi_type text, role text, is_active boolean, created_by uuid, created_at timestamptz default now());
      create function public.verify_navme_account(p_email text, p_password text) returns uuid
      language sql stable security definer set search_path = '' as $$
        select id from public.navme_accounts where email=p_email and password=p_password and is_active
      $$;
      revoke all on function public.verify_navme_account(text,text) from public, anon, authenticated;
      create function public.verify_navme_superadmin(p_email text, p_password text) returns boolean
      language sql stable security definer set search_path='' as $$ select exists (
        select 1 from public.navme_accounts where email=p_email and password=p_password and is_active and is_superadmin)
      $$;
      insert into public.navme_accounts (id,email,password,is_superadmin) values
        ('${member}','member@example.test','fixture',false), ('${owner}','owner@example.test','fixture',true);
      insert into public.navme_logins (id,email,poi_type,environment) values
        (1,'library@example.test','Library','testing'), (2,'museum@example.test','Museum','production'),
        (3,'exhibit@example.test','Exhibit','poc'), (4,'private@example.test','Unassigned','testing');
    `);
    for (const sql of migrations.slice(0, -1)) await db.exec(sql);
    await db.exec("insert into public.navme_logins (id,email,poi_type,environment) values (5,'late@example.test','Late Project','testing')");
    await db.exec(migrations.at(-1));
    await db.exec(matterportReadMigration);
    assert.equal((await db.query("select environment_code from navme_rbac.project_environments where deployment_login_id=5")).rows[0]?.environment_code, 'testing');
    await db.exec('delete from public.navme_logins where id=5');
    const { rows } = await db.query('select id,poi_type from navme_rbac.project_environments');
    const ids = Object.fromEntries(rows.map(({ id, poi_type: poi }) => [poi, id]));
    await db.query(`insert into navme_rbac.project_memberships (account_id,project_environment_id,role_code)
      values ($1,$2,'developer'), ($1,$3,'developer'), ($1,$4,'viewer')`, [member, ids.Library, ids.Museum, ids.Exhibit]);
    await db.exec("insert into navme_rbac.role_permissions values ('developer','ROLE_MANAGE')");

    const list = (email = 'member@example.test', password = 'fixture') => db.query(
      'select poi_type, environment_code, role_code, permissions from public.rbac_list_my_projects($1,$2)', [email, password]);
    const check = (poi, permission) => db.query(
      'select public.rbac_check_my_project_permission($1,$2,$3,$4) as allowed',
      ['member@example.test', 'fixture', ids[poi], permission]);
    const openProject = (name, password = 'fixture') => db.query(
      'select public.rbac_open_assigned_project($1,$2,$3) as project', ['member@example.test', password, name]);
    const manage = async (action, payload, email = 'owner@example.test') => (await db.query(
      'select public.rbac_admin_manage($1,$2,$3,$4) as result', [email, 'fixture', action, JSON.stringify(payload)],
    )).rows[0].result;

    // Match the writes made by Add Project Admin and replacing the primary admin.
    const addTeamAdmin = (accountId) => db.query(`insert into public.navme_project_members
      (account_id,poi_type,role,is_active,created_by) values ($1,'Unassigned','project_admin',true,$2)
      returning id`, [accountId, owner]);
    const originalAdmin = (await addTeamAdmin(member)).rows[0].id;
    assert.equal((await check('Unassigned', 'PROJECT_EDIT')).rows[0].allowed, true);
    await db.exec("update public.navme_logins set map_code='MAP_TEST' where id=4");
    await db.exec("insert into public.navme_project_features (poi_type,media) values ('Unassigned',true)");
    const opened = (await openProject('Unassigned')).rows[0].project;
    assert.equal(opened.map_code, 'MAP_TEST');
    assert.equal(opened.features.media, true);
    assert.equal(opened.account_id, member);
    assert.ok(!Object.hasOwn(opened, 'password'));
    await assert.rejects(openProject('Exhibit'), { code: 'PT403' });
    await assert.rejects(openProject('Unassigned', 'wrong'), { code: 'PT401' });
    await db.query('update public.navme_project_members set is_active=false where id=$1', [originalAdmin]);
    await assert.rejects(check('Unassigned', 'PROJECT_VIEW'), { code: 'PT403' });
    const getSpace = (poi, email = 'member@example.test', password = 'fixture') => db.query(
      'select media_url from public.project_get_matterport_map($1,$2,$3)', [email, password, poi]);
    await db.exec('set role anon');
    assert.deepEqual((await db.query('select id from public.navme_media')).rows, []);
    assert.deepEqual((await getSpace(' library ')).rows, [
      { media_url: 'https://my.matterport.com/show/?m=ActiveFixture' },
    ]);
    assert.equal((await getSpace('Unassigned', 'owner@example.test')).rows.length, 1);
    await assert.rejects(getSpace('Unassigned'), { code: 'PT403' });
    await assert.rejects(getSpace('Library', 'member@example.test', ''), { code: 'PT401' });
    await db.exec('reset role');
    const nextAdmin = (await addTeamAdmin(member)).rows[0].id;
    const syncedAssignment = (await manage('overview', {})).assignments.find((item) => item.legacy_member_id === nextAdmin);
    assert.equal(syncedAssignment.project_environment_id, ids.Unassigned);
    await manage('revoke_assignment', { assignment_id: syncedAssignment.id });
    await assert.rejects(openProject('Unassigned'), { code: 'PT403' });
    await db.query('update public.navme_project_members set is_active=true where id=$1', [nextAdmin]);
    await assert.rejects(check('Unassigned', 'PROJECT_VIEW'), { code: 'PT403' });

    await db.exec('set role anon');
    await db.exec("select set_config('request.method', 'GET', false)");
    await assert.rejects(list(), { code: 'PT405' });
    await db.exec("select set_config('request.method', 'POST', false)");
    const projects = (await list()).rows;
    assert.deepEqual(projects.map(({ poi_type: poi }) => poi).sort(), ['Exhibit', 'Library', 'Museum']);
    assert.equal(projects.find((p) => p.poi_type === 'Exhibit').role_code, 'viewer');
    assert.equal((await list('owner@example.test')).rows.length, 4);
    await assert.rejects(list('member@example.test', 'wrong'), { code: 'PT401' });
    assert.equal((await check('Library', 'MAP_UPLOAD')).rows[0].allowed, true);
    await assert.rejects(check('Library', 'ROLE_MANAGE'), { code: 'PT403' });
    await assert.rejects(check('Museum', 'PROJECT_EDIT'), { code: 'PT403' });
    await assert.rejects(check('Exhibit', 'PROJECT_DELETE'), { code: 'PT403' });
    await assert.rejects(check('Unassigned', 'PROJECT_VIEW'), { code: 'PT403' });
    await assert.rejects(check('Library', null), { code: 'PT403' });
    await assert.rejects(db.query('select * from navme_rbac.effective_project_access($1)', [owner]), { code: '42501' });
    await assert.rejects(db.query('select * from navme_rbac.project_memberships'), { code: '42501' });
    await assert.rejects(manage('overview', {}, 'member@example.test'), { code: 'PT403' });
    const overview = await manage('overview', {});
    assert.equal(overview.users.length, 2);
    assert.ok(overview.users.every((user) => !Object.hasOwn(user, 'password')));
    const invitation = await manage('invite', { email: 'new@example.test' });
    assert.match(invitation.token, /^[a-f0-9]{64}$/);
    const redeem = () => db.query('select public.rbac_accept_invitation($1,$2,$3) as accepted', [invitation.token, 'new fixture password', 'New Member']);
    assert.equal((await redeem()).rows[0].accepted, true);
    await assert.rejects(redeem(), { code: 'PT403' });
    const accountId = (await manage('overview', {})).users.find((user) => user.email === 'new@example.test').id;
    assert.deepEqual((await list('new@example.test', 'new fixture password')).rows, []);
    await assert.rejects(manage('set_platform_admin', { account_id: owner, is_superadmin: false }), { code: 'PT403' });
    await manage('set_platform_admin', { account_id: accountId, is_superadmin: true });
    assert.equal((await list('new@example.test', 'new fixture password')).rows.length, 4);
    await manage('set_platform_admin', { account_id: accountId, is_superadmin: false });
    assert.deepEqual((await list('new@example.test', 'new fixture password')).rows, []);
    await assert.rejects(manage('save_project_role', { role_code: 'viewer', label: 'Viewer', permissions: ['PROJECT_VIEW', 'PROJECT_EDIT'] }), { code: '22023' });
    await manage('save_project_role', { role_code: 'floor_reader', label: 'Floor reader', permissions: ['PROJECT_VIEW', 'FLOOR_VIEW'] });
    const batch = { account_id: accountId, projects: [{ project_environment_id: ids.Library, role_code: 'floor_reader' }, { project_environment_id: ids.Exhibit, role_code: 'admin' }] };
    await manage('assign_projects', batch);
    await manage('assign_projects', batch);
    const after = await manage('overview', {});
    const assigned = after.assignments.filter((assignment) => assignment.account_id === accountId);
    assert.equal(assigned.length, 2);
    assert.equal(after.audit.filter((event) => event.action === 'assign_projects').length, 2);
    await manage('revoke_assignment', { assignment_id: assigned[0].id });
    assert.equal((await list('new@example.test', 'new fixture password')).rows.length, 1);
    await manage('update_user', { account_id: accountId, display_name: 'New Member', is_active: false });
    await assert.rejects(list('new@example.test', 'new fixture password'), { code: 'PT401' });
    await db.exec('reset role');

    await db.exec(`
      insert into public.navme_logins (id,email,poi_type,environment,map_code)
      values (6,'testing-two@example.test','Testing 2','testing','MAP_2');
      update public.navme_accounts set is_active=true where email='new@example.test';
      insert into public.navme_accounts (email,password) values ('second-admin@example.test','fixture');
    `);
    const team = await manage('overview', {});
    const development = team.projects.find(({ poi_type: name }) => name === 'Testing 2').project_environment_id;
    for (const [email, role] of [['member@example.test', 'admin'], ['second-admin@example.test', 'admin'], ['new@example.test', 'developer']]) {
      await manage('assign_projects', {
        account_id: team.users.find((user) => user.email === email).id,
        projects: [{ project_environment_id: development, role_code: role }],
      });
      const result = await db.query('select public.rbac_open_assigned_project($1,$2,$3) as project',
        [email, email === 'new@example.test' ? 'new fixture password' : 'fixture', 'Testing 2']);
      assert.equal(result.rows[0].project.role_code, role);
      assert.equal(result.rows[0].project.map_code, 'MAP_2');
    }
    await db.exec("update public.navme_logins set environment='production' where id=6");
    await assert.rejects(openProject('Testing 2'), { code: 'PT403' });

    await db.query(`update navme_rbac.project_memberships set allow_production_write=true
      where account_id=$1 and project_environment_id=$2`, [member, ids.Museum]);
    assert.equal((await check('Museum', 'PROJECT_EDIT')).rows[0].allowed, true);
    await db.exec("update public.navme_logins set environment='poc' where id=1");
    await assert.rejects(check('Library', 'PROJECT_VIEW'), { code: 'PT403' });
    await assert.rejects(getSpace('Library'), { code: 'PT403' });
    await db.query('update navme_rbac.project_memberships set is_active=false where project_environment_id=$1', [ids.Museum]);
    await assert.rejects(check('Museum', 'PROJECT_VIEW'), { code: 'PT403' });
    await db.exec("update public.navme_logins set email='member@example.test', password='fixture' where id=1");
    const legacy = () => db.query("select * from public.authenticate_login_navme('member@example.test','fixture')");
    assert.equal((await legacy()).rows.length, 1);
    await db.query('update public.navme_accounts set is_active=false where id=$1', [member]);
    await assert.rejects(list(), { code: 'PT401' });
    assert.deepEqual((await legacy()).rows, []);
    await db.query('update public.navme_accounts set is_superadmin=false where id=$1', [owner]);
    assert.deepEqual((await list('owner@example.test')).rows, []);
  } finally {
    await db.close();
  }
});
