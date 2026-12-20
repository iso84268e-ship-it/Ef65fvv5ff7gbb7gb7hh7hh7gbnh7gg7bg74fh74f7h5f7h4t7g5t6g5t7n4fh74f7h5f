# سجل القرارات المعمارية والفنية (DECISIONS.md)

يوثق هذا الملف القرارات الهندسية والتصميمية الأساسية في إعادة بناء تطبيق **«القارئ فريد حسين»** وفق هوية **«سكينة» (Master Prompt v3.0)**، وأسباب كل اعتمادية في `package.json`.

---

## 1. مصدر النص القرآني والتحقق منه وتقسيمه (`ADR-001`)
- **القرار:** الإبقاء على النص العثماني المدقَّق للقرآن الكريم (١١٤ سورة / ٦٢٣٦ آية برواية حفص عن عاصم — العدّ الكوفي) مع تحقق SHA-256 عبر `npm run verify:quran`. وفي المرحلة ٤ يُقسَّم الملف الأحادي (`quran-uthmani.json` بحجم ~١٫٥١ ميجابايت) إلى ١١٤ حزمة سورة مستقلة (`≤ 45KB` لكل سورة) وفهرس بحث مضغوط يعمل داخل Web Worker دون تحميل المصحف كاملًا عند الإقلاع.
- **البديل المستبعد:** جلب النص من الشبكة عند التشغيل أو استيراد ١٫٥ ميجابايت دفعة واحدة عند فتح التطبيق.

## 2. محرك الصوت والتزامن خارج شجرة React (`ADR-002`)
- **القرار:** فصل `AudioEngine` و`SyncEngine` خارج مكونات React بحيث يقرأ المحرك موضع التشغيل عبر `requestAnimationFrame` ويُحدّث الآية والكلمة النشطة بالبحث الثنائي التلميحي ووسوم DOM المباشرة (`data-active`) دون استدعاء `setState` على التطبيق أربع مرات في الثانية.
- **قاعدة الصدق:** غياب التوقيت المعتمد يُظهر تنبيهًا صادقًا دون تخمين تناسبي لنسبة الوقت.

## 3. نظام التصميم «سكينة» والخطوط والألوان (`ADR-003`)
- **القرار:** اعتماد نظام تصميم متدرّج وموحّد (`src/design/tokens.css` و`src/design/ui/*`) مع خط واجهة عربي واضح (`IBM Plex Sans Arabic`) وخط قرآني (`Amiri Quran` + `Amiri`) وخط توقيع (`Aref Ruqaa` لتوليد مسار «بقلم إسلام رمضان»)، وإلغاء كل نص دون `12px` والحدّ من الأوزان (>600 لعناوين السور فقط) والاعتماد على أربعة أنصاف أقطار فقط (`10px, 16px, 24px, full`)، مع تباين WCAG AA لا يقل عن ٤٫٥:١ بما في ذلك أزرار الوضع الداكن التي أخفقت في الفحص الأساسي (`3.06:1`).

## 4. التوجيه والحالة العامة (`ADR-004`)
- **القرار:** الانتقال من متغير `activeTab` المحلي في `App.tsx` إلى مسارات `react-router` حقيقية مع دعم روابط السور والآيات العميقة وزر الرجوع، وإدارة الحالة المشتركة عبر مخازن `zustand` خفيفة ومقسمة (`playerStore`, `uiStore`, `userDataStore`, `downloadsStore`).

## 5. الأمان وتوحيد الصلاحيات (`ADR-005`)
- **القرار:** إنهاء ازدواجية التحقق بين `firestore.rules` و`storage.rules` بجعل `roles/{uid}` وCustom Claims مصدرًا متطابقًا عبر المنظومتين، وإصلاح `scripts/bootstrap-owner.mjs` ليصبح أداة تنفيذ فعلية (`scripts/set-role.mjs`)، وحماية الكتابة بالتحقق من المخطط والأحجام واختبارات `@firebase/rules-unit-testing`.

## 6. توحيد التوقيع الرسمي: «بقلم إسلام رمضان» (`ADR-006`)
- **القرار:** استبدال عبارة «صَنْعَةُ إسلام رمضان» في `DEFAULT_MAKER_CONFIG` والواجهات والوثائق والتوقيع الافتتاحي بتوقيع **«بقلم إسلام رمضان»** موحدًا ومختومًا بمسار خط متجه (`Aref Ruqaa`) وسكربت ترحيل لقواعد البيانات (`scripts/migrate-maker.mjs`).

## 7. التعددية المنصّية وWeb PWA (`ADR-007`)
- **القرار:** تفعيل `vite-plugin-pwa` في بيئة الويب مع دعم Workbox Range Requests للصوتيات وملف `manifest.webmanifest`، وإزالة إلغاء تسجيل الـ Service Worker الموجود في `src/main.tsx` على الويب (مع بقاء تعطيل SW في Capacitor/Tauri)، وإصلاح البناء المزدوج في `.github/workflows/pages.yml` مع إضافة `404.html` لتوجيه SPA.

---

## سجل الاعتماديات ومبرراتها (`package.json`)

| الحزمة | التصنيف | المبرر الهندسي |
|---|---|---|
| `react`, `react-dom` | runtime | نواة الواجهة React 19 |
| `firebase` | runtime | المصادقة، Firestore مع التخزين الدائم، Storage، App Check |
| `adhan` | runtime | حساب مواقيت الصلاة واتجاه القبلة محليًا |
| `lucide-react` | runtime | أيقونات واجهة قياسية خفيفة (tree-shaken) |
| `quran-meta` | runtime | بيانات السور والأجزاء والصفحات والأرباع الكوفية |
| `@fontsource/amiri`, `@fontsource/amiri-quran`, `@fontsource/tajawal`, `@fontsource/reem-kufi` | runtime | خطوط عربية محلية WOFF2 (في المرحلة ١ يُستبدل `tajawal` و`reem-kufi` بـ `ibm-plex-sans-arabic` و`aref-ruqaa`) |
| `@capacitor/*` | runtime | الجسر الأصلي لـ Android / iOS (ملفات، إشعارات، اهتزاز، مشاركة، شاشة بداية، شريط حالة) |
| `express`, `dotenv` | runtime | خادم الإنتاج والمحاذاة في `server.ts` |
| `quran-json` | devDependencies | مصدر توليد حزمة المصحف في `scripts/generate-quran-bundle.mjs` فقط |
| `playwright`, `@axe-core/playwright` | devDependencies | فحص الكثافة والوصولية ولقطات الشاشة الحقيقية |
| `@firebase/rules-unit-testing` | devDependencies | اختبارات قواعد أمان Firestore/Storage |
| `@google/genai`, `motion` | **محذوفة** | تم التأكد عبر المسح من عدم استيرادها في أي ملف ضمن `src/` أو `scripts/` |
