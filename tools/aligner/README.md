# Sakina CTC Forced Alignment Service (`tools/aligner`)

خدمة محاذاة صوتية مستقلة مبنية بـ **FastAPI + Wav2Vec2-CTC** لمحاذاة تلاوات القارئ فريد حسين مع النص القرآني على مستوى الآية والكلمة.

## التشغيل المحلي أو عبر Docker

```bash
cd tools/aligner
docker build -t sakina-aligner .
docker run -p 8080:8080 -e ALIGNMENT_SERVICE_SECRET="replace-me" sakina-aligner
```

ثم اضبط متغير البيئة في الخادم الرئيسي (`server.ts`):

```env
ALIGNMENT_SERVICE_URL=http://localhost:8080
ALIGNMENT_SERVICE_SECRET=replace-me
```

## النشر على Cloud Run

```bash
gcloud run deploy sakina-aligner --source tools/aligner --region europe-west1 --memory 4Gi
```
