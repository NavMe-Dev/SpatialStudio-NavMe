// Read-only smoke check for the configured database and local dev server.
process.loadEnvFile('.env.local');
const base = `${process.env.VITE_SUPABASE_URL}/rest/v1/navme_logins`;
const headers = {
  apikey: process.env.VITE_SUPABASE_ANON_KEY,
  Authorization: `Bearer ${process.env.VITE_SUPABASE_ANON_KEY}`,
};
let response = await fetch(`${base}?select=poi_type,environment&limit=1`, { headers });
if (!response.ok) throw new Error(`Environment read: ${response.status}`);
const rows = await response.json();
response = await fetch(`${base}?select=environment&poi_type=eq.${encodeURIComponent(rows[0].poi_type)}&limit=1`, { headers });
if (!response.ok) throw new Error(`Environment lookup: ${response.status}`);
const lookup = await response.json();
if (lookup[0]?.environment !== rows[0].environment) throw new Error('Environment lookup mismatch');
console.log('Saved project environment lookup passed.');
for (const path of ['/', '/src/ui/production-warning.js', '/src/ui/access-control-page.js']) {
  response = await fetch(`http://localhost:3001${path}`);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  console.log(`${path}: ${response.status}`);
}
