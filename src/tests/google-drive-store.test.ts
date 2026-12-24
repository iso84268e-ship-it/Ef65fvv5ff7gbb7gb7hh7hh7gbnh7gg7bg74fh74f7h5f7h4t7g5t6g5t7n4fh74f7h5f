import { describe, expect, it } from 'vitest';
import {
  buildGoogleDriveStreamUrl,
  extractGoogleDriveFileId,
  GOOGLE_DRIVE_SCOPES,
  isGoogleDriveAudio,
  makeGoogleDriveStoragePath,
  sanitizeDriveAudioFilename,
} from '../services/googleDriveStore';
import { isSafeAudioUrl } from '../services/offlineLibrary';

describe('Google Drive recitation audio helpers', () => {
  it('uses minimal drive.file scope only', () => {
    expect(GOOGLE_DRIVE_SCOPES).toEqual(['https://www.googleapis.com/auth/drive.file']);
  });

  it('extracts file IDs from storage paths and all Drive URL shapes', () => {
    const id = '1AbCdEfGhIjKlMnOpQrStUvWxYz12345';
    expect(extractGoogleDriveFileId(makeGoogleDriveStoragePath(id))).toBe(id);
    expect(extractGoogleDriveFileId(buildGoogleDriveStreamUrl(id))).toBe(id);
    expect(extractGoogleDriveFileId(`https://drive.google.com/file/d/${id}/view?usp=sharing`)).toBe(id);
    expect(extractGoogleDriveFileId(`https://drive.google.com/uc?export=download&id=${id}`)).toBe(id);
    expect(isGoogleDriveAudio(makeGoogleDriveStoragePath(id))).toBe(true);
    expect(isGoogleDriveAudio('firestore-audio://abc/1')).toBe(false);
    expect(isGoogleDriveAudio('https://example.com/surah-001.mp3')).toBe(false);
  });

  it('generates HTTPS Drive stream URLs accepted by offlineLibrary safety check', () => {
    const url = buildGoogleDriveStreamUrl('1AbCdEfGhIjKlMnOpQrStUvWxYz12345');
    expect(url.startsWith('https://drive.usercontent.google.com/download?id=')).toBe(true);
    expect(url.includes('confirm=t')).toBe(true);
    expect(isSafeAudioUrl(url)).toBe(true);
  });

  it('sanitizes filenames with padded surah number and safe audio extension', () => {
    const mp3 = sanitizeDriveAudioFilename(76, 'AUD-20261220-WA0020.mp3');
    expect(mp3).toMatch(/^surah-076-\d+\.mp3$/);
    const m4a = sanitizeDriveAudioFilename(2, 'تلاوة البقرة.M4A');
    expect(m4a).toMatch(/^surah-002-\d+\.m4a$/);
  });
});
