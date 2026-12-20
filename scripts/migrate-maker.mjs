#!/usr/bin/env node
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

async function main() {
  const dryRun = process.argv.includes('--dry-run');
  initializeApp({ credential: applicationDefault() });
  const db = getFirestore();
  const ref = db.doc('appConfig/maker');
  const snap = await ref.get();
  const current = snap.exists ? snap.data() : {};

  const next = {
    makerTitle: 'بقلم إسلام رمضان',
    makerName: 'إسلام رمضان',
    copyrightText: current?.copyrightText || '© ٢٠٢٦ — جميع الحقوق محفوظة',
    introCreditSubtext: current?.introCreditSubtext || 'تطبيق تلاوات القارئ فريد حسين',
    channels: Array.isArray(current?.channels) ? current.channels : [],
    updatedAt: Date.now(),
  };

  console.log('Target appConfig/maker payload:', JSON.stringify(next, null, 2));
  if (dryRun) {
    console.log('Dry-run mode: no writes committed.');
    return;
  }

  await ref.set(next, { merge: true });
  console.log('Successfully migrated appConfig/maker to «بقلم إسلام رمضان».');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
