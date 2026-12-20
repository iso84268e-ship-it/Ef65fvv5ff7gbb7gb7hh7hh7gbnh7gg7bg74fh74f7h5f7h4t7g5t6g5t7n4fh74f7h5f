# تقرير المرحلة ٦ — الإعدادات والحساب والصلاحيات الموحدة (`PHASE-6-REPORT.md`)

**الحالة:** مكتملة ومجتازة للبوابة (GATE CLOSED)  
**التاريخ:** 2026-12-18

---

## ١. الملخص التنفيذي
تم إعادة بناء شاشات المزيد (`/more`) والإعدادات (`/settings`) وسيرة القارئ (`/about`) وأوراق المصادقة وإدارة الحساب والوثائق القانونية بنظام «سكينة»، وتفعيل المزامنة السحابية عبر الأجهزة (`users/{uid}/data/{prefs,bookmarks,history}`) مع دمج `tombstones` للعلامات، وتوحيد صلاحيات `roles/{uid}` بين Firestore وStorage وCLI الموحّد مع تفعيل `App Check` الاختياري.

---

## ٢. التغييرات المنفذة

### ٢.١ المزيد والإعدادات وسيرة القارئ وأوراق المصادقة
- **`src/pages/MorePage.tsx` (`/more`):**
  - بطاقة الحساب الموحدة، روابط الأدوات الأساسية والقرآن والمواقيت والأذكار والمسبحة وسيرة القارئ، صندوق التنبيهات المحلي (`NotificationInbox`)، وإظهار لوحات الإدارة (`/studio`, `/owner`) للمخولين فقط مع توقيع `«بقلم إسلام رمضان»` وروابط الخصوصية والشروط.
- **`src/pages/SettingsPage.tsx` (`/settings`):**
  - محوّل السمات الـ **٦** لنظام «سكينة» (`تلقائي / نهاري / ليلي / داكن OLED / غسق / روضة`)، معاينة خط المصحف ونمط الأرقام، إعدادات الصوت والتنزيل، جدولة التنبيهات ٧ أيام عبر `planRollingNotifications`، معايرة البلوتوث القابلة للطي، تصدير بيانات المستخدم (`JSON`)، وحالة المزامنة السحابية.
- **`src/pages/AboutPage.tsx` (`/about`):** سيرة القارئ والقنوات الرسمية بنظام «سكينة».
- **`src/components/AuthSheet.tsx`، `LogoutSheet.tsx`، `LegalSheet.tsx`:** استبدال النوافذ القديمة بأوراق `Sheet` متوافقة كليًا مع `lint:design` (صفر ألوان خام، صفر خطوط أصغر من 12px، RTL منطقي كامل).

### ٢.٢ المزامنة السحابية وأمن الصلاحيات الموحد + App Check
- **`src/services/userSync.ts` و`src/stores/userDataStore.ts` و`src/App.tsx`:**
  - سحب ودمج المفضلات والعلامات والسجل عند تسجيل الدخول، وحفظ التحديثات السحابية مع `tombstones` تمنع عودة العلامات المحذوفة بعد انقطاع الاتصال.
- **`firestore.rules` و`storage.rules` و`scripts/set-role.mjs`:**
  - توحيد فحص `roles/{uid}` و`request.auth.token.role` وتفعيل التحقق عبر خدمات Firestore من داخل `storage.rules` (`firestore.exists` / `firestore.get`).
  - إضافة قواعد `users/{uid}/data/{docId}` و`orphans/{orphanId}` و`alignmentJobs/{jobId}` وقبول توقيتات الإصدارين `2` و`3`.
  - إنشاء CLI موحّد `scripts/set-role.mjs` لضبط Custom Claims و`roles/{uid}` معًا.
- **`src/services/firebase.ts`:**
  - تفعيل `initializeAppCheck` مع `ReCaptchaV3Provider` تلقائيًا عند توفر `VITE_RECAPTCHA_SITE_KEY` أو `recaptchaSiteKey` دون عناصر نائبة معطلة.

---

## ٣. نتائج بوابة الجودة (Phase 6 Verification Gate)

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| `npm run verify:quran` | **PASSED** | ١١٤ سورة · ٦٢٣٦ آية |
| `npm run lint` (`tsc --noEmit`) | **PASSED** | `0` أخطاء |
| `npm run check:contrast` | **PASSED** | ٥ ثيمات · `0` إخفاقات |
| `npm test` | **PASSED** | ٨ ملفات (`33` اختبارًا ناجحًا، منها اختبار `roles/{uid}` و`storage.rules` و`tombstones`) |
| `npm run build` | **PASSED** | الحزمة الأولية `127.6 KB` (`36.62 KB` gzip) |
| `npm run audit:density` | **PASSED** | `overflowX: false` · `aboveFoldInteractive: 13` · `surahRowsInViewport: 10` · `0` أخطاء Console |
| فحص `lint:design` لملفات المرحلة ٦ | **PASSED** | `0` مخالفات |
| تشغيل Firebase Emulator Suite | **ENV BLOCKER** | `firebase` CLI متاح، لكن `java` (JDK/JRE) غير مثبت في البيئة؛ موثّق بصدق في `docs/BLOCKERS.md` |
