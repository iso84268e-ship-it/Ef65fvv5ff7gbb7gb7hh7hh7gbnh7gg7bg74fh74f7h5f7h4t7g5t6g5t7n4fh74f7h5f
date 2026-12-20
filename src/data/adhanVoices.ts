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
    resName: 'azkar_evening',
    audioUrl: localAssetUrl('audio/azkar/azkar_evening.mp3'),
    route: '/azkar/evening',
  },
  sleep: {
    id: 'sleep',
    title: 'أذكار النوم',
    body: 'باسمك ربي وضعت جنبي وبك أرفعه',
    resName: 'azkar_sleep',
    audioUrl: localAssetUrl('audio/azkar/azkar_sleep.mp3'),
    route: '/azkar/sleep',
  },
  reminder: {
    id: 'reminder',
    title: 'تذكير بالصلاة',
    body: 'حيّ على الصلاة · حيّ على الفلاح',
    resName: 'adhan_reminder',
    audioUrl: localAssetUrl('audio/azkar/adhan_reminder.mp3'),
    route: '/prayer',
  },
};

export const DEFAULT_ADHAN_VOICES: AdhanVoice[] = [
  {
    id: 'alafasy_fajr',
    name: 'الشيخ مشاري راشد العفاسي — أذان الفجر',
    muezzin: 'مشاري راشد العفاسي',
    location: 'الكويت · أذان كامل محلي بدون نت',
    category: 'gulf',
    audioUrl: localAssetUrl('audio/adhan/adhan_alafasy_fajr.mp3'),
    localResName: 'adhan_alafasy_fajr',
    isLocal: true,
    enabled: true,
    isDefault: true,
    isBuiltIn: true,
  },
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
    isBuiltIn: true,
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
  },
  {
    id: 'makkah_fajr',
    name: 'المسجد الحرام — أذان الفجر',
    muezzin: 'أذان الحرم المكي',
    location: 'مكة المكرمة · أذان كامل محلي بدون نت',
    category: 'haramain',
    audioUrl: localAssetUrl('audio/adhan/adhan_makkah_fajr.mp3'),
    localResName: 'adhan_makkah_fajr',
    isLocal: true,
    enabled: true,
    isBuiltIn: true,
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

export function resolveLocalFallbackResName(voice: AdhanVoice | null | undefined): string {
  if (voice?.localResName) return voice.localResName;
  if (voice?.id) {
    const localMatch = DEFAULT_ADHAN_VOICES.find((v) => v.id === voice.id && v.localResName);
    if (localMatch?.localResName) return localMatch.localResName;
  }
  return 'adhan_alafasy_fajr';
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
  const cloudDefault = pool.find((v) => v.isDefault);
  return cloudDefault || pool[0] || DEFAULT_ADHAN_VOICES[0];
}
