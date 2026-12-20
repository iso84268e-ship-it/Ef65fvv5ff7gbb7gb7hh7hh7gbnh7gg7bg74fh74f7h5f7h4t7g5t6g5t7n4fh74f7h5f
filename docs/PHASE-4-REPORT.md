# تقرير المرحلة ٤ — الرئيسية والمصحف والبحث والعمل دون اتصال (`PHASE-4-REPORT.md`)

**الحالة:** مكتملة ومجتازة للبوابة (GATE CLOSED)  
**التاريخ:** 2026-12-18

---

## ١. الملخص التنفيذي
تم بناء الشاشة الرئيسية (`/`) وفهرس المصحف الشامل (`/quran`) وتقسيم القرآن الكريم إلى **١١٤ ملفًا منفصلًا** مع فهرس بحث عبر `Web Worker`، وتفعيل التخزين الدائم لـ Firestore، وإنشاء مدير التنزيلات (`DownloadManager`) بحد تزامن متدفق.

---

## ٢. التغييرات المنفذة

### ٢.١ تقسيم المصحف وبحث Web Worker
- **`scripts/split-quran-surahs.mjs` و`src/data/quran/surahs/{1..114}.json`:**
  - تقسيم `quran-uthmani.json` (الذي كان ينتج حزمة `1,584 KB`) إلى ١١٤ ملف سورة مستقلًا (أكبر سورة مضغوطة بـ gzip بحجم `23.28 KB` فقط) وفهرس بحث مطبّع (`src/data/quran/search-index.json`).
  - تحديث `src/data/quranData.ts` للتحميل الكسول لكل سورة عبر `import('./quran/surahs/${safeNum}.json')`.
  - تحديث `scripts/verify-quran.mjs` للتحقق من تطابق SHA-256 للملفات الـ ١١٤ المقسمة مع المصدر الموثّق.
- **`src/workers/quranSearch.worker.ts` و`src/services/quranSearch.ts`:**
  - بحث في كامل آيات القرآن الكريم (٦٢٣٦ آية) داخل Web Worker مع دعم الانتقال المباشر بصيغة `٢:٢٥٥` أو `2:255` وعرض النص العثماني الموثق.

### ٢.٢ الرئيسية (`/`) وفهرس المصحف (`/quran`)
- **`src/pages/HomePage.tsx` (جديد):**
  - تحية زمنية وملخص الصلاة القادمة وموعدها.
  - بطاقة «متابعة الاستماع / تلاوة مختارة» مرتبطة بسجل الاستماع (`history`)، مع روابط سريعة للأقسام الأساسية والتلاوات المنشورة.
- **`src/pages/QuranIndexPage.tsx` (جديد):**
  - ٤ أقسام رئيسية عبر `Segmented`: **السور** (صفوف افتراضية `.surah-row-virt` بارتفاع `60px` تعرض **١٠ صفوف** في شاشة `390×844`)، **الأجزاء** (٣٠ جزءًا)، **العلامات المرجعية**، و**مدير التنزيلات**.
  - شريط بحث موحد للسور ونص الآيات الكريمة مع ورقة إجراءات لكل سورة.

### ٢.٣ كاش Firestore الدائم ومدير التنزيلات
- **`src/services/firebase.ts`:**
  - تفعيل `persistentLocalCache({ tabManager: persistentMultipleTabManager() })` في `initializeFirestore`.
  - إزالة `onData([])` من معالج خطأ `onSnapshot` لمنع مسح التلاوات المحفوظة عند انقطاع الشبكة المؤقت.
- **`src/services/downloadManager.ts` و`src/stores/downloadsStore.ts` و`@capacitor/network`:**
  - طابور تنزيل متزامن بحد أقصى `2` مهمة متوازية، وإلغاء حقيقي عبر `AbortController`، وفحص Wi-Fi عبر `@capacitor/network`، وحفظ بيانات التلاوة (`recitationId`, `surahNumber`, `sha256`).

---

## ٣. نتائج بوابة الجودة (Phase 4 Verification Gate)

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| `npm run verify:quran` | **PASSED** | ١١٤ سورة · ٦٢٣٦ آية · التحقق من الملفات المقسمة SHA-256 |
| `npm run lint` (`tsc --noEmit`) | **PASSED** | `0` أخطاء |
| `npm run check:contrast` | **PASSED** | ٥ ثيمات · `0` إخفاقات |
| `npm test` | **PASSED** | ٧ ملفات (`26` اختبارًا ناجحًا) |
| `npm run build` | **PASSED** | الحزمة الأولية `155.14 KB` (`41.48 KB` gzip) — إزالة حزمة `1.58 MB` من المسار الأولي |
| `npm run audit:density` | **PASSED** | `390×844`: `aboveFoldInteractive: 13` (`<=14`) · `surahRowsInViewport: 10` (`>=9`) · `overflowX: false` في ٤ مقاسات · `0` أخطاء Console |
| فحص `lint:design` لملفات المرحلة ٤ | **PASSED** | `0` مخالفات |
