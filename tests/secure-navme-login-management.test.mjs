import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('secure login migration supports admin RPCs and blocks direct anonymous writes', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE TABLE public.navme_accounts (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL,
        password text NOT NULL,
        display_name text,
        is_superadmin boolean NOT NULL DEFAULT false,
        is_active boolean NOT NULL DEFAULT true,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE UNIQUE INDEX navme_accounts_email_ci_idx ON public.navme_accounts (lower(trim(email)));
      CREATE TABLE public.navme_project_members (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        account_id uuid,
        poi_type text,
        role text,
        created_by uuid,
        is_active boolean DEFAULT true
      );
      CREATE TABLE public.navme_logins (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email text NOT NULL,
        password text NOT NULL,
        poi_type text NOT NULL,
        environment text NOT NULL,
        map_code text,
        client_id text,
        client_secret text,
        created_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.navme_project_features (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        poi_type text UNIQUE,
        people_search boolean,
        save_location boolean,
        block_enabled boolean,
        mini3d_gta_embed boolean,
        custom_media boolean,
        assistant boolean,
        snapshot boolean,
        whatsapp boolean,
        feedback boolean,
        languages boolean,
        fps_display boolean,
        localization_display boolean,
        navme_robo_companion boolean,
        facilities boolean,
        treasure boolean,
        guided_tours boolean,
        matterport_navigation boolean DEFAULT false,
        companion_model text DEFAULT 'guidebot',
        walkthrough_mode text DEFAULT 'walkthrough_first',
        updated_at timestamptz DEFAULT now()
      );
      CREATE TABLE public.navme_tenant_languages (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        poi_type text NOT NULL,
        lang_code text NOT NULL,
        native_label text NOT NULL,
        is_enabled boolean NOT NULL,
        sort_order integer NOT NULL,
        UNIQUE (poi_type, lang_code)
      );
      INSERT INTO public.navme_logins (email, password, poi_type, environment)
      VALUES ('superadmin@navme.space', 'test-admin-password', 'Superadmin', 'production');
    `);

    await db.exec(
      await readFile(
        new URL('../supabase/migrations/20261201170000_secure_navme_login_management.sql', import.meta.url),
        'utf8',
      ),
    );

    const auth = await db.query(
      `SELECT is_superadmin FROM public.authenticate_navme_account($1, $2)`,
      ['superadmin@navme.space', 'test-admin-password'],
    );
    assert.equal(auth.rows[0].is_superadmin, true);

    await db.exec('SET ROLE anon');
    await assert.rejects(
      db.exec(`
        INSERT INTO public.navme_logins (email, password, poi_type, environment)
        VALUES ('tenant@example.com', 'tenant-password', 'Tenant', 'poc')
      `),
      /permission denied/,
    );
    const created = await db.query(
      `SELECT id FROM public.admin_create_project_login($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        'superadmin@navme.space',
        'test-admin-password',
        'tenant@example.com',
        'tenant-password',
        'Tenant',
        'poc',
        'map',
        'client',
        'secret',
      ],
    );
    const loginId = created.rows[0].id;
    await assert.rejects(
      db.query('UPDATE public.navme_logins SET email = $1 WHERE id = $2', ['hijack@example.com', loginId]),
      /permission denied/,
    );
    await assert.rejects(
      db.query('DELETE FROM public.navme_logins WHERE id = $1', [loginId]),
      /permission denied/,
    );
    const updatedLogin = await db.query(
      `SELECT email FROM public.admin_update_project_login($1, $2, $3, $4)`,
      [
        'superadmin@navme.space',
        'test-admin-password',
        loginId,
        { email: 'tenant-updated@example.com', environment: 'testing' },
      ],
    );
    assert.equal(created.rows.length, 1);
    assert.equal(updatedLogin.rows[0].email, 'tenant-updated@example.com');
    const legacyAuth = await db.query(
      `SELECT email, poi_type FROM public.authenticate_login_navme($1, $2)`,
      ['tenant-updated@example.com', 'tenant-password'],
    );
    assert.deepEqual(legacyAuth.rows[0], { email: 'tenant-updated@example.com', poi_type: 'Tenant' });

    await db.query(
      `SELECT * FROM public.admin_upsert_project_features($1, $2, $3)`,
      ['superadmin@navme.space', 'test-admin-password', 'Tenant'],
    );
    const languages = await db.query(
      `SELECT * FROM public.admin_init_tenant_languages($1, $2, $3)`,
      ['superadmin@navme.space', 'test-admin-password', 'Tenant'],
    );
    assert.equal(languages.rows.length, 13);

    const updated = await db.query(
      `SELECT lang_code, is_enabled FROM public.admin_upsert_tenant_language($1, $2, $3, $4, $5)`,
      ['superadmin@navme.space', 'test-admin-password', 'Tenant', 'es', true],
    );
    assert.equal(updated.rows[0].is_enabled, true);

    await db.query(
      `SELECT public.admin_delete_project_features($1, $2, $3)`,
      ['superadmin@navme.space', 'test-admin-password', 'Tenant'],
    );
    await db.query(
      `SELECT * FROM public.admin_upsert_project_experience_urls($1, $2, $3, $4, $5)`,
      ['superadmin@navme.space', 'test-admin-password', 'Tenant', 'https://example.test', 'https://white.example.test'],
    );
    const assigned = await db.query(
      `SELECT poi_type, role FROM public.admin_assign_project_admin($1, $2, $3, $4, $5, $6)`,
      [
        'superadmin@navme.space',
        'test-admin-password',
        'Tenant',
        'admin@example.com',
        'project-password',
        'Project Admin',
      ],
    );
    assert.deepEqual(assigned.rows[0], { poi_type: 'Tenant', role: 'project_admin' });
    const projectAuth = await db.query(
      `SELECT role, poi_type FROM public.authenticate_navme_account($1, $2)`,
      ['admin@example.com', 'project-password'],
    );
    assert.deepEqual(projectAuth.rows[0], { role: 'project_admin', poi_type: 'Tenant' });

    const deletedLogin = await db.query(
      `SELECT public.admin_delete_project_login($1, $2, $3) AS deleted`,
      ['superadmin@navme.space', 'test-admin-password', loginId],
    );
    assert.equal(deletedLogin.rows[0].deleted, true);
    await db.exec('RESET ROLE');
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.navme_project_features')).rows[0].n, 1);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.navme_tenant_languages')).rows[0].n, 0);
    assert.equal((await db.query('SELECT count(*)::int AS n FROM public.navme_logins')).rows[0].n, 1);
  } finally {
    await db.close();
  }
});
