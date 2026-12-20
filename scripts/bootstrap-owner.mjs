#!/usr/bin/env node
/**
 * Local administrative bootstrap script (NOT bundled with the frontend).
 * Grants the 'owner' custom claim and protected `roles/{uid}` document
 * using a Firebase Admin service account credential.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/bootstrap-owner.mjs <USER_EMAIL_OR_UID>
 */

console.log(`
====================================================================
تهيئة صلاحية المالك عبر Firebase Admin SDK
====================================================================
1. حمّل ملف مفتاح حساب الخدمة (Service Account JSON) من Firebase Console
   ولا تضعه أبدًا داخل المستودع أو Git.
2. ثبّت حزمة firebase-admin مؤقتًا محليًا أو استخدم بيئة آمنة:
   npm install --no-save firebase-admin
3. شغّل الكود التالي مع استبدال البريد بمعرّف المالك الحقيقي:

   node -e '
     const admin = require("firebase-admin");
     const fs = require("fs");
     const cfg = JSON.parse(fs.readFileSync("./firebase-applet-config.json", "utf8"));
     admin.initializeApp({ projectId: cfg.projectId });
     (async () => {
       const identifier = process.argv[1];
       const user = identifier.includes("@")
         ? await admin.auth().getUserByEmail(identifier)
         : await admin.auth().getUser(identifier);
       await admin.auth().setCustomUserClaims(user.uid, { role: "owner" });
       const db = admin.firestore();
       await db.collection("roles").doc(user.uid).set({
         uid: user.uid,
         role: "owner",
         grantedAt: Date.now()
       });
       console.log("Owner claim & roles/" + user.uid + " granted cleanly.");
     })();
   ' "<USER_EMAIL_OR_UID>"

ملاحظة: بعد تشغيل هذا الأمر، يجب على المالك تسجيل الخروج ثم الدخول مجددًا لتحديث رمز JWT.
====================================================================
`);
