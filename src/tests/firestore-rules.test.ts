import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  mergeBookmarksWithTombstones,
  mergeHistoryItems,
} from '../services/userSync';

const root = process.cwd();

describe('Security, Unified RBAC Rules & Cross-Device Tombstone Sync', () => {
  it('guards bootstrap owner access strictly behind verified email alongside roles/{uid} and Custom Claims', () => {
    const firebaseSrc = fs.readFileSync(path.join(root, 'src/services/firebase.ts'), 'utf8');
    const ownerSrc = fs.readFileSync(path.join(root, 'src/pages/OwnerPage.tsx'), 'utf8');
    const moreSrc = fs.readFileSync(path.join(root, 'src/pages/MorePage.tsx'), 'utf8');
    const rulesSrc = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
    const storageSrc = fs.readFileSync(path.join(root, 'storage.rules'), 'utf8');

    expect(firebaseSrc).not.toContain('OWNER_EMAILS');
    expect(ownerSrc).not.toContain('OWNER_EMAILS');
    expect(moreSrc).not.toContain('OWNER_EMAILS');
    expect(firebaseSrc).toContain('user.emailVerified === true');
    expect(rulesSrc).toContain('request.auth.token.email_verified == true');
    expect(storageSrc).toContain('request.auth.token.email_verified == true');
  });

  it('unifies roles/{uid} RBAC across firestore.rules, storage.rules, and scripts/set-role.mjs', () => {
    const firestoreRules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
    const storageRules = fs.readFileSync(path.join(root, 'storage.rules'), 'utf8');
    const setRoleScript = fs.readFileSync(path.join(root, 'scripts/set-role.mjs'), 'utf8');

    expect(firestoreRules).toContain('match /roles/{userId}');
    expect(firestoreRules).toContain("request.resource.data.role in ['reader', 'listener']");
    expect(firestoreRules).toContain('userId != request.auth.uid');
    expect(firestoreRules).toContain('match /data/{docId}');
    expect(firestoreRules).toContain('match /orphans/{orphanId}');
    expect(firestoreRules).toContain('match /alignmentJobs/{jobId}');

    expect(storageRules).toMatch(/firestore\.exists\(\/databases\/[^/]+\/documents\/roles\/\$\(request\.auth\.uid\)\)/);
    expect(storageRules).toMatch(/firestore\.get\(\/databases\/[^/]+\/documents\/roles\/\$\(request\.auth\.uid\)\)/);
    expect(setRoleScript).toContain('setCustomUserClaims');
    expect(setRoleScript).toContain('.collection(\'roles\')');
  });

  it('prevents deleted bookmarks from resurrecting via tombstone timestamps', () => {
    const b1 = { id: '2:255:100', surahNumber: 2, ayahNumber: 255, createdAt: 100 };
    const b2 = { id: '1:1:200', surahNumber: 1, ayahNumber: 1, createdAt: 200 };
    const merged = mergeBookmarksWithTombstones(
      [b2],
      [b1, b2],
      { '2:255:100': 500 },
      {}
    );
    expect(merged.items.map((x) => x.id)).toEqual(['1:1:200']);
  });

  it('merges listening history keeping newest updatedAt per surah', () => {
    const merged = mergeHistoryItems(
      [{ surahNumber: 2, positionSec: 45, durationSec: 300, updatedAt: 1000 }],
      [
        { surahNumber: 2, positionSec: 120, durationSec: 300, updatedAt: 2000 },
        { surahNumber: 18, positionSec: 60, durationSec: 500, updatedAt: 1500 },
      ]
    );
    expect(merged).toHaveLength(2);
    expect(merged.find((h) => h.surahNumber === 2)?.positionSec).toBe(120);
  });

  it('protects Mishkah reel engagement counters on metadata edits and scopes custom tasbeeh/azkar to Owner/Reader', () => {
    const firestoreRules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
    const storageRules = fs.readFileSync(path.join(root, 'storage.rules'), 'utf8');
    const communitySrc = fs.readFileSync(path.join(root, 'src/services/communityContent.ts'), 'utf8');

    expect(firestoreRules).toContain('match /tasbeehPhrases/{phraseId}');
    expect(firestoreRules).toContain('match /azkarCustom/{dhikrId}');
    expect(firestoreRules).toContain('match /reels/{reelId}');
    expect(firestoreRules).toContain('isReelMetaEditOnly()');
    expect(firestoreRules).toContain(
      "!request.resource.data.diff(resource.data).affectedKeys().hasAny(['viewCount', 'likeCount', 'saveCount', 'commentCount', 'authorUid', 'createdAt'])"
    );
    expect(firestoreRules).toContain('existsAfter(/databases/$(database)/documents/reels/$(reelId)/likes/$(request.auth.uid))');
    expect(firestoreRules).toContain('existsAfter(/databases/$(database)/documents/reels/$(reelId)/saves/$(request.auth.uid))');
    expect(storageRules).toContain('match /reels/{allPaths=**}');

    // Ensure metadata editor payload never writes engagement counters
    const metaFnStart = communitySrc.indexOf('export async function updateReelMetadata');
    const metaFnSlice = communitySrc.slice(metaFnStart, metaFnStart + 1800);
    expect(metaFnSlice).not.toContain('viewCount:');
    expect(metaFnSlice).not.toContain('likeCount:');
    expect(metaFnSlice).not.toContain('saveCount:');
    expect(metaFnSlice).not.toContain('commentCount:');
  });
});
