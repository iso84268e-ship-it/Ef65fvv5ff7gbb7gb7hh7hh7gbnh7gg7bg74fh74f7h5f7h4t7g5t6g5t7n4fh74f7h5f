# تقرير إغلاق المرحلة ١ — نظام «سكينة» والهيكل والتنقل (`docs/PHASE-1-REPORT.md`)

**الحالة:** مكتملة ومعتمدة (بوابة المرحلة ١ مجتازة)  
**التاريخ:** 2026-12-17

---

## ١. المخرجات المُنجزة
- **نظام التصميم الدلالي (`src/design/`):**
  - `src/design/tokens.css`: متغيرات «سكينة» الدلالية لخمس سمات (`sakina_light`, `sakina_dark`, `sakina_oled`, `sakina_sunset`, `emerald_garden`) مع `@custom-variant dark` مربوطة بـ `[data-theme-mode="dark"]`، وأربعة أنصاف أقطار (`10px / 16px / 24px / full`)، ودعم خطوط `IBM Plex Sans Arabic` و`Amiri` و`Amiri Quran` و`Aref Ruqaa`، وتحسين `.surah-row-virt` (`content-visibility: auto`) ومحددات التزامن المباشر `[data-ayah-el][data-active="true"]` و`[data-word-el][data-active="true"]`.
  - `src/design/theme.ts`: توحيد أوضاع السمات (`system | light | dark | oled | sunset | emerald`) مع الترحيل الآمن من السمات القديمة (`dawn_manuscript`, `mihrab_night`, `living_horizon`) وتحديث `meta[name="theme-color"]`.
  - `index.html`: سكربت ما قبل الطلاء (Pre-paint theme script) لمنع وميض الإقلاع الداكن.
- **مكتبة مكونات الواجهة الموحّدة (`src/design/ui/`):**
  - إنشاء: `Button`, `IconButton`, `Surface`, `ListGroup`/`ListRow`, `Segmented`, `Chip`, `Sheet`, `Switch`, `Slider`, `ScreenHeader`, `EmptyState`, `ToastContainer`, `ErrorBoundary`.
  - التزام كامل في جميع الملفات الجديدة: صفر نصوص دون `12px`، صفر أوزان فوق `600` خارج `Amiri`، صفر خصائص RTL فيزيائية، وصفر ألوان صلبة داخل المكونات.
- **مخازن الحالة والتوجيه (`src/stores/`, `src/components/layout/`, `src/App.tsx`):**
  - مخازن `zustand`: `uiStore`, `playerStore`, `userDataStore` (إعدادات + مفضلة + علامات متعددة + سجل الاستماع)، `downloadsStore`.
  - هيكل «سكينة»: `AppShell`، و`BottomNav` (٥ تبويبات رئيسية للهاتف)، و`SideRail` (شريط جانبي RTL لسطح المكتب)، و`MiniPlayer` العالمي المتصل بـ `--miniplayer-height`.
  - التوجيه عبر `react-router` (`BrowserRouter` بـ `basename`) لمسارات `/`, `/now`, `/quran`, `/read/:surah`, `/prayer/*`, `/azkar/*`, `/tasbeeh`, `/more`, `/about`, `/settings`, `/studio/*`, `/owner`.
  - **حذف `src/components/Header.tsx` و`src/components/BottomNav.tsx` القديمين.**

---

## ٢. نتائج الأوامر الفعلية (بوابة المرحلة ١)

### `npm run verify:quran`
```
Quran verification PASSED: 114 surahs, 6236 ayahs, sha256 verified.
```

### `npm run lint` (`tsc --noEmit`)
```
exit code 0 (0 errors)
```

### `npm run check:contrast`
```
themesChecked: 5, failureCount: 0 (جميع الأزواج >= 4.5:1)
```

### `npm test` (`vitest run`)
```
Test Files  5 passed (5)
     Tests  18 passed (18)
```

### `npm run build` & `npm run audit:density -- --report`
- الحزمة الابتدائية `index-*.js`: انخفضت من **`313.62 KB`** إلى **`140 KB`** (`dist/assets/index-CmLmnSNG.js`).
- عدد العناصر التفاعلية في الطية الأولى عند `390x844`: انخفض من **`13`** إلى **`11`** (ضمن الميزانية `≤ 14`).
- `overflowX`: **`false`** عبر جميع المقاسات (`360x640`, `390x844`, `768x1024`, `1440x900`).
- `consoleErrors`: **`[]`** (صفر أخطاء).

---

## ٣. الانتقال للمرحلة ٢
تم إغلاق المرحلة ١، وتنتقل الخطة إلى **المرحلة ٢: الهوية والأيقونة والافتتاحية المكتوبة بالقلم والتهيئة الأولى**.
