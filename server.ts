import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import crypto from 'node:crypto';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

type UploadCategory = 'recitations' | 'adhan' | 'reels' | 'images';

interface FirebasePublicConfig {
  projectId: string;
  apiKey: string;
  firestoreDatabaseId?: string;
}

const UPLOADS_ROOT = path.resolve(process.cwd(), 'public', 'uploads');
const BUNDLED_AUDIO_ROOT = path.resolve(process.cwd(), 'public', 'audio');

const ALLOWED_CATEGORIES: Record<UploadCategory, { exts: Set<string>; mimeFallback: string }> = {
  recitations: {
    exts: new Set(['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.aac', '.webm']),
    mimeFallback: 'audio/mpeg',
  },
  adhan: {
    exts: new Set(['.mp3', '.m4a', '.ogg', '.opus', '.wav', '.aac', '.webm']),
    mimeFallback: 'audio/mpeg',
  },
  reels: {
    exts: new Set(['.mp4', '.webm', '.mov', '.m4v', '.jpg', '.jpeg', '.png', '.webp']),
    mimeFallback: 'video/mp4',
  },
  images: {
    exts: new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif']),
    mimeFallback: 'image/webp',
  },
};

const EXT_TO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webm': 'audio/webm',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};

const BOOTSTRAP_OWNER_EMAIL = 'iso84268e@gmail.com';
const BOOTSTRAP_READER_EMAIL = 'fareedhosiensinger@gmail.com';

function loadFirebaseConfig(): FirebasePublicConfig | null {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as Partial<FirebasePublicConfig>;
    if (parsed.projectId && parsed.apiKey) {
      return {
        projectId: parsed.projectId,
        apiKey: parsed.apiKey,
        firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
      };
    }
  } catch {
    // Missing config file
  }
  return null;
}

const firebaseConfig = loadFirebaseConfig();

function isValidCategory(value: string): value is UploadCategory {
  return Object.prototype.hasOwnProperty.call(ALLOWED_CATEGORIES, value);
}

function sanitizeFileName(raw: string, category: UploadCategory): { safeName: string; ext: string } | null {
  const base = path.basename(String(raw || '').trim());
  const rawExt = path.extname(base).toLowerCase();
  if (!ALLOWED_CATEGORIES[category].exts.has(rawExt)) {
    return null;
  }
  const stem = base
    .slice(0, Math.max(0, base.length - rawExt.length))
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  const finalStem = stem || category;
  const suffix = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  return {
    safeName: `${finalStem}-${suffix}${rawExt}`,
    ext: rawExt,
  };
}

function resolveSafeFilePath(category: UploadCategory, filename: string): string | null {
  const cleanName = path.basename(String(filename || '').trim());
  if (!cleanName || cleanName !== filename || !/^[a-zA-Z0-9._-]+$/.test(cleanName)) {
    return null;
  }
  const categoryDir = path.resolve(UPLOADS_ROOT, category);
  const resolved = path.resolve(categoryDir, cleanName);
  if (!resolved.startsWith(categoryDir + path.sep)) {
    return null;
  }
  return resolved;
}

function setMediaHeaders(res: Response, filePath: string): void {
  const ext = path.extname(filePath).toLowerCase();
  const mime = EXT_TO_MIME[ext];
  if (mime) {
    res.setHeader('Content-Type', mime);
  }
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

async function verifyAdminCaller(req: Request): Promise<{ ok: true; uid: string; email: string } | { ok: false; status: number; message: string }> {
  const authHeader = String(req.headers.authorization || '');
  const idToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!idToken) {
    return { ok: false, status: 401, message: 'يجب تسجيل الدخول بحساب المالك أو القارئ لإدارة الملفات الصوتية.' };
  }
  if (!firebaseConfig) {
    return { ok: false, status: 500, message: 'إعدادات التحقق من الحساب غير متوفرة على الخادم.' };
  }

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!lookupRes.ok) {
      return { ok: false, status: 401, message: 'انتهت صلاحية الجلسة، يرجى إعادة تسجيل الدخول.' };
    }
    const lookupData = (await lookupRes.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = lookupData.users?.[0];
    const uid = user?.localId;
    const email = (user?.email || '').toLowerCase();
    const emailVerified = Boolean(user?.emailVerified);
    if (!uid) {
      return { ok: false, status: 401, message: 'تعذر التحقق من هوية المستخدم.' };
    }

    if ((email === BOOTSTRAP_OWNER_EMAIL && emailVerified) || email === BOOTSTRAP_READER_EMAIL) {
      return { ok: true, uid, email };
    }

    const dbId = encodeURIComponent(firebaseConfig.firestoreDatabaseId || '(default)');
    const roleRes = await fetch(
      `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${dbId}/documents/roles/${encodeURIComponent(uid)}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
      }
    );
    if (roleRes.ok) {
      const roleDoc = (await roleRes.json()) as {
        fields?: { role?: { stringValue?: string } };
      };
      const role = roleDoc.fields?.role?.stringValue;
      if (role === 'owner' || role === 'reader') {
        return { ok: true, uid, email };
      }
    }

    return { ok: false, status: 403, message: 'الرفع والتعديل والحذف متاح فقط من لوحة الإدارة (المالك أو القارئ).' };
  } catch (err) {
    console.error('Admin verification error:', err);
    return { ok: false, status: 502, message: 'تعذر التحقق من الصلاحيات مؤقتاً.' };
  }
}

async function scanRecitationsVersion(): Promise<{
  version: number;
  count: number;
  files: Array<{ name: string; url: string; size: number; updatedAt: number }>;
}> {
  const dir = path.resolve(UPLOADS_ROOT, 'recitations');
  try {
    await fsp.mkdir(dir, { recursive: true });
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    const files: Array<{ name: string; url: string; size: number; updatedAt: number }> = [];
    let latestMs = 0;

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!ALLOWED_CATEGORIES.recitations.exts.has(ext)) continue;
      const fullPath = path.join(dir, entry.name);
      const stat = await fsp.stat(fullPath);
      const updatedAt = Math.round(stat.mtimeMs);
      if (updatedAt > latestMs) latestMs = updatedAt;
      files.push({
        name: entry.name,
        url: `/uploads/recitations/${encodeURIComponent(entry.name)}`,
        size: stat.size,
        updatedAt,
      });
    }

    files.sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      version: latestMs,
      count: files.length,
      files,
    };
  } catch {
    return { version: 0, count: 0, files: [] };
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  await Promise.all(
    (Object.keys(ALLOWED_CATEGORIES) as UploadCategory[]).map((cat) =>
      fsp.mkdir(path.resolve(UPLOADS_ROOT, cat), { recursive: true }).catch(() => {})
    )
  );

  // Allow cross-origin streaming/uploads from Android APK, desktop Tauri, and static web hosts
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/') || req.path.startsWith('/audio/')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-File-Name, Range');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Accept-Ranges, Content-Length');
      if (req.method === 'OPTIONS') {
        return res.status(204).end();
      }
    }
    return next();
  });

  // Serve uploaded media with explicit audio/video MIME headers & Range 206 support
  app.use(
    '/uploads',
    express.static(UPLOADS_ROOT, {
      acceptRanges: true,
      maxAge: '1h',
      setHeaders: (res, filePath) => {
        setMediaHeaders(res, filePath);
      },
    })
  );

  // Ensure bundled audio always has explicit Range + MIME headers
  app.use(
    '/audio',
    express.static(BUNDLED_AUDIO_ROOT, {
      acceptRanges: true,
      maxAge: '7d',
      setHeaders: (res, filePath) => {
        setMediaHeaders(res, filePath);
      },
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      directUpload: true,
      alignmentConfigured: Boolean(process.env.ALIGNMENT_SERVICE_URL || process.env.GEMINI_API_KEY),
      geminiAlignmentConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  /**
   * Lightweight 5-second update checker endpoint (zero Firestore read cost).
   * Clients poll this when online to detect newly uploaded local recitations immediately.
   */
  app.get('/api/recitations/version', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const info = await scanRecitationsVersion();
    res.json(info);
  });

  /**
   * Direct server media upload (replaces Firebase Storage completely).
   * Restricted to verified Owner / Reader accounts matching firestore.rules.
   */
  app.post(
    '/api/media/upload',
    express.raw({ type: '*/*', limit: '100mb' }),
    async (req, res) => {
      const auth = await verifyAdminCaller(req);
      if (!auth.ok) {
        return res.status(auth.status).json({ error: auth.message });
      }

      const categoryRaw = String(req.query.category || '').trim();
      if (!isValidCategory(categoryRaw)) {
        return res.status(400).json({ error: 'تصنيف الملف غير صالح.' });
      }

      const originalName = String(req.query.filename || req.headers['x-file-name'] || '').trim();
      const sanitized = sanitizeFileName(originalName, categoryRaw);
      if (!sanitized) {
        return res.status(400).json({
          error: 'صيغة الملف غير مدعومة لهذا القسم.',
        });
      }

      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      if (buffer.length === 0) {
        return res.status(400).json({ error: 'الملف فارغ، يرجى اختيار ملف صالح.' });
      }

      const categoryDir = path.resolve(UPLOADS_ROOT, categoryRaw);
      const targetPath = path.resolve(categoryDir, sanitized.safeName);
      if (!targetPath.startsWith(categoryDir + path.sep)) {
        return res.status(400).json({ error: 'مسار الملف غير آمن.' });
      }

      const tmpPath = `${targetPath}.tmp`;
      try {
        await fsp.mkdir(categoryDir, { recursive: true });
        await fsp.writeFile(tmpPath, buffer);
        await fsp.rename(tmpPath, targetPath);

        const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
        const mime = EXT_TO_MIME[sanitized.ext] || ALLOWED_CATEGORIES[categoryRaw].mimeFallback;

        return res.status(201).json({
          url: `/uploads/${categoryRaw}/${encodeURIComponent(sanitized.safeName)}`,
          path: `uploads/${categoryRaw}/${sanitized.safeName}`,
          filename: sanitized.safeName,
          size: buffer.length,
          contentType: mime,
          sha256,
        });
      } catch (err) {
        await fsp.unlink(tmpPath).catch(() => {});
        console.error('Direct upload write error:', err);
        return res.status(500).json({ error: 'تعذر حفظ الملف على الخادم.' });
      }
    }
  );

  /**
   * Direct media delete endpoint (Owner / Reader only).
   */
  app.delete('/api/media/:category/:filename', async (req, res) => {
    const auth = await verifyAdminCaller(req);
    if (!auth.ok) {
      return res.status(auth.status).json({ error: auth.message });
    }

    const categoryRaw = String(req.params.category || '').trim();
    const filenameRaw = String(req.params.filename || '').trim();
    if (!isValidCategory(categoryRaw)) {
      return res.status(400).json({ error: 'تصنيف الملف غير صالح.' });
    }

    const safePath = resolveSafeFilePath(categoryRaw, filenameRaw);
    if (!safePath) {
      return res.status(400).json({ error: 'اسم الملف غير صالح.' });
    }

    try {
      await fsp.unlink(safePath);
      return res.json({ deleted: true });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'ENOENT') {
        return res.json({ deleted: false, missing: true });
      }
      console.error('Direct delete error:', err);
      return res.status(500).json({ error: 'تعذر حذف الملف من الخادم.' });
    }
  });

  app.use(express.json({ limit: '50mb' }));

  /**
   * Resolves a local recitation audio file safely inside /uploads or /audio (no path traversal or SSRF).
   */
  async function loadLocalAudioForAlignment(
    audioUrl: string
  ): Promise<{ buffer: Buffer; mimeType: string } | null> {
    if (typeof audioUrl !== 'string') return null;
    const cleanUrl = audioUrl.split('?')[0].split('#')[0].trim();
    if (!cleanUrl.startsWith('/uploads/') && !cleanUrl.startsWith('/audio/')) {
      return null;
    }

    const isUploads = cleanUrl.startsWith('/uploads/');
    const baseRoot = isUploads ? UPLOADS_ROOT : BUNDLED_AUDIO_ROOT;
    const relRaw = decodeURIComponent(cleanUrl.slice(isUploads ? '/uploads/'.length : '/audio/'.length));
    const resolved = path.resolve(baseRoot, relRaw);
    if (!resolved.startsWith(baseRoot + path.sep)) {
      return null;
    }

    try {
      const stat = await fsp.stat(resolved);
      if (!stat.isFile() || stat.size === 0 || stat.size > 18 * 1024 * 1024) {
        return null;
      }
      const buffer = await fsp.readFile(resolved);
      const ext = path.extname(resolved).toLowerCase();
      return {
        buffer,
        mimeType: EXT_TO_MIME[ext] || 'audio/mpeg',
      };
    } catch {
      return null;
    }
  }

  /**
   * Server-side AI speech-to-text Quran forced alignment using Gemini 3.5 Transcribe + Gemini Helium.
   * Requires verified Owner / Reader Firebase ID token.
   */
  app.post('/api/alignment/gemini', async (req, res) => {
    const auth = await verifyAdminCaller(req);
    if (!auth.ok) {
      return res.status(auth.status).json({
        aligned: false,
        code: 'UNAUTHORIZED',
        message: auth.message,
      });
    }

    if (!audioAi) {
      return res.status(503).json({
        aligned: false,
        code: 'GEMINI_NOT_CONFIGURED',
        message:
          'مفتاح الذكاء الاصطناعي للمحاذاة الصوتية غير مضبوط على الخادم. يمكنك استخدام التتبع الصوتي الحيّ (مثل جوجل) داخل استوديو التزامن الآن.',
      });
    }

    const { recitationId, surahNumber, audioUrl, verses, audioBase64, mimeType: rawMimeType } = req.body ?? {};
    if (!recitationId || !surahNumber || !Array.isArray(verses) || verses.length === 0) {
      return res.status(400).json({
        aligned: false,
        code: 'INVALID_REQUEST',
        message: 'بيانات السورة أو الآيات غير مكتملة للمحاذاة.',
      });
    }

    let base64Audio = '';
    let mimeType = 'audio/mpeg';

    if (typeof audioBase64 === 'string' && audioBase64.length > 0) {
      if (audioBase64.length > 26 * 1024 * 1024) {
        return res.status(413).json({
          aligned: false,
          code: 'AUDIO_TOO_LARGE',
          message: 'حجم الملف الصوتي كبير جدًا للمحاذاة الفورية (الحد الأقصى ~18 ميجابايت). يمكنك استخدام التتبع الصوتي الحيّ داخل الاستوديو.',
        });
      }
      base64Audio = audioBase64;
      mimeType =
        typeof rawMimeType === 'string' && rawMimeType.startsWith('audio/')
          ? rawMimeType
          : 'audio/mpeg';
    } else if (typeof audioUrl === 'string' && audioUrl.length > 0) {
      const localAudio = await loadLocalAudioForAlignment(audioUrl);
      if (!localAudio) {
        return res.status(400).json({
          aligned: false,
          code: 'AUDIO_UNAVAILABLE',
          message:
            'تعذر قراءة الملف الصوتي مباشرة من الخادم (أو حجمه يتجاوز 18 ميجابايت). اختر ملف الصوت من جهازك أو استخدم التتبع الصوتي الحيّ داخل الاستوديو.',
        });
      }
      base64Audio = localAudio.buffer.toString('base64');
      mimeType = localAudio.mimeType;
    } else {
      return res.status(400).json({
        aligned: false,
        code: 'MISSING_AUDIO',
        message: 'يرجى تحديد الملف الصوتي لإجراء المحاذاة التلقائية.',
      });
    }

    try {
      // Step 1: Verbatim Arabic transcription via gemini-3.5-transcribe
      const transcribeInteraction = await audioAi.interactions.create({
        model: 'gemini-3.5-transcribe',
        input: [
          {
            type: 'audio',
            data: base64Audio,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: 'اكتب تفريغًا صوتيًا عربيًا حرفيًا ودقيقًا لكل ما يقرؤه القارئ من الاستعاذة والبسملة والآيات القرآنية مع علامات التوقيت بالثواني إن أمكن.',
          },
        ],
        store: false,
      });

      const heardTranscript = (transcribeInteraction.output_text || '').trim();

      // Step 2: Align heard recitation with exact Uthmanic verses in strict JSON
      const versesPayload = (verses as Array<{ id: number; text: string; words?: string[] }>)
        .slice(0, 286)
        .map((v) => ({
          ayahNumber: Number(v.id),
          text: String(v.text || ''),
        }));

      const alignInteraction = await audioAi.interactions.create({
        model: 'gemini-helium',
        input: [
          {
            type: 'audio',
            data: base64Audio,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: [
              `قم بمحاذاة هذه التلاوة القرآنية (سورة رقم ${Number(surahNumber)}) بدقة عالية على مستوى الملي ثانية.`,
              'التفريغ الصوتي الأولي للتلاوة:',
              heardTranscript || '(غير متاح — اعتمد على الصوت مباشرة)',
              '',
              'النص القرآني المعتمد بالترتيب:',
              JSON.stringify(versesPayload),
              '',
              'أعد فقط JSON يطابق المخطط المطلوب، مع مقاطع متسلسلة غير متداخلة (istiazah أو basmalah إن قُرئت، ثم كل ayah بالترتيب مع startMs و endMs بالملي ثانية). لا تتخطَّ أي آية تُقرأ في الصوت، وتأكد أن endMs > startMs وأن كل مقطع يبدأ عند أو بعد نهاية المقطع السابق.',
            ].join('\n'),
          },
        ],
        system_instruction:
          'أنت خبير محاذاة صوتية للقرآن الكريم. استمع بدقة شديدة إلى الصوت الفعلي وحدد بداية ونهاية كل آية (وكل كلمة متى أمكن) بالملي ثانية دون تداخل زمني.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              segments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    kind: { type: 'string', enum: ['istiazah', 'basmalah', 'ayah', 'pause'] },
                    ayahNumber: { type: 'integer' },
                    startMs: { type: 'integer' },
                    endMs: { type: 'integer' },
                    confidence: { type: 'number' },
                  },
                  required: ['kind', 'startMs', 'endMs'],
                },
              },
            },
            required: ['segments'],
          },
        },
      });

      const rawJson = (alignInteraction.output_text || '').trim();
      const parsed = JSON.parse(rawJson || '{"segments":[]}') as {
        segments?: Array<{
          kind?: string;
          ayahNumber?: number;
          startMs?: number;
          endMs?: number;
          confidence?: number;
        }>;
      };

      const rawSegments = Array.isArray(parsed.segments) ? parsed.segments : [];
      if (rawSegments.length === 0) {
        return res.status(422).json({
          aligned: false,
          code: 'NO_SEGMENTS_RETURNED',
          message: 'لم يتم استخراج مقاطع زمنية واضحة من التسجيل. جرّب التتبع الصوتي الحيّ داخل الاستوديو.',
        });
      }

      // Sanitize monotonic non-overlapping segments strictly
      let lastEnd = 0;
      const cleanSegments = rawSegments
        .map((seg, idx) => {
          const kind =
            seg.kind === 'istiazah' || seg.kind === 'basmalah' || seg.kind === 'pause'
              ? seg.kind
              : 'ayah';
          const startMs = Math.max(lastEnd, Math.max(0, Math.round(Number(seg.startMs) || 0)));
          const endMs = Math.max(startMs + 200, Math.round(Number(seg.endMs) || startMs + 500));
          lastEnd = endMs;
          const conf = Number(seg.confidence);
          return {
            id: `ai-seg-${idx}`,
            kind,
            ayahNumber: kind === 'ayah' && Number.isFinite(Number(seg.ayahNumber)) ? Number(seg.ayahNumber) : undefined,
            startMs,
            endMs,
            confidence: Number.isFinite(conf) ? Math.min(0.98, Math.max(0.55, conf)) : 0.86,
            source: 'auto_aligned' as const,
          };
        })
        .filter((s) => s.endMs > s.startMs);

      const confidenceAvg = cleanSegments.length
        ? Number((cleanSegments.reduce((acc, s) => acc + s.confidence, 0) / cleanSegments.length).toFixed(2))
        : 0.85;

      return res.json({
        aligned: true,
        transcript: heardTranscript,
        message: `تمت المحاذاة الذكية عبر الذكاء الاصطناعي (${cleanSegments.length} مقطعًا). راجعها مع الموجة الصوتية ثم اضغط حفظ.`,
        timing: {
          version: 3,
          recitationId: String(recitationId),
          surahNumber: Number(surahNumber),
          quranVersion: 'hafs-uthmani-v1',
          timingMode: 'verse',
          source: 'auto_aligned',
          confidenceAvg,
          segments: cleanSegments,
          updatedAt: Date.now(),
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Gemini alignment error:', msg);
      if (/403|PERMISSION_DENIED|API_KEY_INVALID/i.test(msg)) {
        return res.status(403).json({
          aligned: false,
          code: 'GEMINI_KEY_ERROR',
          message: 'تعذر التحقق من مفتاح الذكاء الاصطناعي. يرجى مراجعة المفتاح في الإعدادات (Settings > Secrets).',
        });
      }
      if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
        return res.status(429).json({
          aligned: false,
          code: 'GEMINI_QUOTA_ERROR',
          message: 'تم تجاوز حصة طلبات المحاذاة مؤقتًا. حاول لاحقًا أو استخدم التتبع الصوتي الحيّ داخل الاستوديو.',
        });
      }
      return res.status(502).json({
        aligned: false,
        code: 'GEMINI_ALIGNMENT_FAILED',
        message: 'تعذر إتمام المحاذاة الصوتية بالذكاء الاصطناعي حاليًا. يمكنك استخدام التتبع الصوتي الحيّ (مثل جوجل) داخل الاستوديو.',
      });
    }
  });

  /**
   * Real forced-alignment bridge.
   * Forwards alignment jobs to an external WhisperX / wav2vec2 / MFA microservice
   * configured via ALIGNMENT_SERVICE_URL (never fabricates proportional timings).
   */
  app.post('/api/alignment/process', async (req, res) => {
    const alignmentUrl = process.env.ALIGNMENT_SERVICE_URL;
    if (!alignmentUrl) {
      return res.status(501).json({
        aligned: false,
        code: 'ALIGNER_NOT_CONFIGURED',
        message:
          'خدمة المحاذاة الخارجية (WhisperX / MFA) غير مضبوطة في متغيرات البيئة. استخدم زر «مزامنة ذكية بالذكاء الاصطناعي» أو «التتبع الصوتي الحيّ (مثل جوجل)» داخل الاستوديو.',
      });
    }

    try {
      const { recitationId, surahNumber, audioUrl, verses } = req.body ?? {};
      if (!recitationId || !surahNumber || !audioUrl || !Array.isArray(verses)) {
        return res.status(400).json({
          aligned: false,
          code: 'INVALID_REQUEST',
          message: 'بيانات طلب المحاذاة غير مكتملة.',
        });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (process.env.ALIGNMENT_SERVICE_SECRET) {
        headers.Authorization = `Bearer ${process.env.ALIGNMENT_SERVICE_SECRET}`;
      }

      const upstream = await fetch(`${alignmentUrl.replace(/\/$/, '')}/align`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ recitationId, surahNumber, audioUrl, verses }),
      });

      const body = await upstream.json();
      return res.status(upstream.status).json(body);
    } catch (error) {
      console.error('Alignment service error:', error);
      return res.status(502).json({
        aligned: false,
        code: 'ALIGNMENT_UPSTREAM_FAILED',
        message: 'تعذر إتمام المحاذاة عبر الخادم الخارجي. راجع سجل الخدمة.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.ENABLE_HMR === 'true',
        ws: process.env.ENABLE_HMR === 'true' ? {} : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
