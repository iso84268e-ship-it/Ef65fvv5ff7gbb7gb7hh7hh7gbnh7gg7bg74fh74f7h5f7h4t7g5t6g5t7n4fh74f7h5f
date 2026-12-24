import { AUTHENTIC_AZKAR_LIST, type AuthenticDhikr } from './azkarDatabase';
import { getSurahMeta, getSurahVerses } from './quranData';

export type DuaCategoryId =
  | 'all'
  | 'favorites'
  | 'quranic'
  | 'prophets'
  | 'jawami'
  | 'relief'
  | 'rizq'
  | 'healing'
  | 'parents_family'
  | 'istighfar'
  | 'guidance'
  | 'travel_daily';

export interface DuaCategoryMeta {
  id: DuaCategoryId;
  label: string;
  description: string;
}

export interface DuaItem {
  id: string;
  categoryId: Exclude<DuaCategoryId, 'all' | 'favorites'>;
  categoryLabel: string;
  title: string;
  text: string;
  source: string;
  grade: 'قرآن كريم' | 'صحيح' | 'حسن';
  fadl: string;
  repeatCount: number;
  surahNumber?: number;
  ayahStart?: number;
  ayahEnd?: number;
}

interface QuranicDuaRef {
  id: string;
  categoryId: 'quranic' | 'prophets';
  title: string;
  surahNumber: number;
  ayahStart: number;
  ayahEnd: number;
  fadl: string;
  repeatCount?: number;
}

export const DUA_CATEGORIES: DuaCategoryMeta[] = [
  { id: 'all', label: 'الكل', description: 'جميع الأدعية القرآنية والنبوية المأثورة' },
  { id: 'favorites', label: 'المفضلة', description: 'الأدعية التي حفظتها للرجوع السريع' },
  { id: 'quranic', label: 'أدعية قرآنية', description: 'أدعية مختارة مباشرة من المصحف الشريف' },
  { id: 'prophets', label: 'أدعية الأنبياء', description: 'دعوات الرسل والصالحين في القرآن الكريم' },
  { id: 'jawami', label: 'جوامع الدعاء', description: 'أجمع الدعوات النبوية لخيري الدنيا والآخرة' },
  { id: 'relief', label: 'تفريج الكرب والهم', description: 'أدعية الشدة والحزن وانشراح الصدر' },
  { id: 'rizq', label: 'الرزق وقضاء الدين', description: 'طلب البركة والكفاية وتيسير السداد' },
  { id: 'healing', label: 'الشفاء والرقية', description: 'دعوات العافية والحفظ والتحصين' },
  { id: 'parents_family', label: 'الوالدان والذرية', description: 'البر بالأهل وطلب صلاح الذرية والزواج' },
  { id: 'istighfar', label: 'الاستغفار والتوبة', description: 'طلب المغفرة وتجديد العهد مع الله' },
  { id: 'guidance', label: 'الهداية والاستخارة', description: 'طلب الثبات والصواب وحسن الاختيار' },
  { id: 'travel_daily', label: 'السفر والصيام والمواسم', description: 'أدعية السفر والإفطار والمطر والحياة اليومية' },
];

/**
 * Verified Surah/Ayah references pulled dynamically from the bundled Uthmani Quran JSON
 * so every single Quranic supplication is exact, vocalized, and free of manual typos.
 */
const QURANIC_DUA_REFS: QuranicDuaRef[] = [
  // General Quranic Duas
  { id: 'qd_fatihah', categoryId: 'quranic', title: 'أمّ الدعاء وسورة الفاتحة', surahNumber: 1, ayahStart: 1, ayahEnd: 7, fadl: 'أعظم سورة في القرآن وهي الشافية والكافية وأم الدعاء في كل صلاة.' },
  { id: 'qd_hasanah', categoryId: 'quranic', title: 'جامع خيري الدنيا والآخرة', surahNumber: 2, ayahStart: 201, ayahEnd: 201, fadl: 'كان من أكثر دعاء النبي ﷺ طلبًا للحسنة في الدنيا والآخرة.' },
  { id: 'qd_thabat_battle', categoryId: 'quranic', title: 'طلب الصبر والثبات عند الشدائد', surahNumber: 2, ayahStart: 250, ayahEnd: 250, fadl: 'دعاء المؤمنين عند مواجهة المحن طلبًا للثبات والنصر.' },
  { id: 'qd_baqarah_end', categoryId: 'quranic', title: 'خواتيم سورة البقرة', surahNumber: 2, ayahStart: 286, ayahEnd: 286, fadl: 'من قرأ الآيتين من آخر سورة البقرة في ليلة كفتاه.' },
  { id: 'qd_imran_hearts', categoryId: 'quranic', title: 'الثبات على الهداية وعدم الزيغ', surahNumber: 3, ayahStart: 8, ayahEnd: 8, fadl: 'دعاء الراسخين في العلم بحفظ القلب من الانحراف بعد الهداية.' },
  { id: 'qd_imran_forgive', categoryId: 'quranic', title: 'الإقرار بالإيمان وطلب المغفرة', surahNumber: 3, ayahStart: 16, ayahEnd: 16, fadl: 'دعاء المتقين طلبًا للغفران والوقاية من عذاب النار.' },
  { id: 'qd_malik_mulk', categoryId: 'quranic', title: 'الاعتراف بسلطان الله وفضله', surahNumber: 3, ayahStart: 26, ayahEnd: 27, fadl: 'ثناء عظيم يُستحب افتتاح الدعاء به عند طلب الفرج وسعة الرزق.' },
  { id: 'qd_imran_victory', categoryId: 'quranic', title: 'التوبة وتثبيت الأقدام', surahNumber: 3, ayahStart: 147, ayahEnd: 147, fadl: 'دعاء الصابرين بتجاوز الإسراف والذلل والثبات على الحق.' },
  { id: 'qd_ulul_albab', categoryId: 'quranic', title: 'مناجاة أولي الألباب', surahNumber: 3, ayahStart: 191, ayahEnd: 194, fadl: 'آيات جامعة للتفكر والتضرع والمغفرة وحسن الخاتمة.' },
  { id: 'qd_araf_mercy', categoryId: 'quranic', title: 'السلامة من صحبة الظالمين', surahNumber: 7, ayahStart: 47, ayahEnd: 47, fadl: 'دعاء أهل الأعراف طلبًا للرحمة والبعد عن أهل الظلم.' },
  { id: 'qd_araf_opening', categoryId: 'quranic', title: 'طلب الفتح والحكم بالحق', surahNumber: 7, ayahStart: 89, ayahEnd: 89, fadl: 'استفتاح بالله ليقضي بالحق ويفتح أبواب الخير.' },
  { id: 'qd_araf_end', categoryId: 'quranic', title: 'طلب الصبر وحسن الختام', surahNumber: 7, ayahStart: 126, ayahEnd: 126, fadl: 'تضرع المؤمنين بأن يتوفاهم الله مسلمين.' },
  { id: 'qd_kahf_youth', categoryId: 'quranic', title: 'الرحمة والرشد في الأمر', surahNumber: 18, ayahStart: 10, ayahEnd: 10, fadl: 'دعاء الفتية في الكهف حين لجؤوا إلى الله وحده.' },
  { id: 'qd_knowledge', categoryId: 'quranic', title: 'طلب الزيادة في العلم النافع', surahNumber: 20, ayahStart: 114, ayahEnd: 114, fadl: 'الأمر الإلهي الوحيد بالاستزادة من شيء في القرآن هو العلم.' },
  { id: 'qd_devils_refuge', categoryId: 'quranic', title: 'الاستعاذة من همزات الشياطين', surahNumber: 23, ayahStart: 97, ayahEnd: 98, fadl: 'تحصين رباني من الوسوسة ونزغات الشيطان.' },
  { id: 'qd_muminun_mercy', categoryId: 'quranic', title: 'طلب المغفرة والرحمة', surahNumber: 23, ayahStart: 118, ayahEnd: 118, fadl: 'دعاء وجيز جامع بين المغفرة والرحمة.' },
  { id: 'qd_furqan_hell', categoryId: 'quranic', title: 'صرف عذاب جهنم', surahNumber: 25, ayahStart: 65, ayahEnd: 65, fadl: 'من دعاء عباد الرحمن في آخر سورة الفرقان.' },
  { id: 'qd_furqan_family', categoryId: 'quranic', title: 'قرّة العين في الأهل والذرية', surahNumber: 25, ayahStart: 74, ayahEnd: 74, fadl: 'دعاء عباد الرحمن بصلاح الزوج والذرية والإمامة في التقوى.' },
  { id: 'qd_parents_mercy', categoryId: 'quranic', title: 'الدعاء بالرحمة للوالدين', surahNumber: 17, ayahStart: 24, ayahEnd: 24, fadl: 'أعظم صور البر بالوالدين في حياتهما وبعد وفاتهما.' },
  { id: 'qd_entry_exit', categoryId: 'quranic', title: 'صدق المدخل والمخرج', surahNumber: 17, ayahStart: 80, ayahEnd: 80, fadl: 'دعاء التوفيق والنصر في كل خطوة وبداية جديدة.' },
  { id: 'qd_ahqaf_gratitude', categoryId: 'quranic', title: 'شكر النعمة وصلاح الذرية', surahNumber: 46, ayahStart: 15, ayahEnd: 15, fadl: 'دعاء مأثور لمن بلغ رشده شكرًا للنعمة وبرًّا بالوالدين.' },
  { id: 'qd_hashr_hearts', categoryId: 'quranic', title: 'سلامة الصدر للمؤمنين', surahNumber: 59, ayahStart: 10, ayahEnd: 10, fadl: 'تطهير القلب من الغلّ وطلب المغفرة لإخواننا السابقين بالإيمان.' },
  { id: 'qd_tahrim_light', categoryId: 'quranic', title: 'إتمام النور والمغفرة', surahNumber: 66, ayahStart: 8, ayahEnd: 8, fadl: 'دعاء المؤمنين يوم القيامة بالهداية الكاملة والنور التام.' },

  // Prophets' Duas
  { id: 'qp_adam', categoryId: 'prophets', title: 'دعاء آدم وحواء عليهما السلام', surahNumber: 7, ayahStart: 23, ayahEnd: 23, fadl: 'أول دعاء بالتوبة والاعتراف بالتقصير في تاريخ البشرية.' },
  { id: 'qp_ibrahim_kaaba', categoryId: 'prophets', title: 'دعاء إبراهيم وإسماعيل لقبول العمل', surahNumber: 2, ayahStart: 127, ayahEnd: 128, fadl: 'طلب القبول والإسلام لله وتعليم المناسك والتوبة.' },
  { id: 'qp_ibrahim_prayer', categoryId: 'prophets', title: 'دعاء إبراهيم بإقامة الصلاة والمغفرة', surahNumber: 14, ayahStart: 40, ayahEnd: 41, fadl: 'دعاء للمحافظة على الصلاة للذرية وللوالدين وللمؤمنين.' },
  { id: 'qp_ibrahim_wisdom', categoryId: 'prophets', title: 'دعاء إبراهيم بالحكمة وصحبة الصالحين', surahNumber: 26, ayahStart: 83, ayahEnd: 85, fadl: 'سؤال الحكم الصالح والذكر الحسن وميراث الجنة.' },
  { id: 'qp_ibrahim_trust', categoryId: 'prophets', title: 'دعاء التوكل والإنابة', surahNumber: 60, ayahStart: 4, ayahEnd: 5, fadl: 'تجديد التوكل الكامل على الله وعدم جعل المؤمنين فتنة.' },
  { id: 'qp_musa_chest', categoryId: 'prophets', title: 'دعاء موسى لشرح الصدر وتيسير الأمر', surahNumber: 20, ayahStart: 25, ayahEnd: 28, fadl: 'نافع جدًا عند الإقبال على حديث مهم أو امتحان أو عمل جديد.' },
  { id: 'qp_musa_rizq', categoryId: 'prophets', title: 'دعاء موسى للرزق والفرج العاجل', surahNumber: 28, ayahStart: 24, ayahEnd: 24, fadl: 'دعاء الافتقار إلى الله، فأتاه الفرج والزواج والمأوى بعده مباشرة.' },
  { id: 'qp_musa_trust', categoryId: 'prophets', title: 'النجاة من الفتن والظالمين', surahNumber: 10, ayahStart: 85, ayahEnd: 86, fadl: 'تفويض الأمر لله في لحظات الخوف والتضييق.' },
  { id: 'qp_ayyub', categoryId: 'prophets', title: 'دعاء أيوب عليه السلام في المرض والابتلاء', surahNumber: 21, ayahStart: 83, ayahEnd: 83, fadl: 'أدب رفيع في الشكوى إلى الله وطلب الشفاء والرحمة.' },
  { id: 'qp_yunus', categoryId: 'prophets', title: 'دعاء ذي النون (يونس عليه السلام)', surahNumber: 21, ayahStart: 87, ayahEnd: 87, fadl: 'ما دعا به مسلم في شيء قط إلا استجاب الله له.' },
  { id: 'qp_zakariya_1', categoryId: 'prophets', title: 'دعاء زكريا عليه السلام بالذرية الطيبة', surahNumber: 3, ayahStart: 38, ayahEnd: 38, fadl: 'دعاء مأثور لمن يرجو الذرية الصالحة المباركة.' },
  { id: 'qp_zakariya_2', categoryId: 'prophets', title: 'مناجاة زكريا عليه السلام', surahNumber: 21, ayahStart: 89, ayahEnd: 89, fadl: 'دعاء لطيف برجاء جبر الخاطر وعدم البقاء وحيدًا.' },
  { id: 'qp_sulaiman', categoryId: 'prophets', title: 'دعاء سليمان عليه السلام للشكر والعمل الصالح', surahNumber: 27, ayahStart: 19, ayahEnd: 19, fadl: 'استدامة النعمة بالشكر وإدخال الله عبده في رحمته.' },
];

const CATEGORY_LABELS: Record<Exclude<DuaCategoryId, 'all' | 'favorites'>, string> = {
  quranic: 'أدعية قرآنية',
  prophets: 'أدعية الأنبياء',
  jawami: 'جوامع الدعاء',
  relief: 'تفريج الكرب والهم',
  rizq: 'الرزق وقضاء الدين',
  healing: 'الشفاء والرقية',
  parents_family: 'الوالدان والذرية',
  istighfar: 'الاستغفار والتوبة',
  guidance: 'الهداية والاستخارة',
  travel_daily: 'السفر والصيام والمواسم',
};

const AZKAR_TO_DUA_CATEGORY: Record<string, Exclude<DuaCategoryId, 'all' | 'favorites'>> = {
  jawami_dua: 'jawami',
  prophet_prayer: 'jawami',
  prayer_actions: 'jawami',
  worries_sorrow: 'relief',
  distress: 'relief',
  anger: 'relief',
  fear_panic: 'relief',
  debt_sustenance: 'rizq',
  sick: 'healing',
  evil_eye_magic: 'healing',
  family_marriage: 'parents_family',
  funeral_graves: 'parents_family',
  repentance: 'istighfar',
  istikhara: 'guidance',
  dreams: 'guidance',
  travel: 'travel_daily',
  fasting: 'travel_daily',
  weather: 'travel_daily',
  hilal: 'travel_daily',
  hajj_umrah: 'travel_daily',
  home: 'travel_daily',
  mosque: 'travel_daily',
  food_drink: 'travel_daily',
  market: 'travel_daily',
  gathering: 'travel_daily',
};

function mapAzkarToDua(item: AuthenticDhikr): DuaItem | null {
  const mappedCat = AZKAR_TO_DUA_CATEGORY[item.categoryId];
  if (!mappedCat) return null;
  return {
    id: `az_${item.id}`,
    categoryId: mappedCat,
    categoryLabel: CATEGORY_LABELS[mappedCat],
    title: item.title,
    text: item.text,
    source: item.source,
    grade: item.grade,
    fadl: item.fadl,
    repeatCount: Math.max(1, item.count || 1),
  };
}

let cachedHisnDuas: DuaItem[] | null = null;
let cachedFullDuas: DuaItem[] | null = null;

/**
 * Synchronous list of verified Hisn Al-Muslim supplications mapped from the bundled Azkar database.
 */
export function getHisnDuas(): DuaItem[] {
  if (cachedHisnDuas) return cachedHisnDuas;
  cachedHisnDuas = AUTHENTIC_AZKAR_LIST
    .map(mapAzkarToDua)
    .filter((item): item is DuaItem => item !== null);
  return cachedHisnDuas;
}

/**
 * Resolves all Quranic & Prophets' supplication texts directly from the verified local Quran bundle
 * and combines them with the mapped Hisn Al-Muslim supplications.
 */
export async function loadAllDuas(): Promise<DuaItem[]> {
  if (cachedFullDuas) return cachedFullDuas;

  const uniqueSurahs = Array.from(new Set(QURANIC_DUA_REFS.map((r) => r.surahNumber)));
  const surahMap = new Map<number, Map<number, string>>();

  await Promise.all(
    uniqueSurahs.map(async (surahNum) => {
      try {
        const verses = await getSurahVerses(surahNum);
        const verseMap = new Map<number, string>();
        for (const v of verses) {
          verseMap.set(v.id, v.text);
        }
        surahMap.set(surahNum, verseMap);
      } catch {
        // Skip gracefully if a surah chunk fails to load
      }
    })
  );

  const quranicItems: DuaItem[] = [];
  for (const ref of QURANIC_DUA_REFS) {
    const verseMap = surahMap.get(ref.surahNumber);
    if (!verseMap) continue;
    const parts: string[] = [];
    for (let n = ref.ayahStart; n <= ref.ayahEnd; n += 1) {
      const txt = verseMap.get(n);
      if (txt) parts.push(txt.trim());
    }
    if (parts.length === 0) continue;

    const meta = getSurahMeta(ref.surahNumber);
    const ayahLabel =
      ref.ayahStart === ref.ayahEnd
        ? `${ref.ayahStart}`
        : `${ref.ayahStart}-${ref.ayahEnd}`;

    quranicItems.push({
      id: ref.id,
      categoryId: ref.categoryId,
      categoryLabel: CATEGORY_LABELS[ref.categoryId],
      title: ref.title,
      text: parts.join(' ۝ ') + ' ۝',
      source: `سورة ${meta.name}: آية ${ayahLabel}`,
      grade: 'قرآن كريم',
      fadl: ref.fadl,
      repeatCount: ref.repeatCount ?? 1,
      surahNumber: ref.surahNumber,
      ayahStart: ref.ayahStart,
      ayahEnd: ref.ayahEnd,
    });
  }

  cachedFullDuas = [...quranicItems, ...getHisnDuas()];
  return cachedFullDuas;
}

export const QURANIC_DUA_COUNT = QURANIC_DUA_REFS.length;

const FAVORITES_STORAGE_KEY = 'fh_dua_favorites_v1';

export function loadFavoriteDuaIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveFavoriteDuaIds(ids: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore storage quota errors
  }
}
