# تقرير إغلاق المرحلة ٠ — التدقيق والأساس (`docs/PHASE-0-REPORT.md`)

**الحالة:** مكتملة ومعتمدة (بوابة المرحلة ٠ مجتازة)  
**التاريخ:** 2026-12-17

---

## ١. المخرجات المُنجزة
- `docs/PHASE-0.md`: خطة عمل المرحلة ٠.
- `docs/SAKINA-MASTER-PROMPT.md`: المواصفة المرجعية التنفيذية الموحدة («سكينة v3.0»).
- `docs/AUDIT-V3.md`: فحص تجريبي شامل بأدلة `ملف:سطر` والقياسات الفعلية.
- `docs/DECISIONS.md`: سجل القرارات المعمارية ADR-001..007 ومبررات كل اعتمادية.
- أدوات التدقيق الآلية: `scripts/lint-design.mjs`، `scripts/check-contrast.mjs`، `scripts/audit-density.mjs`.
- تنظيف المستودع والاعتماديات:
  - نقل الوثائق المرجعية المؤقتة من `public/assets/aistudio/` إلى `docs/archive/` لمنع تسربها إلى `dist/`.
  - إزالة `bun.lock` وتوليد `package-lock.json` عبر `npm install --legacy-peer-deps`.
  - إزالة `@google/genai` و`motion` غير المستخدمين، ونقل `quran-json` إلى `devDependencies` (تستخدم في `scripts/generate-quran-bundle.mjs` فقط)، وحذف `vendor-motion` من `vite.config.ts`.
  - تثبيت `playwright` و`@axe-core/playwright` و`@firebase/rules-unit-testing`.
- لقطات الأساس في `docs/QA/before/`: ١٣ لقطة أصلية ببصمات `md5sum` فريدة، وإزالة اللقطات القديمة المكررة في جذر `docs/QA/`.

---

## ٢. نتائج الأوامر الفعلية (بوابة المرحلة ٠)

### `npm run verify:quran`
```
Quran verification PASSED: 114 surahs, 6236 ayahs, sha256 verified.
```

### `npm run lint` (`tsc --noEmit`)
```
exit code 0 (0 TypeScript errors)
```

### `npm test` (`vitest run`)
```
Test Files  4 passed (4)
     Tests  14 passed (14)
```

### `npm run build` (`vite build`)
```
exit code 0
dist/assets/index-iYplvoLv.js: 313.62 KB
dist/assets/vendor-react-joPDWS14.js: 414.92 KB
dist/assets/vendor-firebase-BrGWsc9U.js: 601.60 KB
dist/assets/quran-uthmani-BR2hxt0z.js: 1,547.10 KB
Total JS: 3,138.60 KB
```

### `npm run lint:design -- --report`
- `sub12pxCount`: `97`
- `weightsOver600Count`: `266`
- `radiiCount`: `12` (`rounded-lg`, `xl`, `2xl`, `3xl`, `full`, `[20..32px]`)
- `rawColorsInComponentsCount`: `274`
- `physicalRtlCount`: `105`
- `zLayersCount`: `9`
- `legacyMakerCount`: `5`

### `npm run check:contrast -- --report`
- إجمالي القوالب المفحوصة: `9` كتل سمات في `src/index.css`
- عدد الإخفاقات: `4` إخفاقات في `onPrimary/primary` في السمات الداكنة (`mihrab_night` `3.06:1`, `fajr_dawn` `2.76:1`, `maghrib_dusk` `2.89:1`, `isha_night` `3.06:1`)

### `npm run audit:density -- --capture-before`
- `360x640`: `overflowX: false`, `aboveFoldInteractive: 13`, `surahRowsInViewport: 4`
- `390x844`: `overflowX: false`, `aboveFoldInteractive: 13`, `surahRowsInViewport: 7`, `baqarahDomNodes: 8659`
- `768x1024`: `overflowX: false`, `aboveFoldInteractive: 13`, `surahRowsInViewport: 12`
- `1440x900`: `overflowX: false`, `aboveFoldInteractive: 14`, `surahRowsInViewport: 11`
- `consoleErrors`: `[]` (صفر أخطاء)
- `md5sum docs/QA/before/*.png`: ١٣ بصمة مختلفة (صفر تكرارات).

---

## ٣. جاهزية الانتقال للمرحلة ١
تمت جميع متطلبات المرحلة ٠ بنجاح، وتنتقل الخطة الآن إلى **المرحلة ١: نظام «سكينة» والهيكل والتنقل**.
