import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { projectEnvironment, validateProjectEnvironment } from '../src/config/project-environment.js';

test('environments accept only the supported choices and warn for unclassified projects', () => {
  for (const value of ['poc', 'testing', 'production']) assert.equal(validateProjectEnvironment(value), value);
  assert.throws(() => validateProjectEnvironment('live'));
  assert.equal(projectEnvironment(null), 'production');
  assert.equal(projectEnvironment(' Production '), 'production');
});

test('migration classifies existing projects as Production and persists environment changes', async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE TABLE public.navme_logins (id integer PRIMARY KEY); INSERT INTO public.navme_logins VALUES (1);");
    await db.exec(await readFile(new URL('../supabase/migrations/20261116180928_add_project_environment.sql', import.meta.url), 'utf8'));
    assert.equal((await db.query('SELECT environment FROM public.navme_logins WHERE id=1')).rows[0].environment, 'production');
    await db.exec('INSERT INTO public.navme_logins (id) VALUES (2)');
    assert.equal((await db.query('SELECT environment FROM public.navme_logins WHERE id=2')).rows[0].environment, 'poc');
    for (const environment of ['testing', 'production', 'poc']) {
      await db.query('UPDATE public.navme_logins SET environment=$1 WHERE id=1', [environment]);
      assert.equal((await db.query('SELECT environment FROM public.navme_logins WHERE id=1')).rows[0].environment, environment);
    }
    await assert.rejects(db.query('UPDATE public.navme_logins SET environment=$1 WHERE id=1', ['live']), /check constraint/);
    await assert.rejects(db.exec('UPDATE public.navme_logins SET environment=NULL WHERE id=1'), /not-null constraint/);
  } finally {
    await db.close();
  }
});

test('Production requires a fresh checked acknowledgement; Go Back and dismissal deny entry', async () => {
  // Exercise the real dialog handlers without requiring a browser or CSS loader.
  class Element extends EventTarget {
    checked = false;
    disabled = false;
    isConnected = true;
    setAttribute() {}
    focus() { this.focused = true; }
    showModal() { this.open = true; }
    close() { this.open = false; this.dispatchEvent(new Event('close')); }
    remove() { this.isConnected = false; }
    querySelector(selector) { return this.controls[selector]; }
  }
  const previousDocument = globalThis.document;
  const focus = new Element();
  const dialogs = [];
  globalThis.document = {
    activeElement: focus,
    body: { appendChild: (dialog) => dialogs.push(dialog) },
    createElement() {
      const dialog = new Element();
      const proceed = new Element();
      proceed.disabled = true;
      dialog.controls = { input: new Element(), '[data-continue]': proceed, '[data-back]': new Element() };
      return dialog;
    },
  };
  try {
    const source = (await readFile(new URL('../src/ui/production-warning.js', import.meta.url), 'utf8'))
      .replace("'../config/project-environment.js'", JSON.stringify(new URL('../src/config/project-environment.js', import.meta.url).href))
      .replace("import '../styles/production-warning.css';", '');
    const { confirmProductionProject } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
    assert.equal(await confirmProductionProject('poc'), true);
    assert.equal(await confirmProductionProject('testing'), true);
    assert.equal(dialogs.length, 0);
    const first = confirmProductionProject('production');
    let dialog = dialogs.at(-1);
    const checkbox = dialog.controls.input;
    const proceed = dialog.controls['[data-continue]'];
    assert.equal(proceed.disabled, true);
    proceed.dispatchEvent(new Event('click'));
    assert.equal(dialog.open, true);
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    assert.equal(proceed.disabled, false);
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event('change'));
    assert.equal(proceed.disabled, true);
    checkbox.checked = true;
    checkbox.dispatchEvent(new Event('change'));
    proceed.dispatchEvent(new Event('click'));
    assert.equal(await first, true);
    assert.equal(focus.focused, true);
    const second = confirmProductionProject('production');
    dialog = dialogs.at(-1);
    assert.equal(dialog.controls.input.checked, false);
    assert.equal(dialog.controls['[data-continue]'].disabled, true);
    dialog.controls['[data-back]'].dispatchEvent(new Event('click'));
    assert.equal(await second, false);
    const third = confirmProductionProject(null);
    dialogs.at(-1).close();
    assert.equal(await third, false);
  } finally {
    globalThis.document = previousDocument;
  }
});
