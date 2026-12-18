/** Your name, picture and plan as CommandWork shows them, seeded from Command Code's sign-in. */
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { readCommandCodeJson, runCommandCode } from './command-code.mjs';
import { atomic, dataRoot } from './work-projects.mjs';

// Worked out on use: work-projects imports this file too, so dataRoot is not ready while it loads.
const profileFile = () => path.join(dataRoot, 'profile.json');
let whoamiSyncStarted = false;

async function read(file, fallback) {
  try { return await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

function cleanProfile(raw = {}) {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '';
  const avatar = typeof raw.avatar === 'string' && raw.avatar.length <= 512_000 ? raw.avatar.trim() : '';
  const plan = typeof raw.plan === 'string' ? raw.plan.trim().slice(0, 40) : '';
  return { name, ...(avatar ? { avatar } : {}), ...(plan ? { plan } : {}) };
}

async function seedFromCommandCodeAuth() {
  try {
    const auth = await readCommandCodeJson('auth.json');
    if (typeof auth?.userName === 'string' && auth.userName.trim()) {
      return auth.userName.trim();
    }
  } catch { /* Fall back to OS user info if auth.json is absent. */ }
  try {
    return os.userInfo().username || '';
  } catch {
    return '';
  }
}

async function fetchWhoamiProfile() {
  try {
    const text = (await runCommandCode(['whoami'], 5000)).trim();
    if (!text) return null;
    if (text.startsWith('{')) {
      const parsed = JSON.parse(text);
      return cleanProfile({
        name: parsed.name || parsed.userName || parsed.displayName || '',
        avatar: parsed.avatar || parsed.avatarUrl || parsed.picture || '',
        plan: parsed.plan || parsed.tier || '',
      });
    }
    const nameMatch = text.match(/(?:name|user(?:name)?)\s*:\s*(.+)/i);
    const planMatch = text.match(/plan\s*:\s*(.+)/i);
    const avatarMatch = text.match(/(?:avatar|picture)\s*:\s*(https?:\/\/\S+)/i);
    if (nameMatch || planMatch || avatarMatch) {
      return cleanProfile({
        name: nameMatch?.[1] ?? '',
        plan: planMatch?.[1] ?? '',
        avatar: avatarMatch?.[1] ?? '',
      });
    }
  } catch { /* Command Code whoami may be offline or return 500. */ }
  return null;
}

export async function loadOrSeedProfile() {
  const existing = await read(profileFile(), null);
  if (existing !== null) {
    try { return cleanProfile(JSON.parse(existing)); } catch { /* Re-seed corrupted profile. */ }
  }
  const seeded = cleanProfile({ name: await seedFromCommandCodeAuth() });
  await atomic(profileFile(), JSON.stringify(seeded, null, 2));
  if (!whoamiSyncStarted) {
    whoamiSyncStarted = true;
    void fetchWhoamiProfile().then(async remote => {
      if (!remote) return;
      const latestRaw = await read(profileFile(), null);
      const latest = latestRaw ? cleanProfile(JSON.parse(latestRaw)) : seeded;
      const merged = cleanProfile({
        name: latest.name || remote.name,
        avatar: latest.avatar || remote.avatar,
        plan: latest.plan || remote.plan,
      });
      if (merged.name !== latest.name || merged.avatar !== latest.avatar || merged.plan !== latest.plan) {
        await atomic(profileFile(), JSON.stringify(merged, null, 2));
      }
    }).catch(() => {});
  }
  return seeded;
}

export async function saveProfile(input) {
  if (!input || typeof input !== 'object') throw new Error('Invalid profile.');
  const current = await loadOrSeedProfile();
  const next = cleanProfile({
    name: typeof input.name === 'string' ? input.name : current.name,
    avatar: typeof input.avatar === 'string' ? input.avatar : (current.avatar ?? ''),
    plan: typeof input.plan === 'string' ? input.plan : (current.plan ?? ''),
  });
  await atomic(profileFile(), JSON.stringify(next, null, 2));
  return next;
}

export async function syncProfileFromCommandCode() {
  const current = await loadOrSeedProfile();
  const authName = await seedFromCommandCodeAuth();
  const remote = await fetchWhoamiProfile();
  const next = cleanProfile({
    name: remote?.name || authName || current.name,
    avatar: remote?.avatar || current.avatar || '',
    plan: remote?.plan || current.plan || '',
  });
  await atomic(profileFile(), JSON.stringify(next, null, 2));
  return next;
}
