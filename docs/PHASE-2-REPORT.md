# تقرير إغلاق المرحلة ٢ — الهوية والافتتاح والتهيئة (`docs/PHASE-2-REPORT.md`)

**الحالة:** مكتملة ومعتمدة (بوابة المرحلة ٢ مجتازة)  
**التاريخ:** 2026-12-18

---

## ١. المخرجات المُنجزة
- **الشعار والأيقونة المتجهة (`public/icon.svg` + `src/brand/`):**
  - استبدال `public/icon.svg` السابق (الذي كان يضم صورة JPEG مشفرة بـ base64) بأيقونة متجهة خالصة: محراب زمردي-ذهبي مع ثلاث موجات صوتية متوازنة.
  - إنشاء مكون `src/brand/BrandMark.tsx` ومكون التوقيع الخطي `src/brand/MakerSignature.tsx` بخط `Aref Ruqaa` وعبارة **«بقلم إسلام رمضان»** مع حركة القلم (`animate-pen-write` + `animate-pen-flourish`).
- **إعادة توليد الأصول المتباينة (`scripts/generate-assets.mjs`):**
  - توليد أصول `resources/` ببصمات `md5sum` مختلفة تمامًا:
    - `resources/icon-background.png` (`91aa975fbfd431e9e42289c2055d1faf`)
    - `resources/icon-foreground.png` (`7bb6526366386a08f0578dea1b3139d4`, داخل منطقة الأمان 64% بخلفية شفافة)
    - `resources/icon-master.png` (`da035c57628949b8b8470d55de8112fd`)
    - `resources/icon-only.png` (`b9280f562e1a8a97b45ac39aa1275998`)
    - `resources/icon.png` (`0f263f0fce7affe81205d62ab267c32a`)
    - `resources/splash.png` (`51b8a35824f8295dd44e094fe5d1fc64`) و`resources/splash-dark.png` (`0f1522ae7951b7f1d2115ca97473bf3e`)
  - تحديث `public/app-icon-512.png`, `public/apple-touch-icon.png`, `public/favicon.ico`, وأيقونات `src-tauri/icons/*`، وتحديث ألوان `capacitor.config.ts` (`#F8F5EE` و`#0E5A4A`).
- **الافتتاحية والتهيئة الأولى (`SplashScreen.tsx` + `OnboardingSheet.tsx`):**
  - تقليص الافتتاحية إلى **٢٫٦ ثانية** في الزيارة الأولى و**١٫٠٥ ثانية** في الزيارات المتكررة (و**٠٫٤٥ ثانية** مع `prefers-reduced-motion`) مع إتاحة التخطي بالنقر في أي مكان أو عبر زر «تخطي».
  - إنشاء نافذة التهيئة الأولى `src/components/OnboardingSheet.tsx` من ثلاث خطوات قابلة للتخطي بالكامل، مع طلب إذن الإشعارات سياقيًا فقط عند اختيار المستخدم، وبصراحة كاملة حول الفرق بين المتصفح والتطبيق الأصلي.
- **توحيد توقيع الصانع (`«بقلم إسلام رمضان»`):**
  - تحديث `DEFAULT_MAKER_CONFIG` وتطبيع القيمة الواردة في `subscribeToMakerConfig`، وتحديث `LegalModal.tsx`, `PRIVACY.md`, `TERMS.md`، وإنشاء سكربت الترحيل `scripts/migrate-maker.mjs`.

---

## ٢. نتائج الأوامر الفعلية (بوابة المرحلة ٢)
- `npm run verify:quran`: `Quran verification PASSED: 114 surahs, 6236 ayahs, sha256 verified.`
- `npm run lint` (`tsc --noEmit`): `exit code 0`
- `npm run check:contrast`: `5 themes checked, 0 failures`
- `npm test` (`vitest run`): `5 files passed (18 tests)`
- `npm run build`: `exit code 0`
- `npm run lint:design -- --report`: **`legacyMakerCount: 0`**

---

## ٣. الانتقال للمرحلة ٣
تنتقل الخطة الآن إلى **المرحلة ٣: محرك الصوت والتزامن خارج React، وشاشتا الآن والقراءة، والعلامات والسجل**.
