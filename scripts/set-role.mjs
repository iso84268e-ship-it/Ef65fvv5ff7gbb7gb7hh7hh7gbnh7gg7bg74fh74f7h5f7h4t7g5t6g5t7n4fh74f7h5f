#!/usr/bin/env node
/**
 * Unified RBAC Role Provisioning Script (Firebase Auth Custom Claims + Firestore roles/{uid}).
 * Requires a local Service Account JSON (never commit service account keys to git).
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/set-role.mjs <EMAIL_OR_UID> <owner|reader|listener>
 */
import fs from 'node:fs';
import path from 'node:path';

const ALLOWED_ROLES = new Set(['owner', 'reader', 'listener']);
const [, , identifier, roleArg] = process.argv;

if (!identifier || !roleArg || !ALLOWED_ROLES.has(roleArg)) {
  console.error(
    'Usage: GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/set-role.mjs <EMAIL_OR_UID> <owner|reader|listener>'
  );
  process.exit(1);
}

const cfgPath = path.join(process.cwd(), 'firebase-applet-config.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));

let admin;
try {
  ({ default: admin } = await import('firebase-admin'));
} catch {
  console.error(
    'firebase-admin is not installed. Run once without modifying package.json:\n  npm install --no-save firebase-admin'
  );
  process.exit(1);
}

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error(
    'Missing GOOGLE_APPLICATION_CREDENTIALS env var pointing to your Firebase Service Account JSON.'
  );
  process.exit(1);
}

admin.initializeApp({ projectId: cfg.projectId });

try {
  const user = identifier.includes('@')
    ? await admin.auth().getUserByEmail(identifier)
    : await admin.auth().getUser(identifier);

  await admin.auth().setCustomUserClaims(user.uid, { role: roleArg });

  const db = admin.firestore();
  await db.collection('roles').doc(user.uid).set(
    {
      uid: user.uid,
      role: roleArg,
      updatedAt: Date.now(),
    },
    { merge: true }
  );

  await db.collection('users').doc(user.uid).set(
    {
      uid: user.uid,
      email: user.email || null,
      displayName: user.displayName || null,
      role: roleArg,
      updatedAt: Date.now(),
    },
    { merge: true }
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        uid: user.uid,
        email: user.email || null,
        role: roleArg,
        note: 'User must sign out and back in to refresh ID token custom claims.',
      },
      null,
      2
    )
  );
} catch (err) {
  console.error('Failed to assign role:', err instanceof Error ? err.message : err);
  process.exit(1);
}
