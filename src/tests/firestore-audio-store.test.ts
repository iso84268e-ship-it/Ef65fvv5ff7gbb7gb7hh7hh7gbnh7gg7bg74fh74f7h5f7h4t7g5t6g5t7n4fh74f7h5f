import { describe, expect, it } from 'vitest';
import {
  CHUNK_SIZE_BYTES,
  MAX_AUDIO_CHUNKS,
  base64ToBytes,
  bytesToBase64,
  extractFirestoreAudioId,
  formatChunkDocId,
  isFirestoreAudioUrl,
  makeFirestoreAudioUrl,
  parseFirestoreAudioUrl,
  sliceAudioIntoChunks,
} from '../services/firestoreAudioStore';
import { isSafeAudioUrl } from '../services/offlineLibrary';

describe('Firestore Chunked Audio Store (WhatsApp-style direct upload)', () => {
  it('parses and formats firestore-audio:// URLs safely', () => {
    const versioned = makeFirestoreAudioUrl('rec_abc123', 1766320000123);
    expect(versioned).toBe('firestore-audio://rec_abc123/1766320000123');
    expect(isFirestoreAudioUrl(versioned)).toBe(true);
    expect(parseFirestoreAudioUrl(versioned)).toEqual({
      recitationId: 'rec_abc123',
      version: 1766320000123,
    });
    expect(extractFirestoreAudioId(versioned)).toBe('rec_abc123');

    const unversioned = makeFirestoreAudioUrl('rec-xyz');
    expect(unversioned).toBe('firestore-audio://rec-xyz');
    expect(parseFirestoreAudioUrl(unversioned)).toEqual({
      recitationId: 'rec-xyz',
      version: null,
    });

    expect(isFirestoreAudioUrl('https://example.com/a.mp3')).toBe(false);
    expect(parseFirestoreAudioUrl('firestore-audio://bad/../../x')).toBeNull();
    expect(formatChunkDocId(0, 12345)).toBe('12345_0000');
    expect(formatChunkDocId(12)).toBe('0012');
  });

  it('keeps chunk Base64 payload safely under Firestore 1 MiB limit and rule cap', () => {
    const maxRaw = new Uint8Array(CHUNK_SIZE_BYTES);
    maxRaw.fill(0xab);
    const b64 = bytesToBase64(maxRaw);
    expect(b64.length).toBeLessThan(850_000);
    expect(CHUNK_SIZE_BYTES).toBeLessThan(600_000);
    expect(MAX_AUDIO_CHUNKS).toBe(500);
  });

  it('slices and round-trips binary data across chunk and Base64 boundaries without loss', () => {
    const size = 25000;
    const original = new Uint8Array(size);
    for (let i = 0; i < size; i++) {
      original[i] = (i * 37 + 13) & 0xff;
    }

    const chunks = sliceAudioIntoChunks(original, 8192);
    expect(chunks.length).toBe(4);
    expect(chunks[0].byteLength).toBe(8192);
    expect(chunks[3].byteLength).toBe(size - 8192 * 3);

    const rebuilt = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      const encoded = bytesToBase64(chunk);
      const decoded = base64ToBytes(encoded);
      rebuilt.set(decoded, offset);
      offset += decoded.byteLength;
    }
    expect(offset).toBe(size);
    expect(rebuilt).toEqual(original);
  });

  it('accepts valid firestore-audio:// URLs in isSafeAudioUrl and rejects traversal', () => {
    expect(isSafeAudioUrl('firestore-audio://rec_123')).toBe(true);
    expect(isSafeAudioUrl('firestore-audio://rec_123/1766320000123')).toBe(true);
    expect(isSafeAudioUrl('firestore-audio://rec_123/../../etc')).toBe(false);
    expect(isSafeAudioUrl('javascript:alert(1)')).toBe(false);
  });
});
