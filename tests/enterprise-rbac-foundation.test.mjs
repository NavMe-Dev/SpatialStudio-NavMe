import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

const migration = await readFile(new URL(
  '../supabase/migrations/20261207074414_enterprise_rbac_foundation.sql', import.meta.url,
), 'utf8');

const adminId = '00000000-0000-4000-8000-000000000001';
const activeId = '00000000-0000-4000-8000-000000000002';
const inactiveId = '00000000-0000-4000-8000-000000000003';

for (const projectIdType of ['bigint', 'uuid']) {
  test(`additive RBAC foundation preserves legacy access with ${projectIdType} project IDs`, async () => {
    const db = new PGlite();
    const id = (n) => projectIdType === 'uuid' ? `00000000-0000-4000-9000-${String(n).padStart(12, '0')}` : n;
    try {
      await db.exec(`
        create role anon;
        create role authenticated;
        create table public.navme_accounts (id uuid primary key, is_superadmin boolean, is_active boolean);
        create table public.navme_logins (id ${projectIdType} primary key, email text, poi_type text, environment text);
        create table public.navme_project_members (account_id uuid, poi_type text, role text, is_active boolean, created_by uuid, created_at timestamptz default now());
        create unique index legacy_one_active on public.navme_project_members (account_id) where is_active;
        insert into public.navme_accounts values ('${adminId}',true,true), ('${activeId}',false,true), ('${inactiveId}',false,false);
        insert into public.navme_project_members (account_id,poi_type,role,is_active,created_by) values
          ('${activeId}',' library ','project_admin',true,'${adminId}'),
          ('${inactiveId}','Library','sub_admin',true,'${adminId}');
      `);
      for (const [n, name, environment] of [[1, 'Library', 'testing'], [2, 'Museum', null], [3, 'Archive', 'poc'], [4, ' archive ', 'testing']]) {
        await db.query('insert into public.navme_logins values ($1,$2,$3,$4)', [id(n), `owner${n}@example.test`, name, environment]);
      }
      const legacy = await db.query('select * from public.navme_project_members order by account_id');
      await db.exec(migration);
      assert.deepEqual((await db.query('select * from public.navme_project_members order by account_id')).rows, legacy.rows);
      assert.deepEqual((await db.query('select poi_type,environment_code from navme_rbac.project_environments order by poi_type')).rows, [
        { poi_type: 'Library', environment_code: 'testing' }, { poi_type: 'Museum', environment_code: 'production' },
      ]);
      assert.deepEqual((await db.query('select account_id,role_code from navme_rbac.global_roles')).rows, [{ account_id: adminId, role_code: 'superadmin' }]);
      const { rows: memberships } = await db.query('select account_id,is_active,role_code,allow_production_write from navme_rbac.project_memberships order by account_id');
      assert.deepEqual(memberships, [
        { account_id: activeId, is_active: true, role_code: 'admin', allow_production_write: false },
        { account_id: inactiveId, is_active: false, role_code: 'legacy_sub_admin', allow_production_write: false },
      ]);
      const { rows: [museum] } = await db.query("select id from navme_rbac.project_environments where poi_type = 'Museum'");
      const assign = (role) => db.query('insert into navme_rbac.project_memberships (account_id,project_environment_id,role_code) values ($1,$2,$3)', [activeId, museum.id, role]);
      await assert.rejects(assign('superadmin'), { code: '23503' });
      await assign('viewer');
      await assert.rejects(assign('developer'), { code: '23505' });
      await db.query('insert into public.navme_logins values ($1,$2,$3,$4)', [id(5), 'poc@example.test', 'Museum POC', 'poc']);
      const { rows: [poc] } = await db.query(`insert into navme_rbac.project_environments
        (deployment_login_id, project_login_id, environment_code, poi_type)
        values ($1,$2,'poc','Museum POC') returning id`, [id(5), id(2)]);
      await db.query(`insert into navme_rbac.project_memberships (account_id,project_environment_id,role_code)
        values ($1,$2,'developer')`, [activeId, poc.id]);
      assert.equal((await db.query(`select count(*)::int as count from navme_rbac.project_memberships
        where account_id=$1 and is_active`, [activeId])).rows[0].count, 3);
      assert.equal((await db.query("select count(*)::int as count from navme_rbac.role_permissions where role_code = 'viewer' and permission_code in ('PROJECT_EDIT','PROJECT_DELETE','MAP_UPLOAD')")).rows[0].count, 0);
      for (const role of ['anon', 'authenticated']) {
        await db.exec(`set role ${role}`);
        await assert.rejects(db.query('select * from navme_rbac.project_memberships'), { code: '42501' });
        await db.exec('reset role');
      }
    } finally {
      await db.close();
    }
  });
}
