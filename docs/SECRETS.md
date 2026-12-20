# دليل الأسرار والمتغيرات السرية (GitHub Secrets)

| الاسم | الموضع | الاستخدام |
|---|---|---|
| `ANDROID_KEYSTORE_BASE64` | GitHub Secrets | ملف مفتاح توقيع Android Release محوّل إلى Base64 |
| `ANDROID_KEYSTORE_PASSWORD` | GitHub Secrets | كلمة مرور Keystore |
| `ANDROID_KEY_ALIAS` | GitHub Secrets | اسم الـ Alias لمفتاح التوقيع |
| `ANDROID_KEY_PASSWORD` | GitHub Secrets | كلمة مرور المفتاح |
| `APPLE_CERTIFICATE_BASE64` *(اختياري لتوزيع App Store)* | GitHub Secrets | شهادة التوقيع لتصدير `.ipa` موقّع |
| `ALIGNMENT_SERVICE_URL` *(اختياري على الخادم)* | متغير بيئة الخادم `server.ts` | عنوان خدمة WhisperX / wav2vec2 للمحاذاة الآلية للصوت |
| `ALIGNMENT_SERVICE_SECRET` *(اختياري على الخادم)* | متغير بيئة الخادم `server.ts` | رمز مصادقة Bearer لخدمة المحاذاة |

> **تنبيه أمني:** لا تضع أبدًا أي مفاتيح خدمة (`serviceAccountKey.json`) أو أسرار خاصة داخل الكود المصدري أو ملفات الواجهة.
