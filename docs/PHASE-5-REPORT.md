# تقرير المرحلة ٥ — المواقيت والأذكار والإشعارات ومؤقت النوم (`PHASE-5-REPORT.md`)

**الحالة:** مكتملة ومجتازة للبوابة (GATE CLOSED)  
**التاريخ:** 2026-12-18

---

## ١. الملخص التنفيذي
تم بناء منظومة المواقيت الشاملة (٥٠٠٠ مدينة عالمية + القبلة + التقويم الهجري والشهر الكامل)، وتجربة الأذكار والمسبحة الجديدة بنظام «سكينة»، و`NotificationPlanner` (جدولة ٧ أيام دائرية + صندوق إشعارات محلي)، ووضع النوم الليلي `SleepOverlay` مع مطابقة الموعد النهائي للمؤقت بعد العودة من الخلفية (`visibilitychange`).

---

## ٢. التغييرات المنفذة

### ٢.١ قاعدة ٥٠٠٠ مدينة والقبلة والهجري والتقويم الشهري
- **`scripts/build-cities.mjs` و`src/data/worldCities.json`:**
  - استخراج وضغط **٥٠٠٠ مدينة عالمية** (بوزن `363.78 KB`) تُحمّل كسولًا فقط عند البحث عن المدن.
- **`src/services/prayerTimes.ts` و`src/pages/PrayerTimesPage.tsx`:**
  - `PrayerTimesPage` (`/prayer`): اختيار المدينة من ٥٠٠٠ مدينة أو GPS أو الإحداثيات اليدوية، وضبط طريقة الحساب ومذهب العصر وفروق الدقائق، وإبراز يوم الجمعة (مع رابط سورة الكهف) وشهر رمضان عبر تقويم أم القرى (`getHijriDateInfo`).
  - `QiblaPage` (`/prayer/qibla`): بوصلة القبلة المتجهة عبر `adhan.Qibla` مع قراءة حساس الاتجاه `deviceorientation` عند توفره وتنبيه صريح عند عدم دعمه.
  - `MonthlyPrayerPage` (`/prayer/month`): جدول الشهر الكامل مع التاريخين الهجري والميلادي وتحديد يوم الجمعة واليوم الحالي.

### ٢.٢ الأذكار والمسبحة (`AzkarPage` و`TasbeehPage`)
- **`src/pages/AzkarPage.tsx` (`/azkar` و`/azkar/:categoryId`):**
  - فهرس ٣٨ بابًا + مفضلة + بحث، وشاشة جلسة قراءة مركزة باللمس مع عداد تقدّمي وصوت نقر اختياري.
- **`src/pages/TasbeehPage.tsx` (`/tasbeeh`):**
  - مسبحة هادئة بنظام «سكينة» بأهداف `٣٣ / ٩٩ / مفتوح` و٨ صيغ ذكر مأثورة وحفظ المجموع التراكمي.

### ٢.٣ الإشعارات v3 ومؤقت النوم الداكن
- **`src/services/notificationPlanner.ts`:**
  - جدولة دائرية لـ **٧ أيام** للأذان وأذكار الصباح والمساء على أندرويد (`sakina_prayer_v1`) وتوثيق قيود متصفح الويب بصدق، مع صندوق إشعارات محلي (`fareed_notif_inbox_v3`).
- **`src/components/SleepOverlay.tsx` و`src/pages/NowPlayingPage.tsx` و`src/App.tsx`:**
  - شاشة `sakina_oled` داكنة تامة تعرض الساعة والمؤقت المتبقي، وربط `SleepTimer` في `App.tsx` بالموعد النهائي `endsAtEpochMs` وحدث `visibilitychange`.

---

## ٣. نتائج بوابة الجودة (Phase 5 Verification Gate)

| الفحص | النتيجة | التفاصيل |
|---|---|---|
| `npm run verify:quran` | **PASSED** | ١١٤ سورة · ٦٢٣٦ آية · سلامة النص الكاملة |
| `npm run lint` (`tsc --noEmit`) | **PASSED** | `0` أخطاء |
| `npm run check:contrast` | **PASSED** | `0` إخفاقات |
| `npm test` | **PASSED** | ٨ ملفات (`31` اختبارًا ناجحًا، منها ٥ اختبارات للمرحلة ٥) |
| `npm run build` | **PASSED** | الحزمة الأولية `160.28 KB` · `worldCities` مفصولة `363.78 KB` كسولًا |
| `npm run audit:density` | **PASSED** | `overflowX: false` في ٤ مقاسات · `aboveFoldInteractive: 13` · `surahRowsInViewport: 10` · `0` أخطاء Console |
| فحص `lint:design` لملفات المرحلة ٥ | **PASSED** | `0` مخالفات |
