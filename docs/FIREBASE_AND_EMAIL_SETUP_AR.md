# دليل ربط Firebase وتخصيص رسائل البريد — القارئ فريد حسين

المشروع المستهدف: **`fareed-hussein-9e0b7`**
قاعدة البيانات المربوطة في التطبيق: **`ai-studio-fareeed-fbd15ae0-9138-415b-9e4e-3d2b7e0e7fdb`**

## أولًا: خطوات الربط في Firebase Console
1. افتح: `https://console.firebase.google.com/project/fareed-hussein-9e0b7/authentication/providers`
2. فعّل طريقتَي الدخول:
   - **Email/Password**
   - **Google**
3. افتح **Authentication ← Settings ← Authorized domains** وأضف النطاقات التالية:
   - `fareed-hussein-9e0b7.firebaseapp.com`
   - `iso84268e-ship-it.github.io`
   - `ais-dev-7ghtzgxcsafomivlr5v3yy-259213903246.europe-west2.run.app`
   - `ais-pre-7ghtzgxcsafomivlr5v3yy-259213903246.europe-west2.run.app`
4. تم نشر `firestore.rules` تلقائيًا على قاعدة البيانات المربوطة. ويمكنك مراجعتها دائمًا من **Firestore Database ← Rules** (تأكد من اختيار قاعدة `ai-studio-fareeed-fbd15ae0-9138-415b-9e4e-3d2b7e0e7fdb` أو `(default)` إن كنت تستخدمها يدويًا).
5. افتح **Storage ← Rules** والصق محتوى ملف `storage.rules` ثم اضغط **Publish**. (ملاحظة: إن كانت صلاحيات القارئ مخزّنة في قاعدة `ai-studio-fareeed-fbd15ae0-9138-415b-9e4e-3d2b7e0e7fdb` فقط، استبدل `(default)` بهذا المعرّف داخل `storage.rules` عند النشر في Console).
6. تأكد من صحة بريد القارئ الافتراضي (`fareedhosiensinger@gmail.com`) ومن توثيق البريد (Email Verified).

## ثانيًا: تخصيص رسائل البريد (اسم المرسل + قالب عربي)
افتح: `https://console.firebase.google.com/project/fareed-hussein-9e0b7/authentication/emails`

1. في **Sender name** اكتب:
   `فريق دعم تطبيق القارئ فريد حسين`
2. في **Email address verification**:
   - **Subject:** `تأكيد بريدك الإلكتروني — تطبيق القارئ فريد حسين`
   - **Message:** الصق النص العربي الجاهز من زر «نسخ رسالة التحقق» داخل تبويب المستخدمين في الديوان.
3. في **Password reset**:
   - **Subject:** `تعيين أو استعادة كلمة المرور — تطبيق القارئ فريد حسين`
   - **Message:** الصق النص العربي الجاهز من زر «نسخ رسالة كلمة المرور» داخل تبويب المستخدمين في الديوان.
4. لقوالب HTML المزوّدة بصورة القارئ (توجد جاهزة في `public/email-templates/verify-email.html` و`public/email-templates/reset-password.html`):
   - فعّل **Custom SMTP** في نفس الصفحة (مثل Resend / SendGrid / Brevo) وأرسل القالبين عبر Cloud Function أو خادم بريدك.
   - لإظهار صورة القارئ كصورة بروفايل للمرسل لدى مستلمي Gmail: أضف صورة القارئ على حساب البريد المرسل بنطاق مخصص مع سجل **BIMI**، كما يمكنك رفع صورة القارئ كشعار التطبيق في **Google Cloud Console ← OAuth consent screen**.

## ثالثًا: تفعيل Google Sign-In وبناء تطبيقات الهاتف على GitHub Actions
في مستودع GitHub افتح **Settings ← Secrets and variables ← Actions** وأضف الأسرار التالية:

### توقيع Android (للتحديث فوق النسخة السابقة بدون حذف)
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

### ربط Firebase الأصلي على Android و iOS (اختياري لكن مطلوب للمصادقة الأصلية داخل التطبيق)
- `GOOGLE_SERVICES_JSON_BASE64` — محتوى ملف `google-services.json` مشفّر بـ Base64 (سير العمل يكتبه تلقائيًا إلى `android/app/google-services.json`).
- `GOOGLE_SERVICE_INFO_PLIST_BASE64` — محتوى ملف `GoogleService-Info.plist` مشفّر بـ Base64 (سير العمل يكتبه تلقائيًا إلى `ios/App/App/GoogleService-Info.plist`).

لتفعيل تسجيل الدخول الأصلي بحساب Google داخل Android/iOS أضف أيضًا بصمتي `SHA-1` و`SHA-256` في **Project Settings ← Your apps** داخل Firebase Console.
