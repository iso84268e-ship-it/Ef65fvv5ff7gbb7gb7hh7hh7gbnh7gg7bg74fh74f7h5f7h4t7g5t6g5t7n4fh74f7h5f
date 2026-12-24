import type { AdhanCategory, AdhanVoice } from '../types';

export const ADHAN_PREF_STORAGE_KEY = 'fareed_adhan_voice_pref_v1';

export const ADHAN_CATEGORY_LABELS: Record<AdhanCategory, string> = {
  haramain: 'الحرمان الشريفان',
  egypt: 'مدرسة مصر',
  aqsa: 'المسجد الأقصى',
  gulf: 'الخليج العربي',
  maghreb: 'المغرب العربي',
  custom: 'مضاف من الإدارة',
};

function localAssetUrl(relativePath: string): string {
  const base = (import.meta.env?.BASE_URL || '/').replace(/\/+$/, '');
  const clean = relativePath.replace(/^\/+/, '');
  return `${base}/${clean}`;
}

export interface LocalAzkarAudioClip {
  id: 'morning' | 'evening' | 'sleep' | 'reminder';
  title: string;
  body: string;
  resName: string;
  audioUrl: string;
  route: string;
}

export const ADHAN_RATINGS_STORAGE_KEY = 'fareed_adhan_voice_ratings_v1';

export const LOCAL_AZKAR_AUDIO: Record<'morning' | 'evening' | 'sleep' | 'reminder', LocalAzkarAudioClip> = {
  morning: {
    id: 'morning',
    title: 'أذكار الصباح',
    body: 'أصبحنا وأصبح الملك لله — حصّن يومك بالأذكار',
    resName: '',
    audioUrl: '',
    route: '/azkar/morning',
  },
  evening: {
    id: 'evening',
    title: 'أذكار المساء',
    body: 'أمسينا وأمسى الملك لله — طمئن قلبك بذكر الله',
    resName: '',
    audioUrl: '',
    route: '/azkar/evening',
  },
  sleep: {
    id: 'sleep',
    title: 'أذكار النوم',
    body: 'باسمك ربي وضعت جنبي وبك أرفعه',
    resName: '',
    audioUrl: '',
    route: '/azkar/sleep',
  },
  reminder: {
    id: 'reminder',
    title: 'تذكير بالصلاة',
    body: 'حيّ على الصلاة · حيّ على الفلاح',
    resName: '',
    audioUrl: '',
    route: '/prayer',
  },
};

export const DEFAULT_ADHAN_VOICES: AdhanVoice[] = [
  {
    id: 'minshawi',
    name: 'الشيخ محمد صديق المنشاوي',
    muezzin: 'محمد صديق المنشاوي',
    location: 'مصر · المسجد الأموي · محلي بدون نت',
    category: 'egypt',
    audioUrl: localAssetUrl('audio/adhan/adhan_minshawi.mp3'),
    localResName: 'adhan_minshawi',
    isLocal: true,
    enabled: true,
    isDefault: true,
    isBuiltIn: true,
    fajrOnly: false,
  },
  {
    id: 'alafasy_fajr',
    name: 'الشيخ مشاري راشد العفاسي — أذان الفجر',
    muezzin: 'مشاري راشد العفاسي',
    location: 'الكويت · خاص بالفجر (الصلاة خير من النوم)',
    category: 'gulf',
    audioUrl: localAssetUrl('audio/adhan/adhan_alafasy_fajr.mp3'),
    localResName: 'adhan_alafasy_fajr',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'qatami',
    name: 'الشيخ ناصر القطامي',
    muezzin: 'ناصر القطامي',
    location: 'الرياض · أذان كامل محلي بدون نت',
    category: 'gulf',
    audioUrl: localAssetUrl('audio/adhan/adhan_qatami.mp3'),
    localResName: 'adhan_qatami',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
    fajrOnly: false,
  },
  {
    id: 'makkah_fajr',
    name: 'المسجد الحرام — أذان الفجر',
    muezzin: 'أذان الحرم المكي',
    location: 'مكة المكرمة · خاص بالفجر (الصلاة خير من النوم)',
    category: 'haramain',
    audioUrl: localAssetUrl('audio/adhan/adhan_makkah_fajr.mp3'),
    localResName: 'adhan_makkah_fajr',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'issam_bukhari',
    name: 'الشيخ عصام البخاري — المسجد النبوي',
    muezzin: 'عصام البخاري',
    location: 'المدينة المنورة · محلي بدون نت',
    category: 'haramain',
    audioUrl: localAssetUrl('audio/adhan/adhan_issam_bukhari.mp3'),
    localResName: 'adhan_issam_bukhari',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'imadi',
    name: 'الشيخ أحمد العمادي',
    muezzin: 'أحمد العمادي',
    location: 'قطر · أذان كامل محلي بدون نت',
    category: 'gulf',
    audioUrl: localAssetUrl('audio/adhan/adhan_imadi.mp3'),
    localResName: 'adhan_imadi',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'hamathani',
    name: 'الشيخ ماجد الهمذاني',
    muezzin: 'ماجد الهمذاني',
    location: 'دبي · أذان كامل محلي بدون نت',
    category: 'gulf',
    audioUrl: localAssetUrl('audio/adhan/adhan_hamathani.mp3'),
    localResName: 'adhan_hamathani',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'slimane',
    name: 'الشيخ مختار حاج سليمان',
    muezzin: 'مختار حاج سليمان',
    location: 'الجزائر · أذان كامل محلي بدون نت',
    category: 'maghreb',
    audioUrl: localAssetUrl('audio/adhan/adhan_slimane.mp3'),
    localResName: 'adhan_slimane',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'farooq_hadrawi',
    name: 'الشيخ فاروق حضراوي — المسجد الحرام',
    muezzin: 'فاروق حضراوي',
    location: 'مكة المكرمة · إصدار قديم نادر (بالإنترنت)',
    category: 'haramain',
    audioUrl: `https://archive.org/download/Makkah-Azan/${encodeURIComponent(
      'yt5s.com - █◄الإصدار الصوتي الرابع قديـم►█ من جنبات المسجد الحرام أذان رهيب للشيخ أبوخالد فاروق حضراوي (128 kbps).mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'hassan_zubaidi',
    name: 'الشيخ حسان زبيدي — المسجد الحرام',
    muezzin: 'حسان زبيدي',
    location: 'مكة المكرمة · تسجيل تاريخي (بالإنترنت)',
    category: 'haramain',
    audioUrl: `https://archive.org/download/Makkah-Azan/${encodeURIComponent(
      'yt5s.com - █◄الإصدار الصوتي الرابع قديـم►█ أذان تاريخي قمة في الروعة للشيخ حسان زبيدي (128 kbps).mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'majed_abbas',
    name: 'الشيخ ماجد العباس — المسجد الحرام',
    muezzin: 'ماجد العباس',
    location: 'مكة المكرمة · أذان نادر (بالإنترنت)',
    category: 'haramain',
    audioUrl: `https://archive.org/download/Makkah-Azan/${encodeURIComponent(
      'yt5s.com - █◄الإصدار الصوتي الرابع قديـم►█ أذان نادر ورائع للمؤذن ماجد العباس (128 kbps).mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'faisal_noman',
    name: 'الشيخ فيصل بن عبد الملك النعمان',
    muezzin: 'فيصل النعمان',
    location: 'المدينة المنورة · المسجد النبوي (بالإنترنت)',
    category: 'haramain',
    audioUrl:
      'https://archive.org/download/20230126_20230126_0359/020-fisal-alnoman__up_by_muslem.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'surayhi',
    name: 'الشيخ عبد المجيد السريحي — المسجد النبوي',
    muezzin: 'عبد المجيد السريحي',
    location: 'المدينة المنورة · أذان العشاء (بالإنترنت)',
    category: 'haramain',
    audioUrl: `https://archive.org/download/20250408_20250408_1015/${encodeURIComponent(
      'أذان العشاء للمؤذن #عبدالمجيد_السريحي  - الاثنين ٢ شوال ١٤٤٦هـ.mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'ali_suwaisi',
    name: 'الشيخ علي حجاج السويسي',
    muezzin: 'علي حجاج السويسي',
    location: 'مصر · المدرسة المصرية الكلاسيكية (بالإنترنت)',
    category: 'egypt',
    audioUrl: `https://archive.org/download/VlcRecord2018092819h25m15sALQuranALKaremNoevent201809281503041.mpg/${encodeURIComponent(
      'vlc-record-2018-09-28-19h25m15s-AL-Quran AL_Karem noevent 20180928_150304 #1.mpg-.mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'aqsa_qadmani',
    name: 'الشيخ عادل القضماني — المسجد الأقصى',
    muezzin: 'عادل القضماني',
    location: 'القدس الشريف · المسجد الأقصى المبارك (بالإنترنت)',
    category: 'aqsa',
    audioUrl: `https://archive.org/download/25-1445-10-10-2023/${encodeURIComponent(
      'أذان العشاء يرفعه عادل القضماني من المسجد الأقصى المبارك  الأحد 23 ربيع الأول 1445هجري 8 10 2023م.mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'aqsa_qazzaz',
    name: 'الشيخ ناجي القزاز — المسجد الأقصى',
    muezzin: 'ناجي القزاز',
    location: 'القدس الشريف · المسجد الأقصى المبارك (بالإنترنت)',
    category: 'aqsa',
    audioUrl: `https://archive.org/download/25-1445-10-10-2023/${encodeURIComponent(
      'أذان العشاء يرفعه ناجي القزاز من المسجد الأقصى المبارك  الإثنين 24 ربيع الأول 1445هجري 9 10 2023م.mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  // Verified legendary muezzins from Haramain, Egypt, Al-Aqsa, Gulf & Maghreb
  {
    id: 'ali_mulla_makkah',
    name: 'الشيخ علي أحمد ملا — المسجد الحرام',
    muezzin: 'علي أحمد ملا',
    location: 'مكة المكرمة · شيخ مؤذني الحرم المكي (بالإنترنت)',
    category: 'haramain',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/047--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'muhammad_ramal_makkah',
    name: 'الشيخ محمد رمل — المسجد الحرام',
    muezzin: 'محمد رمل',
    location: 'مكة المكرمة · أذان الحرم المكي التاريخي (بالإنترنت)',
    category: 'haramain',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/021--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'madinah_fajr',
    name: 'المسجد النبوي — أذان الفجر',
    muezzin: 'أذان الحرم النبوي',
    location: 'المدينة المنورة · خاص بالفجر (بالإنترنت)',
    category: 'haramain',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/034--.mp3',
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'madinah_general',
    name: 'المسجد النبوي — أذان خاشع',
    muezzin: 'أذان الحرم النبوي',
    location: 'المدينة المنورة · المسجد النبوي الشريف (بالإنترنت)',
    category: 'haramain',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/062--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'abdul_basit_cairo',
    name: 'الشيخ عبد الباسط عبد الصمد — أذان القاهرة',
    muezzin: 'عبد الباسط عبد الصمد',
    location: 'مصر · الأذان المصري الخالد (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/041--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'abdul_basit_isha',
    name: 'الشيخ عبد الباسط عبد الصمد — أذان مطوّل',
    muezzin: 'عبد الباسط عبد الصمد',
    location: 'مصر · تسجيل مطوّل نادر (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/017-_-.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'rifaat_cairo',
    name: 'الشيخ محمد رفعت — أذان القاهرة التاريخي',
    muezzin: 'محمد رفعت',
    location: 'مصر · قيثارة السماء (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/042--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'rifaat_maghrib',
    name: 'الشيخ محمد رفعت — أذان المغرب النادر',
    muezzin: 'محمد رفعت',
    location: 'مصر · تسجيل إذاعي تاريخي (بالإنترنت)',
    category: 'egypt',
    audioUrl: `https://archive.org/download/moharram1965_gmail_20180227/${encodeURIComponent(
      'اذان المغرب لفضيلة الشيخ محمد رفعت رحمة الله  احمد عبده ومدارس التلاوة.mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'husary_cairo',
    name: 'الشيخ محمود خليل الحصري — أذان القاهرة',
    muezzin: 'محمود خليل الحصري',
    location: 'مصر · شيخ المقارئ المصرية (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/044--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'mustafa_ismail',
    name: 'الشيخ مصطفى إسماعيل — الأذان الخالد',
    muezzin: 'مصطفى إسماعيل',
    location: 'مصر · المدرسة المصرية الكلاسيكية (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/068-.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'ahmed_nuinaa',
    name: 'الشيخ أحمد نعينع — أذان القاهرة',
    muezzin: 'أحمد نعينع',
    location: 'مصر · أداء خاشع عذب (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/040--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'ahmed_nuinaa_fajr',
    name: 'الشيخ أحمد نعينع — أذان الفجر',
    muezzin: 'أحمد نعينع',
    location: 'مصر · خاص بالفجر (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/035-.mp3',
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'muhammad_ali_banna',
    name: 'الشيخ محمود علي البنا — أذان القاهرة',
    muezzin: 'محمود علي البنا',
    location: 'مصر · صوت رخيم خاشع (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/043--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'shuaishaa_cairo',
    name: 'الشيخ أبو العينين شعيشع — أذان القاهرة',
    muezzin: 'أبو العينين شعيشع',
    location: 'مصر · عمالقة التلاوة (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/071--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'sayed_metwally',
    name: 'الشيخ السيد متولي عبد العال',
    muezzin: 'السيد متولي عبد العال',
    location: 'مصر · نبرة إيمانية نادرة (بالإنترنت)',
    category: 'egypt',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/061---.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'aqsa_qadmani_fajr',
    name: 'الشيخ عادل القضماني — أذان الفجر (الأقصى)',
    muezzin: 'عادل القضماني',
    location: 'القدس الشريف · خاص بالفجر (بالإنترنت)',
    category: 'aqsa',
    audioUrl: `https://archive.org/download/25-1445-10-10-2023/${encodeURIComponent(
      'أذان الفجر يرفعه عادل القضماني من المسجد الأقصى المبارك  الثلاثاء 25 ربيع الأول 1445هجري 10 10 2023.mp3'
    )}`,
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'quds_fajr',
    name: 'المسجد الأقصى — أذان الفجر (القدس)',
    muezzin: 'أذان القدس الشريف',
    location: 'فلسطين · خاص بالفجر (بالإنترنت)',
    category: 'aqsa',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/069--.mp3',
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'suhaib_hani_palestine',
    name: 'الشيخ صهيب هاني — أذان فلسطين',
    muezzin: 'صهيب هاني',
    location: 'فلسطين · أداء مؤثر خاشع (بالإنترنت)',
    category: 'aqsa',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/054--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'alafasy_general',
    name: 'الشيخ مشاري راشد العفاسي — أذان عام',
    muezzin: 'مشاري راشد العفاسي',
    location: 'الكويت · للصلوات الخمس (بالإنترنت)',
    category: 'gulf',
    audioUrl: 'https://cdn.aladhan.com/audio/adhans/a9.mp3',
    enabled: true,
    isBuiltIn: true,
    fajrOnly: false,
  },
  {
    id: 'ahmed_nawaf_fajr',
    name: 'الشيخ أحمد نواف المجلاد — أذان الفجر',
    muezzin: 'أحمد نواف المجلاد',
    location: 'الخليج · خاص بالفجر (بالإنترنت)',
    category: 'gulf',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/037-.mp3',
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'rajhi_riyadh',
    name: 'مؤذن جامع الراجحي — الرياض',
    muezzin: 'جامع الراجحي',
    location: 'المملكة العربية السعودية · الرياض (بالإنترنت)',
    category: 'gulf',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/089-1.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'muscat_oman',
    name: 'أذان مسقط — سلطنة عُمان',
    muezzin: 'أذان سلطنة عُمان',
    location: 'عُمان · نداء هادئ عذب (بالإنترنت)',
    category: 'gulf',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/060--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'tunisia_adhan',
    name: 'الأذان التونسي العريق',
    muezzin: 'أذان تونس',
    location: 'تونس · مقام مغاربي أصيل (بالإنترنت)',
    category: 'maghreb',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/063--.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'algeria_fajr',
    name: 'أذان الفجر — الجزائر',
    muezzin: 'أذان الجزائر',
    location: 'الجزائر · خاص بالفجر (بالإنترنت)',
    category: 'maghreb',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/031--.mp3',
    enabled: true,
    isBuiltIn: true,
    fajrOnly: true,
  },
  {
    id: 'bahloul_libya',
    name: 'الشيخ البهلول أبو عرقوب — ليبيا',
    muezzin: 'البهلول أبو عرقوب',
    location: 'ليبيا · أداء مغاربي خاشع (بالإنترنت)',
    category: 'maghreb',
    audioUrl: 'https://archive.org/download/AdhaN_M_up-by-muslem/025-1.mp3',
    enabled: true,
    isBuiltIn: true,
  },
  {
    id: 'mustafa_ozcan_turkey',
    name: 'الحافظ مصطفى أوزجان — تركيا',
    muezzin: 'مصطفى أوزجان',
    location: 'تركيا · المقام العثماني الهادئ (بالإنترنت)',
    category: 'custom',
    audioUrl: 'https://cdn.aladhan.com/audio/adhans/a2.mp3',
    enabled: true,
    isBuiltIn: true,
  },
];

export function isValidAdhanAudioUrl(url: string): boolean {
  const trimmed = (url || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/audio/') || trimmed.startsWith('./audio/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isFajrOnlyVoice(voice: AdhanVoice | null | undefined): boolean {
  if (!voice) return false;
  if (typeof voice.fajrOnly === 'boolean') return voice.fajrOnly;
  const text = `${voice.id || ''} ${voice.localResName || ''} ${voice.name || ''}`.toLowerCase();
  return text.includes('fajr') || text.includes('الفجر');
}

export function resolveLocalFallbackResName(voice: AdhanVoice | null | undefined): string {
  if (voice?.localResName) return voice.localResName;
  if (voice?.id) {
    const localMatch = DEFAULT_ADHAN_VOICES.find((v) => v.id === voice.id && v.localResName);
    if (localMatch?.localResName) return localMatch.localResName;
  }
  return 'adhan_minshawi';
}

export function resolveLocalAdhanResNameForPrayer(
  voice: AdhanVoice | null | undefined,
  prayerKey?: string | null
): string {
  const candidate = resolveLocalFallbackResName(voice);
  const isFajr = prayerKey === 'fajr';
  if (!isFajr && (candidate.includes('fajr') || isFajrOnlyVoice(voice))) {
    return 'adhan_minshawi';
  }
  return candidate;
}

export function mergeAdhanVoices(cloudVoices: AdhanVoice[]): AdhanVoice[] {
  const cloudById = new Map<string, AdhanVoice>();
  cloudVoices.forEach((v) => {
    if (v && v.id && v.name && isValidAdhanAudioUrl(v.audioUrl)) {
      cloudById.set(v.id, v);
    }
  });

  const hasCloudDefault = Array.from(cloudById.values()).some(
    (v) => v.isDefault && v.enabled !== false
  );

  const builtIns = DEFAULT_ADHAN_VOICES.map((base) => {
    const override = cloudById.get(base.id);
    if (!override) {
      return hasCloudDefault ? { ...base, isDefault: false } : base;
    }
    cloudById.delete(base.id);
    // Keep bundled local audio URL & resName for built-in local voices so offline/zero-lag stays guaranteed
    const keepLocal = Boolean(base.isLocal && base.localResName);
    return {
      ...base,
      ...override,
      id: base.id,
      audioUrl: keepLocal ? base.audioUrl : override.audioUrl || base.audioUrl,
      localResName: base.localResName,
      isLocal: base.isLocal,
      isBuiltIn: true,
      enabled: override.enabled !== false,
      isDefault: Boolean(override.isDefault),
    };
  });

  const customs = Array.from(cloudById.values())
    .map((v) => ({
      ...v,
      category: v.category || 'custom',
      enabled: v.enabled !== false,
      isBuiltIn: false,
      isDefault: Boolean(v.isDefault),
    }))
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  return [...customs, ...builtIns];
}

export function getSelectedAdhanVoiceId(): string | null {
  try {
    const raw = localStorage.getItem(ADHAN_PREF_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function setSelectedAdhanVoiceId(voiceId: string): void {
  try {
    localStorage.setItem(ADHAN_PREF_STORAGE_KEY, voiceId);
  } catch {
    // ignore storage errors
  }
}

export function resolveActiveAdhanVoice(
  voices: AdhanVoice[],
  preferredId?: string | null
): AdhanVoice {
  const enabledVoices = voices.filter((v) => v.enabled !== false);
  const pool = enabledVoices.length > 0 ? enabledVoices : DEFAULT_ADHAN_VOICES;

  const targetId = preferredId ?? getSelectedAdhanVoiceId();
  if (targetId) {
    const match = pool.find((v) => v.id === targetId);
    if (match) return match;
  }
  const cloudDefault = pool.find((v) => v.isDefault && !isFajrOnlyVoice(v));
  const nonFajrFallback = pool.find((v) => !isFajrOnlyVoice(v));
  return cloudDefault || nonFajrFallback || pool[0] || DEFAULT_ADHAN_VOICES[0];
}

/**
 * Resolves the exact muezzin voice for a specific prayer:
 * - Fajr may use an explicitly assigned Fajr voice (defaults to alafasy_fajr if user hasn't picked one for Fajr).
 * - Dhuhr / Asr / Maghrib / Isha NEVER use a Fajr-only voice («الصلاة خير من النوم»).
 */
export function resolveAdhanVoiceForPrayer(
  voices: AdhanVoice[],
  preferredId: string | null | undefined,
  prayerKey: string,
  perPrayerVoiceIds?: Partial<Record<string, string>>
): AdhanVoice {
  const enabledVoices = voices.filter((v) => v.enabled !== false);
  const pool = enabledVoices.length > 0 ? enabledVoices : DEFAULT_ADHAN_VOICES;
  const isFajr = prayerKey === 'fajr';

  const assignedId = perPrayerVoiceIds?.[prayerKey];
  if (assignedId) {
    const assigned = pool.find((v) => v.id === assignedId);
    if (assigned && (isFajr || !isFajrOnlyVoice(assigned))) {
      return assigned;
    }
  }

  const base = resolveActiveAdhanVoice(pool, preferredId);
  if (isFajr) {
    return base;
  }

  if (!isFajrOnlyVoice(base)) {
    return base;
  }

  const safeNonFajr =
    pool.find((v) => v.id === 'minshawi' && !isFajrOnlyVoice(v)) ||
    pool.find((v) => v.isDefault && !isFajrOnlyVoice(v)) ||
    pool.find((v) => !isFajrOnlyVoice(v));
  return safeNonFajr || DEFAULT_ADHAN_VOICES[0];
}

export function getAdhanVoiceRatings(): Record<string, number> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(ADHAN_RATINGS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const clean: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 1 && n <= 5) {
        clean[k] = Math.round(n);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function setAdhanVoiceRating(voiceId: string, stars: number): Record<string, number> {
  const current = getAdhanVoiceRatings();
  const clamped = Math.max(0, Math.min(5, Math.round(stars)));
  if (clamped === 0) {
    delete current[voiceId];
  } else {
    current[voiceId] = clamped;
  }
  try {
    localStorage.setItem(ADHAN_RATINGS_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // ignore storage errors
  }
  return current;
}
