# خطة المرحلة ٠ — التدقيق والأساس (`docs/PHASE-0.md`)

**الحالة:** قيد التنفيذ  
**المرجع الحاكم:** Master Prompt v3.0 («سكينة»)

## الأهداف
1. إتمام القراءة الفعلية لكل ملفات المستودع والتحقق من أرقام القياس الثابت والعيوب الوظيفية والبصرية والأمنية في `docs/AUDIT-V3.md`.
2. إزالة الملفات المرجعية النصية من `public/assets/aistudio/` (نقلها إلى `docs/archive/`) حتى لا تتسرب إلى `dist/`.
3. توحيد مدير الحزم عبر `npm` وتوليد `package-lock.json` وحذف `bun.lock` وتنظيف الاعتماديات غير المستخدمة (`@google/genai`، `motion`) بعد التحقق، وتوثيق كل اعتمادية في `docs/DECISIONS.md`.
4. إضافة سكربتات التدقيق الآلي القابلة للقياس:
   - `scripts/lint-design.mjs` (`lint:design`)
   - `scripts/check-contrast.mjs` (`check:contrast`)
   - `scripts/audit-density.mjs` (`audit:density`)
5. تثبيت أدوات القياس والاختبار (`playwright`, `@axe-core/playwright`, `@firebase/rules-unit-testing`)، والتقاط لقطات الأساس الحقيقية في `docs/QA/before/` عبر Chromium لكل الشاشات والسمات والمقاسات (`360×640`, `390×844`, `768×1024`, `1440×900`)، وإصلاح تكرار اللقطات المرصود بالـ `md5sum`.
6. إغلاق بوابة المرحلة ٠ بتقرير `docs/PHASE-0-REPORT.md` يتضمن المخرجات الفعلية لكل أمر.
