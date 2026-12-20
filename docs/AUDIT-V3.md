# تقرير الفحص التجريبي الشامل — الإصدار الثالث (`docs/AUDIT-V3.md`)

**تاريخ الفحص:** 2026-12-17  
**المستودع:** `fareed-hussein-quran` (`/app/applet`)  
**منهجية التحقق:** فحص ثابت كامل لـ ٤٥ ملفًا داخل `src/`، وتشغيل فعلي لأدوات `lint:design`، و`check:contrast`، و`audit:density` عبر Chromium Headless على أربعة مقاسات (`360×640`, `390×844`, `768×1024`, `1440×900`)، وفحص بصمات `md5sum` للأصول واللقطات.

---

## ١. القياسات الكمية الأساسية (Baseline Metrics)

| المؤشر | القيمة المقاسة قبل البناء | الهدف في «سكينة v3» | الحالة |
|---|---|---|---|
| نصوص أصغر من `12px` (`text-[9..11.5px]`) | **97** موضعًا | **0** | فشل |
| أوزان خطوط > 600 خارج عناوين `Amiri` | **266** موضعًا (`316` إجماليًا) | **0** | فشل |
| أنصاف الأقطار الفريدة (`rounded-*`) | **12** قيمة (`lg/xl/2xl/3xl/full` + `20..32px`) | **≤ 4** (`10px, 16px, 24px, full`) | فشل |
| ألوان غير رمزية / Hex في `src/components` | **274** موضعًا (`370` إجماليًا في `src/`) | **0** (عدا شعار Google) | فشل |
| خصائص RTL فيزيائية (`ml/mr/pl/pr/left/right/text-left/right`) | **105** مواضع | **0** | فشل |
| طبقات `z-index` المتفرقة | **9** طبقات (`0..90`) | **4** طبقات دلالية | فشل |
| مواضع العبارة القديمة «صَنْعَةُ إسلام رمضان» | **5** مواضع (`LegalModal`, `SplashScreen`, `firebase`, `PRIVACY`, `TERMS`) | **0** («بقلم إسلام رمضان») | فشل |
| فشل تباين WCAG AA في `src/index.css` | **4** سمات داكنة تخفق في `onPrimary/primary` (`2.76:1` – `3.06:1`) | **0** إخفاق (`≥ 4.5:1`) | فشل |
| حجم JS الابتدائي (`dist/assets/index-*.js`) | **313.62 KB** (+ `vendor-react` `414.92 KB` + `vendor-firebase` `601.6 KB`) | **≤ 250 KB** | يتطلب تقليصًا |
| حجم حزمة القرآن الأحادية (`quran-uthmani-*.js`) | **1,547.1 KB** (تُحمل سورة واحدة بسحب ١٫٥ ميجابايت) | **≤ 45 KB** لكل سورة | فشل |
| عدد عقد DOM عند فتح سورة البقرة (`390×844`) | **8,659** عقدة DOM | تقليص + `content-visibility: auto` | مرتفع |
| عدد صفوف السور المرئية في شاشة `390×844` | **7** صفوف (`4` في `360×640`) | **≥ 9** صفوف | فشل |
| التمدد الأفقي (`scrollWidth > innerWidth`) | **0** تمدد (`false` عبر ٤ مقاسات) | **0** | ناجح |
| أخطاء Console في التشغيل الأساسي | **0** | **0** | ناجح |
| تكرار ملفات `resources/icon*.png` | **4** ملفات متطابقة `md5: f05bb95fcd96b29eeb9cd71164c7330d` | **0** ملفات متكررة | فشل |
| تكرار لقطات `docs/QA/` السابقة | `01-splash-mobile.png === 02-player-mobile.png` (`3ad0b477...`) | **0** تكرار (استُبدلت بـ `docs/QA/before/` بـ ١٣ بصمة فريدة) | مُعالج للأساس |

---

## ٢. العيوب الموثّقة بدليل `ملف:سطر`

### أ. الهوية والافتتاحية والتصميم (`UI / Brand / Splash`)
1. **توقيع الصانع القديم «صَنْعَةُ إسلام رمضان»:** ما زال مثبتًا في `src/services/firebase.ts:57`، و`src/components/SplashScreen.tsx:141,146`، و`src/components/LegalModal.tsx:23`، و`PRIVACY.md:5`، و`TERMS.md:9`.
2. **افتتاحية بطيئة وبشعار غير مكتوب بالقلم:** `src/components/SplashScreen.tsx:38-42` ينتظر `5500ms` في الزيارة الأولى و`3800ms` في المتكررة مع علامة مائية `reciter-sketch.avif/.webp` وتنفس هالة لا نهائي (`animate-halo-breath`, `animate-maker-text`).
3. **شريط رأسي مكرر وعنصر مخفي:** `src/components/Header.tsx:112` يستخدم `hidden xs:inline` مع أن `xs` غير معرّف في Tailwind v4؛ كما تتكرر صورة القارئ وشارة الاسم في `Header.tsx` و`PlayerScreen.tsx`.
4. **ازدحام الشاشات بالبطاقات والحدود السميكة:** `docs/QA/before/player-390x844.png`, `surahs-390x844.png`, `prayer-390x844.png`, `more-390x844.png` تثبت وجود بطاقات متداخلة وإفلات عناصر أساسية تحت الطية وتغطية `BottomNav` لآخر سطر في السورة.
5. **تكرار شريط التمرير التلقائي وفقرة الشرح:** `src/components/PlayerScreen.tsx:760-780` و`817-849` يكرران زر التمرير التلقائي مع صندوق شرح طويل فوق المصحف.
6. **تباين أزرار الوضع الداكن دون المعيار:** في `src/index.css:32` (`mihrab_night` و`isha_night` `#D97A54`)، و`:68` (`fajr_dawn` `#D48A5E`)، و`:140` (`maghrib_dusk` `#E07D5B`)، يتراوح تباين النص الأبيض فوق `--accent-primary` بين **`2.76:1` و`3.06:1`** (أقل من معيار `4.5:1`).
7. **تكرار أيقونات Android Adaptive في `resources/`:** الملفات الأربعة `icon.png`, `icon-master.png`, `icon-only.png`, `icon-foreground.png` متطابقة بايت-لبايت (`md5: f05bb95fcd96b29eeb9cd71164c7330d`)، ما يسبب قصًا غير سليم في أيقونات أندرويد.

### ب. الصوت والتزامن والمصحف (`Audio / Sync / Quran`)
8. **إعادة تصيير شجرة React مع كل `timeupdate`:** `src/App.tsx:450` يستدعي `setCurrentTimeSec` داخل `<audio onTimeUpdate>` على مستوى التطبيق الأعلى (~٤ هرتز)، ما يعيد تصيير `PlayerScreen` كاملًا، ومضاعفًا عند عرض سورة البقرة (`8,659` عقدة DOM).
9. **بحث خطي عند النقر على الآية:** `src/components/PlayerScreen.tsx:222-226` يستخدم `.find()` في مصفوفة المقاطع، و`useEffect` السطر `188` يضبط حلقة A–B عبر state متأخرة بدل حلقة `rAF` لحظية.
10. **حجم حزمة القرآن الأحادية:** `src/data/quran/quran-uthmani.json` (`1,584,113` بايت؛ `1,547.1 KB` بالبناء) تُحمَّل دفعة واحدة عند فتح أي سورة.
11. **توقيتات التزامن الآلية معطلة عمليًا بدون خادم خارجي:** `server.ts:27-35` يعيد `501 ALIGNER_NOT_CONFIGURED` عند غياب `ALIGNMENT_SERVICE_URL` ولا يوجد محرك محاذاة مدمج في المستودع (`tools/aligner/` غير منشأ بعد).
12. **موضع قراءة واحد وعلامة مرجعية وحيدة لكل سورة:** `src/components/PlayerScreen.tsx:130` يحفظ آية مرجعية واحدة فقط لكل سورة في `localStorage` دون سجل استماع أو مزامنة بين الأجهزة.

### ج. الرفع والتعديل والصلاحيات (`Upload / RBAC / Firebase`)
13. **انقسام الصلاحيات بين Firestore وStorage (Split-Brain RBAC):**
    - `firestore.rules:27-41` يقبل `isReader()` عبر Custom Claim **أو** `roles/{uid}` **أو** `users/{uid}.data.role == 'reader'`.
    - `storage.rules:9-15` يتحقق **فقط** من `request.auth.token.role` (Custom Claims)، متجاهلًا `roles/{uid}` و`users/{uid}`!
    - `src/components/DiwanScreen.tsx:210` يرقّي القارئ عبر `updateDoc(doc(db, 'users', target.uid), { role: nextRole })` فقط؛ لذا ينجح القارئ المُرقّى في Firestore و**يفشل في رفع الصوت إلى Storage**!
14. **سكريبت تهيئة المالك غير منفذ:** `scripts/bootstrap-owner.mjs:11-44` يطبع تعليمات نصية فقط عبر `console.log` ولا ينفّذ Admin SDK مباشرة.
15. **الرفع بلا مدة حقيقية أحيانًا (60 ثانية وهمية):**
    - `src/components/MihrabScreen.tsx:168-171` يضبط `audio.onloadedmetadata` دون `await` عند فشل `analyzeAudioBlob`.
    - `src/components/MihrabScreen.tsx:244` يسقط صامتًا إلى `measuredDuration || 60` (٦٠ ثانية وهمية) إذا تعذر قياس المدة.
16. **غياب سير عمل التعديل/الاستبدال/الحذف الآمن في المحراب:** لا يدعم `MihrabScreen.tsx` استبدال ملف صوتي لتلاوة منشورة مع تبطيل التزامن القديم، والحذف في `DiwanScreen.tsx` يحذف مستند Firestore دون تنظيف ملف Storage أو مجموعة `timings/v2` الفرعية.
17. **اختفاء التلاوات عند خطأ الشبكة في Firestore:** `src/services/firebase.ts:264` يستدعي `onData([])` داخل ردّ خطأ `onSnapshot`، فيمسح قائمة التلاوات من واجهة المستخدم عند أي انقطاع عابر؛ ولا يستخدم `src/services/firebase.ts:47` ذاكرة `persistentLocalCache`.
18. **فجوة تسجيل الدخول عبر Google في التطبيقات المثبتة:** `src/components/AuthModal.tsx:45,197` يخفي زر Google كليًا على Capacitor/Tauri لعدم دعم `signInWithPopup` في WebView دون ربط مزود مصادقة أصلي (`@capacitor-firebase/authentication` أو توجيه OAuth آمن موثق).

### د. مؤقت النوم والإشعارات والتنزيل دون اتصال (`Sleep / Notifications / Offline`)
19. **مؤقت نوم غير دقيق في الخلفية وبلا تدرج خفوت:** `src/App.tsx:250-258` يستخدم `setTimeout(minutes * 60_000)` الذي يتوقف/يتأخر عند سبات التبويب أو الشاشة، و`src/components/SleepTimerModal.tsx:18-25` يحصر المستخدم في خيارات ثابتة (`15/30/45/60/-1`) بلا مدة مخصصة أو تدرج خفوت أو شاشة نوم ليلية.
20. **جدولة إشعارات أذان مكسورة بعد يوم واحد:** `src/platform/index.ts:170` يجدول توقيت صلاة اليوم الواحد مع `repeats: true, every: 'day'`، فتتقادم مواقيت الفجر والمغرب يوميًا؛ ولا ينشئ قنوات إشعارات أندرويد ولا يتحقق من إذن `SCHEDULE_EXACT_ALARM`، و`notifNewRecitations` في `SettingsScreen.tsx:459` لا يقرأ ولا ينبّه بأي منشورات جديدة.
21. **تنزيلات الصوت تستهلك الذاكرة وتحفظ بأسماء Hash غير قابلة للإدارة:** `src/services/audioCache.ts:81-97` يجمع جميع شرائح التحميل داخل `Uint8Array` واحد في الذاكرة ثم يحوّلها إلى Base64 دفعة واحدة على Capacitor، ولا يحفظ بيانات وصفية (`recitationId`, `sha256`, الحجم، السورة) لإدارة التنزيلات.

### هـ. PWA والبناء وCI/CD (`PWA / Build / Workflows`)
22. **إلغاء Service Worker في الويب:** `src/main.tsx:15-25` يقوم بـ `registration.unregister()` لكل Service Worker ولا يوجد `manifest.webmanifest` أو `vite-plugin-pwa`، ما يمنع تثبيت PWA والعمل دون اتصال على الويب.
23. **بناء مزدوج خاطئ وغياب `404.html` في GitHub Pages:** `.github/workflows/pages.yml:28,35` يبني بـ `VITE_BASE_PATH` ثم يعيد البناء بدونها في السطر 35، ويرفع `./dist` في أداة `web-dist`، ولا يولّد `404.html` لدعم مسارات `react-router`.
24. **مصادقة ملف القفل والاعتماديات:** وجود `bun.lock` سابقًا بجانب `npm install --legacy-peer-deps` في مسارات Actions، وبقاء اعتماديات غير مستخدمة (`@google/genai`, `motion`) — تم تنظيفها في المرحلة ٠.
