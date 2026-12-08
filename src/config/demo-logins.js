export const DEMO_LOGINS = [
  {
    role: 'Super Admin',
    roleKey: 'superadmin',
    displayName: 'Demo Super Admin',
    email: 'demo.superadmin@navme.local',
    password: 'DemoSuper123!',
  },
  {
    role: 'Project User',
    roleKey: 'developer',
    displayName: 'Demo Project User',
    email: 'demo.subadmin@navme.local',
    password: 'DemoSub123!',
  },
];

const SESSION_KEY = 'navme_local_demo_session';

export function isDemoLoginEnabled() {
  if (typeof window === 'undefined' || !['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)) return false;
  const enabled = String(import.meta.env?.VITE_ENABLE_DEMO_LOGIN ?? '').trim().toLowerCase();
  return enabled === 'true' || enabled === '1';
}

export function matchDemoCredentials(email, password) {
  const cleanEmail = String(email ?? '').trim().toLowerCase();
  const cleanPassword = String(password ?? '');
  const account = DEMO_LOGINS.find(
    (item) => item.email.toLowerCase() === cleanEmail && item.password === cleanPassword,
  );
  if (!account) return null;

  return {
    role: account.roleKey,
    email: account.email,
    displayName: account.displayName,
  };
}

export function authenticateLocalDemo(email, password) {
  return isDemoLoginEnabled() ? matchDemoCredentials(email, password) : null;
}

export function setLocalDemoSession(account) {
  sessionStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      role: account.role,
      email: account.email,
      displayName: account.displayName,
    }),
  );
}

export function getLocalDemoSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    const account = DEMO_LOGINS.find((item) => item.email === session?.email);
    if (!account || account.roleKey !== session?.role) return null;
    return {
      role: account.roleKey,
      email: account.email,
      displayName: account.displayName,
    };
  } catch {
    return null;
  }
}

export function clearLocalDemoSession() {
  sessionStorage.removeItem(SESSION_KEY);
}
