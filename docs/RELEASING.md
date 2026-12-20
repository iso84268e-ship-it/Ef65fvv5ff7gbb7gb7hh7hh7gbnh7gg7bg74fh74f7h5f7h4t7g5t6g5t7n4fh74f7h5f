# دليل البناء والنشر — تطبيق «القارئ فريد حسين»

## ١. المتطلبات المحلية
- Node.js 22+ وnpm
- حساب مشروع Firebase (`fareed-hussein-9e0b7` كما في `firebase-applet-config.json`)
- لتغليف Android: Java 21 + Android SDK (أو التشغيل التلقائي عبر GitHub Actions)
- لتغليف iOS: جهاز macOS + Xcode 16+
- لتغليف Desktop (Windows/macOS): Rust + Tauri CLI v2

## ٢. البناء والتحقق المحلي (الويب وPWA)
```bash
npm ci
npm run verify:quran
npm run lint
npm test
npm run build
```

## ٣. تفعيل المالك الأول وقواعد Firebase (إجراء حصري بالمالك إسلام رمضان)
١. أنشئ ملف مفتاح حساب خدمة Firebase Admin محليًا (لا يُرفع إلى Git أبدًا).
٢. نفّذ:
```bash
GOOGLE_APPLICATION_CREDENTIALS=./serviceAccountKey.json node scripts/bootstrap-owner.mjs <YOUR_OWNER_EMAIL>
```
٣. انشر قواعد الحماية المحدّثة:
```bash
firebase deploy --only firestore:rules,storage
```

## ٤. بناء الحزم الأصلية (Android / iOS / Windows / macOS)
- ادفع وسمًا (Tag) مثل `v1.0.0` إلى مستودع GitHub لتعمل مسارات:
  - `.github/workflows/android.yml` → APK + AAB
  - `.github/workflows/ios.yml` → iOS Archive
  - `.github/workflows/desktop.yml` → Windows Installer + macOS DMG
  - `.github/workflows/pages.yml` → نشر الويب على GitHub Pages
