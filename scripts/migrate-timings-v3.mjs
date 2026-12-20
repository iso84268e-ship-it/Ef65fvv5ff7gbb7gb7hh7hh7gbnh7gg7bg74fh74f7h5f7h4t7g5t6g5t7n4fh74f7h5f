#!/usr/bin/env node
/**
 * Migrates recitation timings from legacy `verseTimings` (seconds) or `v2`
 * to canonical `RecitationTiming v3` format cleanly without inventing word timings.
 *
 * Usage:
 *   node scripts/migrate-timings-v3.mjs --file ./export.json [--out ./migrated.json]
 *   GOOGLE_APPLICATION_CREDENTIALS=... node scripts/migrate-timings-v3.mjs --firestore [--dry-run]
 */

import fs from 'node:fs';
import path from 'node:path';

export function convertRecordToTimingV3(rec) {
  const existing = rec?.timing;
  if (existing && Array.isArray(existing.segments) && existing.segments.length > 0) {
    return {
      ...existing,
      version: 3,
      recitationId: rec.id || existing.recitationId || '',
      surahNumber: rec.surahNumber || existing.surahNumber || 1,
      updatedAt: existing.updatedAt || Date.now(),
    };
  }

  const legacy = Array.isArray(rec?.verseTimings) ? rec.verseTimings : [];
  const sorted = [...legacy]
    .filter((t) => Number.isFinite(t.startTime) && Number.isFinite(t.endTime) && t.endTime > t.startTime)
    .sort((a, b) => a.startTime - b.startTime);

  if (sorted.length === 0) return null;

  const segments = sorted.map((t, idx) => ({
    id: `legacy-${idx}`,
    kind: 'ayah',
    ayahNumber: t.ayahNumber,
    startMs: Math.round(t.startTime * 1000),
    endMs: Math.round(t.endTime * 1000),
    confidence: 0.75,
    source: 'legacy_migrated',
  }));

  return {
    version: 3,
    recitationId: rec.id || '',
    surahNumber: rec.surahNumber || 1,
    quranVersion: rec.quranVersion || 'hafs-kufi-uthmani-1.0.0',
    timingMode: 'verse',
    source: 'legacy_migrated',
    confidenceAvg: 0.75,
    segments,
    updatedAt: Date.now(),
  };
}

async function runCli() {
  const args = process.argv.slice(2);
  const fileIdx = args.indexOf('--file');
  const outIdx = args.indexOf('--out');
  const dryRun = args.includes('--dry-run');
  const useFirestore = args.includes('--firestore');

  if (fileIdx !== -1 && args[fileIdx + 1]) {
    const inputPath = path.resolve(args[fileIdx + 1]);
    const records = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    const list = Array.isArray(records) ? records : [records];
    const migrated = list.map((rec) => ({
      ...rec,
      timing: convertRecordToTimingV3(rec) || rec.timing,
    }));
    const outputJson = JSON.stringify(migrated, null, 2);
    if (outIdx !== -1 && args[outIdx + 1] && !dryRun) {
      fs.writeFileSync(path.resolve(args[outIdx + 1]), outputJson, 'utf8');
      console.log(`Migrated ${migrated.length} records to ${args[outIdx + 1]}`);
    } else {
      console.log(`Dry-run complete: processed ${migrated.length} records.`);
    }
    return;
  }

  if (useFirestore) {
    const admin = await import('firebase-admin');
    if (!admin.default.apps.length) {
      admin.default.initializeApp({
        credential: admin.default.credential.applicationDefault(),
      });
    }
    const db = admin.default.firestore();
    const snap = await db.collection('recitations').get();
    let updatedCount = 0;

    for (const docSnap of snap.docs) {
      const data = { id: docSnap.id, ...docSnap.data() };
      const v3 = convertRecordToTimingV3(data);
      if (!v3) continue;
      if (!dryRun) {
        await docSnap.ref.collection('timings').doc('v3').set(v3);
        await docSnap.ref.update({ timing: v3, updatedAt: Date.now() });
      }
      updatedCount += 1;
    }
    console.log(
      dryRun
        ? `Firestore dry-run: ${updatedCount} recitations eligible for v3 migration.`
        : `Firestore migration complete: ${updatedCount} recitations upgraded to v3.`
    );
    return;
  }

  console.log('Usage: node scripts/migrate-timings-v3.mjs --file <input.json> [--out <out.json>] [--dry-run]');
  console.log('   or: node scripts/migrate-timings-v3.mjs --firestore [--dry-run]');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runCli().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
