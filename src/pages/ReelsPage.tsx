import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Gauge,
  Heart,
  Loader2,
  Maximize2,
  MessageCircle,
  Minimize2,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Send,
  Share2,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import mishkahSanctuaryImg from '../assets/images/mishkah_lantern_sanctuary_1797806051466.jpg';
import type { ReelCategory, ReelComment, ReelItem } from '../types';
import { SURAHS_META, getSurahMeta, getSurahVerses } from '../data/quranData';
import { audioEngine } from '../engines';
import {
  REEL_CATEGORY_META,
  addReelComment,
  deleteReel,
  deleteReelComment,
  fetchUserReelInteractionFlags,
  getReelCategoryLabel,
  incrementReelView,
  subscribeToReelComments,
  subscribeToReels,
  toggleReelLike,
  toggleReelSave,
} from '../services/communityContent';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import { triggerHaptic } from '../platform';
import { ReelUploadSheet } from '../components/ReelUploadSheet';
import {
  Button,
  EmptyState,
  IconButton,
  Sheet,
  Surface,
} from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

type FeedFilter = 'all' | ReelCategory | 'saved';
type SortMode = 'newest' | 'views' | 'likes';

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5] as const;
const AUTO_ADVANCE_KEY = 'fareed_mishkah_auto_advance_v1';
const SPEED_KEY = 'fareed_mishkah_speed_v1';

const QUICK_DUA_REPLIES = [
  'جزاك الله خيرًا',
  'ما شاء الله تبارك الله',
  'اللهم آمين',
  'نفع الله بك',
];

interface SanctuaryReflection {
  surahNumber: number;
  ayahNumber: number;
  surahName: string;
  ayahText: string;
  note: string;
}

const SANCTUARY_REFLECTIONS: ReadonlyArray<SanctuaryReflection> = [
  {
    surahNumber: 24,
    ayahNumber: 35,
    surahName: 'النور',
    ayahText: 'اللَّهُ نُورُ السَّمَاوَاتِ وَالْأَرْضِ ۚ مَثَلُ نُورِهِ كَمِشْكَاةٍ فِيهَا مِصْبَاحٌ',
    note: 'قلب المؤمن كمِشكاة عامرة بنور الذكر والتلاوة.',
  },
  {
    surahNumber: 13,
    ayahNumber: 28,
    surahName: 'الرعد',
    ayahText: 'أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ',
    note: 'كلما أثقلتك الدنيا، أرح قلبك بآية هادئة وتلاوة خاشعة.',
  },
  {
    surahNumber: 94,
    ayahNumber: 6,
    surahName: 'الشرح',
    ayahText: 'فَإِنَّ مَعَ الْعُسْرِ يُسْرًا ۝ إِنَّ مَعَ الْعُسْرِ يُسْرًا',
    note: 'يتضاعف اليسر حول كل عسرٍ يصبر عليه العبد ويثق بربه.',
  },
  {
    surahNumber: 2,
    ayahNumber: 186,
    surahName: 'البقرة',
    ayahText: 'وَإِذَا سَأَلَكَ عِبَادِي عَنِّي فَإِنِّي قَرِيبٌ ۖ أُجِيبُ دَعْوَةَ الدَّاعِ إِذَا دَعَانِ',
    note: 'لا وساطة بين قلبك وخالقك؛ ادعه بيقين في كل حين.',
  },
  {
    surahNumber: 65,
    ayahNumber: 3,
    surahName: 'الطلاق',
    ayahText: 'وَمَن يَتَوَكَّلْ عَلَى اللَّهِ فَهُوَ حَسْبُهُ ۚ إِنَّ اللَّهَ بَالِغُ أَمْرِهِ',
    note: 'التوكل الصادق يملأ القلب سكينةً ويكفيه همّ الغد.',
  },
  {
    surahNumber: 39,
    ayahNumber: 53,
    surahName: 'الزمر',
    ayahText: 'لَا تَقْنَطُوا مِن رَّحْمَةِ اللَّهِ ۚ إِنَّ اللَّهَ يَغْفِرُ الذُّنُوبَ جَمِيعًا',
    note: 'باب الرحمة لا يُغلق ما دام في العمر نفَس وتوبة.',
  },
  {
    surahNumber: 93,
    ayahNumber: 5,
    surahName: 'الضحى',
    ayahText: 'وَلَسَوْفَ يُعْطِيكَ رَبُّكَ فَتَرْضَىٰ',
    note: 'في خزائن الله من العطاء ما يُنسي القلب كل ما فاته.',
  },
  {
    surahNumber: 20,
    ayahNumber: 46,
    surahName: 'طه',
    ayahText: 'قَالَ لَا تَخَافَا ۖ إِنَّنِي مَعَكُمَا أَسْمَعُ وَأَرَىٰ',
    note: 'من كان الله معه برعايته ولطفه فممّ يخاف؟',
  },
  {
    surahNumber: 2,
    ayahNumber: 152,
    surahName: 'البقرة',
    ayahText: 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ',
    note: 'أعظم منزلة للعبد أن يذكره ربّ العالمين في الملأ الأعلى.',
  },
  {
    surahNumber: 14,
    ayahNumber: 7,
    surahName: 'إبراهيم',
    ayahText: 'لَئِن شَكَرْتُمْ لَأَزِيدَنَّكُمْ',
    note: 'الشكر حافظٌ للنعم الموجودة وجالبٌ للنعم الموعودة.',
  },
  {
    surahNumber: 50,
    ayahNumber: 16,
    surahName: 'ق',
    ayahText: 'وَنَحْنُ أَقْرَبُ إِلَيْهِ مِنْ حَبْلِ الْوَرِيدِ',
    note: 'الله أقرب إليك من نبضك، يعلم خفايا صدرك قبل نطقك.',
  },
  {
    surahNumber: 55,
    ayahNumber: 60,
    surahName: 'الرحمن',
    ayahText: 'هَلْ جَزَاءُ الْإِحْسَانِ إِلَّا الْإِحْسَانُ',
    note: 'كل خيرٍ تزرعه بصمت سيعود إليك بأجمل مما ظننت.',
  },
  {
    surahNumber: 57,
    ayahNumber: 4,
    surahName: 'الحديد',
    ayahText: 'وَهُوَ مَعَكُمْ أَيْنَ مَا كُنتُمْ ۚ وَاللَّهُ بِمَا تَعْمَلُونَ بَصِيرٌ',
    note: 'استحضار معيّة الله يهوّن الوحدة ويُجمّل الخلوة.',
  },
  {
    surahNumber: 3,
    ayahNumber: 139,
    surahName: 'آل عمران',
    ayahText: 'وَلَا تَهِنُوا وَلَا تَحْزَنُوا وَأَنتُمُ الْأَعْلَوْنَ إِن كُنتُم مُّؤْمِنِينَ',
    note: 'لا تنكسر أمام العثرات؛ ثباتك على الحقّ علوٌّ لا يزول.',
  },
  {
    surahNumber: 16,
    ayahNumber: 97,
    surahName: 'النحل',
    ayahText: 'مَنْ عَمِلَ صَالِحًا مِّن ذَكَرٍ أَوْ أُنثَىٰ وَهُوَ مُؤْمِنٌ فَلَنُحْيِيَنَّهُ حَيَاةً طَيِّبَةً',
    note: 'الحياة الطيبة تبدأ من رضا القلب واستقامة العمل.',
  },
  {
    surahNumber: 42,
    ayahNumber: 25,
    surahName: 'الشورى',
    ayahText: 'وَهُوَ الَّذِي يَقْبَلُ التَّوْبَةَ عَنْ عِبَادِهِ وَيَعْفُو عَنِ السَّيِّئَاتِ',
    note: 'عودة واحدة صادقة تمحو طريقًا طويلًا من الغفلة.',
  },
  {
    surahNumber: 29,
    ayahNumber: 69,
    surahName: 'العنكبوت',
    ayahText: 'وَالَّذِينَ جَاهَدُوا فِينَا لَنَهْدِيَنَّهُمْ سُبُلَنَا',
    note: 'كل خطوةٍ تبذلها في طريق الخير يفتح الله بها سُبل الهداية.',
  },
  {
    surahNumber: 89,
    ayahNumber: 27,
    surahName: 'الفجر',
    ayahText: 'يَا أَيَّتُهَا النَّفْسُ الْمُطْمَئِنَّةُ ۝ ارْجِعِي إِلَىٰ رَبِّكِ رَاضِيَةً مَّرْضِيَّةً',
    note: 'غاية المسير قلبٌ يرضى بقضاء ربه ويطمئن إلى لقائه.',
  },
];

const CURATED_REFLECTION_NOTES = [
  'آية مختارة من المصحف الكامل للتدبّر والسكينة.',
  'تأمّل في معانيها وافتح سورتها في المصحف لتقرأ سياقها.',
  'لعل هذه الآية رسالة طمأنينة لقلبك في هذا الوقت.',
  'وقفة هادئة مع كلام الله من رحاب المصحف الشريف.',
];

function formatRelativeArabic(timestampMs: number, digitsMode: 'arabic' | 'latin'): string {
  if (!timestampMs || !Number.isFinite(timestampMs)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - timestampMs) / 1000));
  if (diffSec < 45) return 'الآن';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `منذ ${toArabicDigits(diffMin, digitsMode)} د`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `منذ ${toArabicDigits(diffHr, digitsMode)} س`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `منذ ${toArabicDigits(diffDay, digitsMode)} ي`;
  const diffMo = Math.floor(diffDay / 30);
  return `منذ ${toArabicDigits(diffMo, digitsMode)} ش`;
}

function getReelShareUrl(reelId: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${window.location.origin}${normalizedBase}reels?id=${encodeURIComponent(reelId)}`;
}

interface SingleReelCardProps {
  reel: ReelItem;
  index: number;
  total: number;
  isActive: boolean;
  muted: boolean;
  coverMode: 'auto' | 'cover' | 'contain';
  playbackSpeed: number;
  autoAdvance: boolean;
  khushooMode: boolean;
  liked: boolean;
  saved: boolean;
  canManage: boolean;
  digitsMode: 'arabic' | 'latin';
  reciterAvatar: string;
  onToggleMute: () => void;
  onCycleCover: () => void;
  onCycleSpeed: () => void;
  onToggleAutoAdvance: () => void;
  onToggleKhushoo: () => void;
  onToggleLike: (reel: ReelItem) => void;
  onToggleSave: (reel: ReelItem) => void;
  onOpenComments: (reel: ReelItem) => void;
  onShare: (reel: ReelItem) => void;
  onEdit: (reel: ReelItem) => void;
  onDelete: (reel: ReelItem) => void;
  onOpenSurah: (surahNumber: number) => void;
  onEndedAdvance: () => void;
  onRegisterHandle: (id: string, api: { togglePlay: () => void } | null) => void;
}

const SingleReelCard: React.FC<SingleReelCardProps> = ({
  reel,
  index,
  total,
  isActive,
  muted,
  coverMode,
  playbackSpeed,
  autoAdvance,
  khushooMode,
  liked,
  saved,
  canManage,
  digitsMode,
  reciterAvatar,
  onToggleMute,
  onCycleCover,
  onCycleSpeed,
  onToggleAutoAdvance,
  onToggleKhushoo,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onEdit,
  onDelete,
  onOpenSurah,
  onEndedAdvance,
  onRegisterHandle,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewedRef = useRef(false);
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | null>(null);
  const burstTimerRef = useRef<number | null>(null);

  const [pausedByUser, setPausedByUser] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [curTimeSec, setCurTimeSec] = useState(0);
  const [durSec, setDurSec] = useState(reel.durationSec || 0);
  const [heartBurst, setHeartBurst] = useState(false);
  const [captionExpanded, setCaptionExpanded] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [retryToken, setRetryToken] = useState(0);
  const [isPortraitVideo, setIsPortraitVideo] = useState(true);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const clearPendingTap = useCallback(() => {
    if (tapTimerRef.current !== null) {
      window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearPendingTap();
      if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
    };
  }, [clearPendingTap]);

  useEffect(() => {
    onRegisterHandle(reel.id, {
      togglePlay: () => setPausedByUser((p) => !p),
    });
    return () => onRegisterHandle(reel.id, null);
  }, [reel.id, onRegisterHandle]);

  // Reset user pause when scrolling away so returning auto-plays cleanly
  useEffect(() => {
    if (!isActive) {
      setPausedByUser(false);
    }
  }, [isActive]);

  // Sync playback rate
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackSpeed;
  }, [playbackSpeed, retryToken]);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (isActive && !pausedByUser && !mediaError) {
      if (!muted && audioEngine.isPlaying()) {
        audioEngine.pause();
      }
      vid.playbackRate = playbackSpeed;
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isActive, pausedByUser, muted, mediaError, playbackSpeed, retryToken]);

  // Count view once per session after 2s active viewing
  useEffect(() => {
    if (!isActive || viewedRef.current || reel.status === 'draft') return;
    const timer = window.setTimeout(() => {
      if (!viewedRef.current) {
        viewedRef.current = true;
        void incrementReelView(reel.id);
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [isActive, reel.id, reel.status]);

  const handleStageTap = () => {
    const now = Date.now();
    if (now - lastTapRef.current < 260) {
      clearPendingTap();
      lastTapRef.current = 0;
      setHeartBurst(true);
      if (burstTimerRef.current !== null) window.clearTimeout(burstTimerRef.current);
      burstTimerRef.current = window.setTimeout(() => setHeartBurst(false), 740);
      if (!liked) onToggleLike(reel);
      return;
    }
    lastTapRef.current = now;
    clearPendingTap();
    tapTimerRef.current = window.setTimeout(() => {
      if (lastTapRef.current === now) {
        setPausedByUser((p) => !p);
      }
      tapTimerRef.current = null;
    }, 260);
  };

  const handleRetryVideo = () => {
    setMediaError(false);
    setBuffering(true);
    setRetryToken((n) => n + 1);
  };

  const handleLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.videoWidth > 0 && vid.videoHeight > 0) {
      setIsPortraitVideo(vid.videoHeight >= vid.videoWidth);
    }
    if (Number.isFinite(vid.duration) && vid.duration > 0) {
      setDurSec(vid.duration);
    }
    vid.playbackRate = playbackSpeed;
  };

  const handleTimeUpdate = () => {
    if (isScrubbing) return;
    const vid = videoRef.current;
    if (!vid) return;
    setCurTimeSec(vid.currentTime || 0);
    if (Number.isFinite(vid.duration) && vid.duration > 0) {
      setDurSec(vid.duration);
    }
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const vid = videoRef.current;
    const target = Number(e.target.value);
    if (vid && Number.isFinite(target)) {
      vid.currentTime = target;
      setCurTimeSec(target);
    }
  };

  const shouldCover = coverMode === 'cover' || (coverMode === 'auto' && isPortraitVideo);
  const progressPct = durSec > 0 ? Math.min(100, (curTimeSec / durSec) * 100) : 0;
  const surahMeta = reel.surahNumber ? getSurahMeta(reel.surahNumber) : null;

  return (
    <div
      data-reel-id={reel.id}
      className="relative w-full h-full snap-start snap-always flex items-center justify-center bg-[#05100D] overflow-hidden select-none"
    >
      {/* Ambient blurred backdrop so landscape or loading clips never sit in a harsh void */}
      <img
        src={reel.thumbnailUrl || mishkahSanctuaryImg}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-35"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#04110E]/45"
      />

      {/* Centered cinema frame on desktop, edge-to-edge on mobile */}
      <div className="relative w-full h-full lg:w-auto lg:h-[calc(100%-2.25rem)] lg:aspect-[9/16] lg:max-w-[min(520px,calc(100%-16rem))] xl:max-w-[460px] lg:rounded-lg overflow-hidden bg-[#061310] lg:border lg:border-[#E5BE62]/25 lg:shadow-2xl flex items-center justify-center">
        {mediaError ? (
          <div className="relative z-10 flex flex-col items-center justify-center text-center px-6 gap-4 text-white/90">
            <div className="w-14 h-14 rounded-lg bg-[#0E5A4A]/50 border border-[#E5BE62]/35 flex items-center justify-center">
              <Sparkles className="w-7 h-7 text-[#E5BE62]" />
            </div>
            <div className="space-y-1.5">
              <p className="font-amiri text-2xl font-semibold text-[#F3DC99]">{reel.title}</p>
              <p className="text-xs text-white/70 max-w-xs leading-relaxed">
                تعذّر تحميل هذا المقطع حاليًا. تحقق من الاتصال ثم أعد المحاولة.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRetryVideo}
              className="min-h-[44px] px-5 rounded-lg bg-[#0E5A4A] border border-[#E5BE62]/45 text-white text-xs font-semibold inline-flex items-center gap-2 hover:bg-[#126B58] transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        ) : (
          <video
            key={`${reel.id}-${retryToken}`}
            ref={videoRef}
            src={reel.videoUrl}
            poster={reel.thumbnailUrl || mishkahSanctuaryImg}
            playsInline
            loop={!autoAdvance}
            muted={muted}
            preload={isActive ? 'auto' : 'metadata'}
            onLoadedMetadata={handleLoadedMetadata}
            onTimeUpdate={handleTimeUpdate}
            onWaiting={() => setBuffering(true)}
            onLoadStart={() => isActive && setBuffering(true)}
            onCanPlay={() => setBuffering(false)}
            onPlaying={() => setBuffering(false)}
            onEnded={() => {
              if (autoAdvance) onEndedAdvance();
            }}
            onError={() => {
              setBuffering(false);
              setMediaError(true);
            }}
            onClick={handleStageTap}
            className={`relative z-0 w-full h-full cursor-pointer transition-opacity duration-200 ${
              shouldCover ? 'object-cover' : 'object-contain'
            }`}
          />
        )}

        {/* Measured emerald-ink scrims (fade out during distraction-free Khushoo mode) */}
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#04110E]/85 via-[#04110E]/35 to-transparent transition-opacity duration-200 ${
            khushooMode ? 'opacity-0' : 'opacity-100'
          }`}
        />
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-[#04110E]/92 via-[#04110E]/50 to-transparent transition-opacity duration-200 ${
            khushooMode ? 'opacity-0' : 'opacity-100'
          }`}
        />

        {/* Subtle golden buffering spinner */}
        {buffering && !pausedByUser && !mediaError && isActive && (
          <div className="pointer-events-none absolute z-10 flex items-center justify-center w-14 h-14 rounded-full bg-[#04110E]/65 backdrop-blur-md border border-[#E5BE62]/35">
            <Loader2 className="w-6 h-6 text-[#F3DC99] animate-spin" />
          </div>
        )}

        {/* Center play button when paused */}
        {pausedByUser && !mediaError && (
          <button
            type="button"
            onClick={() => {
              clearPendingTap();
              setPausedByUser(false);
            }}
            aria-label="تشغيل المقطع"
            className="absolute z-10 w-16 h-16 rounded-full bg-[#0E5A4A]/80 backdrop-blur-md border border-[#E5BE62]/55 text-white flex items-center justify-center shadow-lg cursor-pointer transition-transform active:scale-95"
          >
            <Play className="w-8 h-8 ms-0.5" />
          </button>
        )}

        {/* Double-tap spring heart burst */}
        {heartBurst && (
          <div className="pointer-events-none absolute z-20 animate-mishkah-heart">
            <Heart className="w-24 h-24 text-rose-400 fill-rose-400 drop-shadow-lg" />
          </div>
        )}

        {/* Khushoo Mode restore control */}
        {khushooMode && (
          <button
            type="button"
            onClick={onToggleKhushoo}
            aria-label="إظهار عناصر التحكم"
            className="absolute bottom-8 start-4 z-20 min-h-[44px] px-4 rounded-lg bg-[#04110E]/75 backdrop-blur-md border border-[#E5BE62]/40 text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <Eye className="w-4 h-4 text-[#F3DC99]" />
            <span>إظهار التحكم</span>
          </button>
        )}

        {/* End-side Action Rail (hidden in Khushoo mode) */}
        <div
          className={`absolute end-3 bottom-16 z-10 flex flex-col items-center gap-2.5 text-white transition-opacity duration-200 ${
            khushooMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <button
            type="button"
            onClick={() => onToggleLike(reel)}
            aria-label={liked ? 'إزالة الإعجاب' : 'إعجاب'}
            className="flex flex-col items-center gap-1 cursor-pointer min-w-[44px]"
          >
            <span
              className={`w-11 h-11 rounded-lg backdrop-blur-md border flex items-center justify-center transition-transform active:scale-90 ${
                liked
                  ? 'bg-rose-500/85 border-rose-300 text-white'
                  : 'bg-black/45 border-white/20 text-white hover:bg-black/60'
              }`}
            >
              <Heart className={`w-5 h-5 ${liked ? 'fill-white' : ''}`} />
            </span>
            <span className="text-xs font-semibold tabular-nums">
              {toArabicDigits(Math.max(0, reel.likeCount), digitsMode)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenComments(reel)}
            aria-label="التعليقات"
            className="flex flex-col items-center gap-1 cursor-pointer min-w-[44px]"
          >
            <span className="w-11 h-11 rounded-lg bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center active:scale-90 transition-transform hover:bg-black/60">
              <MessageCircle className="w-5 h-5" />
            </span>
            <span className="text-xs font-semibold tabular-nums">
              {toArabicDigits(Math.max(0, reel.commentCount), digitsMode)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleSave(reel)}
            aria-label={saved ? 'إزالة من المحفوظات' : 'حفظ المقطع'}
            className="flex flex-col items-center gap-1 cursor-pointer min-w-[44px]"
          >
            <span
              className={`w-11 h-11 rounded-lg backdrop-blur-md border flex items-center justify-center transition-transform active:scale-90 ${
                saved
                  ? 'bg-[#C8A24A]/92 border-[#F3DC99] text-[#091813]'
                  : 'bg-black/45 border-white/20 text-white hover:bg-black/60'
              }`}
            >
              <Bookmark className={`w-5 h-5 ${saved ? 'fill-[#091813]' : ''}`} />
            </span>
            <span className="text-xs font-semibold tabular-nums">
              {toArabicDigits(Math.max(0, reel.saveCount), digitsMode)}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onShare(reel)}
            aria-label="مشاركة المقطع"
            className="flex flex-col items-center gap-1 cursor-pointer min-w-[44px]"
          >
            <span className="w-11 h-11 rounded-lg bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center active:scale-90 transition-transform hover:bg-black/60">
              <Share2 className="w-5 h-5" />
            </span>
            <span className="text-xs font-semibold">مشاركة</span>
          </button>

          <div className="flex flex-col items-center gap-1.5 pt-1 border-t border-white/15">
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'تشغيل الصوت' : 'كتم الصوت'}
              className="w-11 h-11 rounded-lg bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer hover:bg-black/60 transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onCycleSpeed}
              aria-label="تغيير سرعة العرض"
              title="سرعة التشغيل"
              className="w-11 h-11 rounded-lg bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer hover:bg-black/60 transition-colors text-xs font-semibold tabular-nums"
            >
              {toArabicDigits(playbackSpeed, digitsMode)}×
            </button>

            <button
              type="button"
              onClick={onToggleAutoAdvance}
              aria-label={autoAdvance ? 'إيقاف الانتقال التلقائي' : 'تفعيل الانتقال التلقائي'}
              title={autoAdvance ? 'الانتقال التلقائي مفعّل' : 'تكرار المقطع الحالي'}
              className={`w-11 h-11 rounded-lg backdrop-blur-md border flex items-center justify-center cursor-pointer transition-colors ${
                autoAdvance
                  ? 'bg-[#0E5A4A]/85 border-[#E5BE62]/55 text-[#F3DC99]'
                  : 'bg-black/45 border-white/20 text-white hover:bg-black/60'
              }`}
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onCycleCover}
              aria-label="تبديل أبعاد عرض الفيديو"
              title={
                coverMode === 'auto'
                  ? 'أبعاد تلقائية'
                  : coverMode === 'cover'
                    ? 'ملء الإطار'
                    : 'إظهار كامل الفيديو'
              }
              className="w-11 h-11 rounded-lg bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer hover:bg-black/60 transition-colors"
            >
              {shouldCover ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onToggleKhushoo}
              aria-label="وضع الخشوع بدون عناصر تحكم"
              title="وضع الخشوع"
              className="w-11 h-11 rounded-lg bg-black/45 backdrop-blur-md border border-white/20 text-white flex items-center justify-center cursor-pointer hover:bg-black/60 transition-colors"
            >
              <EyeOff className="w-4 h-4" />
            </button>
          </div>

          {canManage && (
            <div className="flex flex-col items-center gap-1.5 pt-1.5 border-t border-white/20">
              <button
                type="button"
                onClick={() => onEdit(reel)}
                aria-label="تعديل بيانات المقطع"
                className="w-10 h-10 rounded-lg bg-black/55 border border-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(reel)}
                aria-label="حذف المقطع"
                className="w-10 h-10 rounded-lg bg-rose-900/75 border border-rose-300/40 text-rose-100 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Bottom Info Overlay (hidden on xl where side inspector shows full text, and in Khushoo mode) */}
        <div
          className={`absolute start-4 end-20 xl:end-20 bottom-7 z-10 text-white space-y-2 text-start transition-opacity duration-200 ${
            khushooMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <img
              src={reciterAvatar}
              alt={reel.authorName}
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg object-cover border border-[#E5BE62]/55 shrink-0"
            />
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">{reel.authorName}</div>
              <div className="flex items-center gap-1.5 text-xs text-white/80 flex-wrap">
                <span>{getReelCategoryLabel(reel.category)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {toArabicDigits(Math.max(0, reel.viewCount), digitsMode)} مشاهدة
                </span>
                {reel.status === 'draft' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#F3DC99] font-semibold">مسودة</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <h2 className="font-amiri text-xl font-semibold leading-snug text-balance">
            {reel.title}
          </h2>

          {reel.caption && (
            <p
              onClick={() => setCaptionExpanded((x) => !x)}
              className={`text-xs text-white/90 leading-relaxed cursor-pointer ${
                captionExpanded ? '' : 'line-clamp-2'
              }`}
            >
              {reel.caption}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {surahMeta && (
              <button
                type="button"
                onClick={() => onOpenSurah(surahMeta.number)}
                className="min-h-[40px] px-3 rounded-lg bg-[#0E5A4A]/85 backdrop-blur-md border border-[#E5BE62]/45 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[#0E5A4A] transition-colors whitespace-nowrap"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#F3DC99]" />
                <span>
                  سورة {surahMeta.name}
                  {reel.ayahRange ? ` (${reel.ayahRange})` : ''}
                </span>
              </button>
            )}
            {durSec > 0 && (
              <span className="text-xs text-white/75 tabular-nums">
                {formatArabicClock(curTimeSec, digitsMode)} / {formatArabicClock(durSec, digitsMode)}
              </span>
            )}
            {total > 1 && (
              <span className="text-xs text-white/65 tabular-nums lg:hidden">
                · {toArabicDigits(index + 1, digitsMode)} / {toArabicDigits(total, digitsMode)}
              </span>
            )}
          </div>
        </div>

        {/* Scrubbable Progress Bar with generous touch target */}
        <div
          className={`absolute inset-x-0 bottom-0 h-6 flex items-end z-20 transition-opacity duration-200 ${
            khushooMode ? 'opacity-40' : 'opacity-100'
          }`}
        >
          {isScrubbing && durSec > 0 && (
            <div className="pointer-events-none absolute -top-7 start-1/2 -translate-x-1/2 px-2.5 py-1 rounded-md bg-[#04110E]/88 border border-[#E5BE62]/40 text-[#F3DC99] text-xs font-semibold tabular-nums whitespace-nowrap">
              {formatArabicClock(curTimeSec, digitsMode)} / {formatArabicClock(durSec, digitsMode)}
            </div>
          )}
          <div className="relative w-full h-1.5 bg-white/25 overflow-hidden">
            <div
              className="h-full bg-[#E5BE62] transition-[width] duration-100"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          {durSec > 0 && (
            <input
              type="range"
              min={0}
              max={durSec}
              step={0.1}
              value={Math.min(durSec, curTimeSec)}
              onPointerDown={() => setIsScrubbing(true)}
              onPointerUp={() => setIsScrubbing(false)}
              onPointerCancel={() => setIsScrubbing(false)}
              onChange={handleSeek}
              aria-label="تقديم أو تأخير المقطع"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          )}
        </div>
      </div>
    </div>
  );
};

export const ReelsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const deepLinkId = searchParams.get('id');

  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const showToast = useUiStore((s) => s.showToast);
  const setAuthSheetOpen = useUiStore((s) => s.setAuthSheetOpen);

  const canManage = user?.role === 'owner' || user?.role === 'reader';

  const [allReels, setAllReels] = useState<ReelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('newest');
  const [muted, setMuted] = useState(false);
  const [coverMode, setCoverMode] = useState<'auto' | 'cover' | 'contain'>('auto');
  const [khushooMode, setKhushooMode] = useState(false);
  const [reflectionIdx, setReflectionIdx] = useState(() =>
    Math.floor(Math.random() * SANCTUARY_REFLECTIONS.length)
  );
  const [dynamicReflection, setDynamicReflection] = useState<SanctuaryReflection | null>(null);
  const [loadingReflection, setLoadingReflection] = useState(false);
  const seenReflectionsRef = useRef<Set<string>>(new Set());

  const handleNextReflection = useCallback(async () => {
    // First cycle cleanly through curated gems without repeating
    const nextIdx = (reflectionIdx + 1) % SANCTUARY_REFLECTIONS.length;
    const curatedCount = seenReflectionsRef.current.size;

    // After browsing a few gems (or alternating), pull real verified ayahs across all 114 surahs!
    if (curatedCount >= 3 && Math.random() < 0.72) {
      setLoadingReflection(true);
      try {
        for (let attempt = 0; attempt < 5; attempt += 1) {
          const randSurah = 1 + Math.floor(Math.random() * SURAHS_META.length);
          const verses = await getSurahVerses(randSurah);
          const concise = verses.filter(
            (v) => v.words.length >= 4 && v.words.length <= 24
          );
          if (concise.length === 0) continue;
          const pick = concise[Math.floor(Math.random() * concise.length)];
          const key = `${randSurah}:${pick.id}`;
          if (seenReflectionsRef.current.has(key)) continue;
          seenReflectionsRef.current.add(key);
          const meta = getSurahMeta(randSurah);
          setDynamicReflection({
            surahNumber: randSurah,
            ayahNumber: pick.id,
            surahName: meta.name,
            ayahText: pick.text,
            note: CURATED_REFLECTION_NOTES[
              Math.floor(Math.random() * CURATED_REFLECTION_NOTES.length)
            ],
          });
          setLoadingReflection(false);
          return;
        }
      } catch {
        // Gracefully fall back to curated gems
      } finally {
        setLoadingReflection(false);
      }
    }

    const gem = SANCTUARY_REFLECTIONS[nextIdx];
    seenReflectionsRef.current.add(`${gem.surahNumber}:${gem.ayahNumber}`);
    setDynamicReflection(null);
    setReflectionIdx(nextIdx);
  }, [reflectionIdx]);

  const [autoAdvance, setAutoAdvance] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(AUTO_ADVANCE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [playbackSpeed, setPlaybackSpeed] = useState<number>(() => {
    try {
      const saved = Number(window.localStorage.getItem(SPEED_KEY));
      return SPEED_OPTIONS.includes(saved as (typeof SPEED_OPTIONS)[number]) ? saved : 1;
    } catch {
      return 1;
    }
  });

  const [activeId, setActiveId] = useState<string>('');
  const [likedIds, setLikedIds] = useState<Set<string>>(new Set());
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  const [uploadOpen, setUploadOpen] = useState(false);
  const [editingReel, setEditingReel] = useState<ReelItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReelItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Comments Sheet
  const [commentsReel, setCommentsReel] = useState<ReelItem | null>(null);
  const [comments, setComments] = useState<ReelComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const jumpedRef = useRef(false);
  const handlesRef = useRef<Map<string, { togglePlay: () => void }>>(new Map());

  const registerHandle = useCallback((id: string, api: { togglePlay: () => void } | null) => {
    if (api) handlesRef.current.set(id, api);
    else handlesRef.current.delete(id);
  }, []);

  useEffect(() => {
    return subscribeToReels((list) => {
      setAllReels(list);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!user?.uid || allReels.length === 0) {
      setLikedIds(new Set());
      setSavedIds(new Set());
      return;
    }
    let active = true;
    fetchUserReelInteractionFlags(
      allReels.map((r) => r.id),
      user.uid
    ).then(({ likedIds: l, savedIds: s }) => {
      if (!active) return;
      setLikedIds(l);
      setSavedIds(s);
    });
    return () => {
      active = false;
    };
  }, [user?.uid, allReels]);

  const visibleReels = useMemo(() => {
    const allowed = allReels.filter((r) => canManage || r.status === 'published');
    const filtered =
      filter === 'all'
        ? allowed
        : filter === 'saved'
          ? allowed.filter((r) => savedIds.has(r.id))
          : allowed.filter((r) => r.category === filter);

    const copy = [...filtered];
    if (sortMode === 'views') {
      copy.sort((a, b) => (b.viewCount || 0) - (a.viewCount || 0));
    } else if (sortMode === 'likes') {
      copy.sort((a, b) => (b.likeCount || 0) - (a.likeCount || 0));
    } else {
      copy.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    }
    return copy;
  }, [allReels, canManage, filter, savedIds, sortMode]);

  const activeIndex = useMemo(
    () => visibleReels.findIndex((r) => r.id === activeId),
    [visibleReels, activeId]
  );

  const activeReel = useMemo(
    () => (activeIndex >= 0 ? visibleReels[activeIndex] : visibleReels[0] || null),
    [visibleReels, activeIndex]
  );

  // Jump to shared /reels?id=... link
  useEffect(() => {
    if (jumpedRef.current || !deepLinkId || !feedRef.current || visibleReels.length === 0) return;
    const el = feedRef.current.querySelector<HTMLElement>(`[data-reel-id="${deepLinkId}"]`);
    if (el) {
      jumpedRef.current = true;
      setActiveId(deepLinkId);
      el.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
  }, [deepLinkId, visibleReels]);

  // Track active reel via IntersectionObserver
  useEffect(() => {
    const root = feedRef.current;
    if (!root || visibleReels.length === 0) return;
    if (!activeId || !visibleReels.some((r) => r.id === activeId)) {
      setActiveId(visibleReels[0].id);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const id = (entry.target as HTMLElement).dataset.reelId;
            if (id) setActiveId(id);
          }
        }
      },
      { root, threshold: [0.6] }
    );

    const children = root.querySelectorAll('[data-reel-id]');
    children.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [visibleReels, activeId]);

  // Live comments subscription
  useEffect(() => {
    if (!commentsReel) {
      setComments([]);
      return;
    }
    return subscribeToReelComments(commentsReel.id, setComments);
  }, [commentsReel]);

  const scrollToReelByOffset = useCallback(
    (delta: number) => {
      if (!feedRef.current || visibleReels.length === 0) return;
      const curIdx = activeIndex >= 0 ? activeIndex : 0;
      const nextIdx = Math.max(0, Math.min(visibleReels.length - 1, curIdx + delta));
      if (nextIdx === curIdx && delta !== 0) return;
      const target = visibleReels[nextIdx];
      const el = feedRef.current.querySelector<HTMLElement>(`[data-reel-id="${target.id}"]`);
      if (el) {
        setActiveId(target.id);
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [visibleReels, activeIndex]
  );

  const requireAuth = useCallback(() => {
    if (!user) {
      showToast('سجّل الدخول للتفاعل وحفظ المقاطع المفضلة.', 'info');
      setAuthSheetOpen(true);
      return false;
    }
    return true;
  }, [user, showToast, setAuthSheetOpen]);

  const handleToggleLike = useCallback(
    async (reel: ReelItem) => {
      if (!requireAuth() || !user) return;
      triggerHaptic('light', settings.hapticsEnabled);
      const wasLiked = likedIds.has(reel.id);
      setLikedIds((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.delete(reel.id);
        else next.add(reel.id);
        return next;
      });
      try {
        await toggleReelLike(reel.id, user.uid);
      } catch {
        setLikedIds((prev) => {
          const next = new Set(prev);
          if (wasLiked) next.add(reel.id);
          else next.delete(reel.id);
          return next;
        });
        showToast('تعذر تسجيل الإعجاب حاليًا.', 'warning');
      }
    },
    [requireAuth, user, likedIds, settings.hapticsEnabled, showToast]
  );

  const handleToggleSave = useCallback(
    async (reel: ReelItem) => {
      if (!requireAuth() || !user) return;
      triggerHaptic('light', settings.hapticsEnabled);
      const wasSaved = savedIds.has(reel.id);
      setSavedIds((prev) => {
        const next = new Set(prev);
        if (wasSaved) next.delete(reel.id);
        else next.add(reel.id);
        return next;
      });
      try {
        const nowSaved = await toggleReelSave(reel.id, user.uid);
        showToast(nowSaved ? 'حُفظ المقطع في محفوظاتك.' : 'أُزيل من المحفوظات.', 'success');
      } catch {
        setSavedIds((prev) => {
          const next = new Set(prev);
          if (wasSaved) next.add(reel.id);
          else next.delete(reel.id);
          return next;
        });
        showToast('تعذر تحديث الحفظ.', 'warning');
      }
    },
    [requireAuth, user, savedIds, settings.hapticsEnabled, showToast]
  );

  const handleShare = useCallback(
    async (reel: ReelItem) => {
      const shareUrl = getReelShareUrl(reel.id);
      const text = `${reel.title} — مِشكاة (${reel.authorName})`;
      try {
        if (navigator.share) {
          await navigator.share({ title: reel.title, text, url: shareUrl });
        } else {
          await navigator.clipboard.writeText(`${text}\n${shareUrl}`);
          showToast('تم نسخ رابط المقطع للمشاركة.', 'success');
        }
      } catch {
        // User canceled share
      }
    },
    [showToast]
  );

  const handleCopyCaption = useCallback(
    async (reel: ReelItem) => {
      const content = [reel.title, reel.caption, `— ${reel.authorName} (مِشكاة)`]
        .filter(Boolean)
        .join('\n\n');
      try {
        await navigator.clipboard.writeText(content);
        showToast('تم نسخ نص المقطع.', 'success');
      } catch {
        showToast('تعذر نسخ النص حاليًا.', 'warning');
      }
    },
    [showToast]
  );

  const handleToggleAutoAdvance = useCallback(() => {
    setAutoAdvance((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(AUTO_ADVANCE_KEY, next ? '1' : '0');
      } catch {
        // ignore storage errors
      }
      showToast(
        next ? 'سيتم الانتقال تلقائيًا للمقطع التالي عند النهاية.' : 'تم تفعيل تكرار المقطع الحالي.',
        'info'
      );
      return next;
    });
  }, [showToast]);

  const handleCycleSpeed = useCallback(() => {
    setPlaybackSpeed((prev) => {
      const idx = SPEED_OPTIONS.indexOf(prev as (typeof SPEED_OPTIONS)[number]);
      const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
      try {
        window.localStorage.setItem(SPEED_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      showToast(`سرعة العرض: ${toArabicDigits(next, settings.digitsMode)}×`, 'info');
      return next;
    });
  }, [settings.digitsMode, showToast]);

  const handleCycleCover = useCallback(() => {
    setCoverMode((prev) => (prev === 'auto' ? 'cover' : prev === 'cover' ? 'contain' : 'auto'));
  }, []);

  // Keyboard shortcuts for desktop/tablet
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || uploadOpen || commentsReel || deleteTarget) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        scrollToReelByOffset(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        scrollToReelByOffset(-1);
      } else if (e.key === ' ' && activeReel) {
        e.preventDefault();
        handlesRef.current.get(activeReel.id)?.togglePlay();
      } else if (e.key === 'm' || e.key === 'م') {
        setMuted((m) => !m);
      } else if ((e.key === 'l' || e.key === 'L') && activeReel) {
        void handleToggleLike(activeReel);
      } else if ((e.key === 's' || e.key === 'S') && activeReel) {
        void handleToggleSave(activeReel);
      } else if ((e.key === 'c' || e.key === 'C') && activeReel) {
        setCommentsReel(activeReel);
      } else if (e.key === 'h' || e.key === 'H') {
        setKhushooMode((k) => !k);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    uploadOpen,
    commentsReel,
    deleteTarget,
    activeReel,
    scrollToReelByOffset,
    handleToggleLike,
    handleToggleSave,
  ]);

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentsReel || !requireAuth() || !user) return;
    if (!commentText.trim()) return;
    setPostingComment(true);
    try {
      await addReelComment(commentsReel.id, commentText, user);
      setCommentText('');
      showToast('تم نشر تعليقك.', 'success');
    } catch {
      showToast('تعذر نشر التعليق حاليًا.', 'danger');
    } finally {
      setPostingComment(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !user) return;
    setDeleting(true);
    try {
      await deleteReel(deleteTarget, user.uid);
      showToast('تم حذف المقطع بنجاح.', 'info');
      setDeleteTarget(null);
    } catch {
      showToast('تعذر حذف المقطع.', 'danger');
    } finally {
      setDeleting(false);
    }
  };

  const filters: Array<{ id: FeedFilter; label: string }> = [
    { id: 'all', label: 'الكل' },
    ...REEL_CATEGORY_META.map((c) => ({ id: c.id, label: c.label })),
    { id: 'saved', label: 'محفوظاتي' },
  ];

  const activeSurahMeta = activeReel?.surahNumber ? getSurahMeta(activeReel.surahNumber) : null;
  const reflection =
    dynamicReflection || SANCTUARY_REFLECTIONS[reflectionIdx % SANCTUARY_REFLECTIONS.length];

  return (
    <div className="fixed inset-0 lg:start-[var(--rail-width)] transition-[inset-inline-start] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] z-10 flex flex-col bg-[#05100D] pb-[calc(var(--bottom-chrome)+var(--safe-bottom))] lg:pb-0">
      {/* Top Floating Bar (auto-hides during distraction-free Khushoo mode) */}
      <header
        className={`absolute top-0 inset-x-0 z-20 pt-[max(0.75rem,var(--safe-top))] px-3.5 pb-2 space-y-2 pointer-events-none transition-opacity duration-200 ${
          khushooMode ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className="flex items-center justify-between gap-2 pointer-events-auto">
          <div className="flex items-center gap-2.5 text-white min-w-0">
            <img
              src={`${import.meta.env.BASE_URL || '/'}app-icon-512.png`}
              alt="القارئ فريد حسين"
              referrerPolicy="no-referrer"
              className="w-9 h-9 rounded-lg border border-[#E5BE62]/55 object-cover shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-amiri text-xl font-semibold leading-none text-[#F3DC99] truncate">
                مِشكاة
              </h1>
              <p className="text-xs text-white/75 leading-tight mt-0.5 truncate">
                تلاوات قصيرة وتأملات القارئ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {visibleReels.length > 0 && (
              <div className="hidden sm:flex items-center gap-1 rounded-lg bg-black/45 backdrop-blur-md border border-white/15 p-1">
                {([
                  { id: 'newest', label: 'الأحدث' },
                  { id: 'views', label: 'الأكثر مشاهدة' },
                  { id: 'likes', label: 'الأكثر إعجابًا' },
                ] as const).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSortMode(s.id)}
                    className={`min-h-[30px] px-2.5 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      sortMode === s.id
                        ? 'bg-[#0E5A4A] text-[#F3DC99]'
                        : 'text-white/75 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            )}

            {canManage && (
              <button
                type="button"
                onClick={() => {
                  setEditingReel(null);
                  setUploadOpen(true);
                }}
                className="min-h-[40px] px-3.5 rounded-lg bg-[#0E5A4A] border border-[#E5BE62]/45 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md cursor-pointer hover:bg-[#126B58] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>نشر مقطع</span>
              </button>
            )}
          </div>
        </div>

        {/* Underline category filter ribbon */}
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pointer-events-auto border-b border-white/15 pb-0.5">
          {filters.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`shrink-0 min-h-[36px] px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'text-[#F3DC99] border-[#E5BE62]'
                    : 'text-white/75 border-transparent hover:text-white'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content: Loading | Elevated Sanctuary Empty State | Feed + Desktop Theater Companion */}
      {loading ? (
        <div className="relative flex-1 flex items-center justify-center p-6 overflow-hidden">
          <img
            src={mishkahSanctuaryImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35"
          />
          <div className="pointer-events-none absolute inset-0 bg-[#04110E]/70" />
          <div className="relative flex flex-col items-center gap-4 text-center text-white">
            <div className="w-16 h-16 rounded-full bg-[#0E5A4A]/50 border border-[#E5BE62]/45 flex items-center justify-center animate-mishkah-ring">
              <Loader2 className="w-7 h-7 text-[#F3DC99] animate-spin" />
            </div>
            <p className="font-amiri text-xl text-[#F3DC99]">تُضاء مِشكاة…</p>
          </div>
        </div>
      ) : visibleReels.length === 0 ? (
        <div className="relative flex-1 flex items-center justify-center p-5 pt-28 overflow-hidden">
          {/* Bespoke Sanctuary Lantern Background */}
          <img
            src={mishkahSanctuaryImg}
            alt=""
            aria-hidden="true"
            referrerPolicy="no-referrer"
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-75"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#04110E]/92 via-[#04110E]/55 to-[#04110E]/82"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-1/3 h-64 blur-3xl animate-mishkah-candle"
            style={{ background: 'radial-gradient(circle, #D9B45B 0%, transparent 65%)' }}
          />

          <div className="relative max-w-md w-full rounded-lg border border-[#E5BE62]/30 bg-[#071914]/82 backdrop-blur-md p-6 text-center text-white shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <p className="text-xs text-[#F3DC99]/90 font-semibold">
                {filter === 'saved' ? 'محفوظات مِشكاة' : 'تأمل اليوم · مِشكاة'}
              </p>
              <h2 className="font-amiri text-2xl font-semibold text-white text-balance">
                {filter === 'saved'
                  ? 'لا توجد مقاطع محفوظة بعد'
                  : 'مِشكاة بانتظار أول إشراقة'}
              </h2>
            </div>

            {filter !== 'saved' ? (
              <div className="rounded-md border border-[#E5BE62]/20 bg-black/25 p-4 space-y-3">
                <p className="font-quran text-xl leading-loose text-[#F3DC99] text-balance">
                  ﴿ {reflection.ayahText} ﴾
                </p>
                <div className="flex items-center justify-center gap-2 text-xs text-white/75">
                  <span>سورة {reflection.surahName}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    آية {toArabicDigits(reflection.ayahNumber, settings.digitsMode)}
                  </span>
                </div>
                <p className="text-xs text-white/80 leading-relaxed">{reflection.note}</p>
                <button
                  type="button"
                  disabled={loadingReflection}
                  onClick={() => void handleNextReflection()}
                  className="text-xs font-semibold text-[#F3DC99] hover:underline cursor-pointer inline-flex items-center gap-1.5 pt-1 disabled:opacity-60"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingReflection ? 'animate-spin' : ''}`} />
                  <span>آية أخرى للتأمل</span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-white/80 leading-relaxed">
                اضغط على أيقونة الحفظ في أي مقطع من مِشكاة للعودة إليه في أي وقت.
              </p>
            )}

            <div className="flex flex-col gap-2.5">
              {canManage && filter !== 'saved' ? (
                <Button
                  variant="primary"
                  fullWidth
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => {
                    setEditingReel(null);
                    setUploadOpen(true);
                  }}
                >
                  نشر أول مقطع في مِشكاة
                </Button>
              ) : filter === 'saved' ? (
                <Button variant="primary" fullWidth onClick={() => setFilter('all')}>
                  عرض جميع المقاطع
                </Button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      navigate(`/read/${reflection.surahNumber}?ayah=${reflection.ayahNumber}`)
                    }
                    className="min-h-[44px] w-full px-4 rounded-lg bg-[#0E5A4A] border border-[#E5BE62]/45 text-white text-xs font-semibold flex items-center justify-center gap-2 hover:bg-[#126B58] transition-colors cursor-pointer"
                  >
                    <BookOpen className="w-4 h-4 text-[#F3DC99]" />
                    <span>قراءة سورة {reflection.surahName} في المصحف</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/quran')}
                    className="min-h-[44px] w-full px-4 rounded-lg border border-white/25 bg-black/25 text-white/95 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-white/10 transition-colors cursor-pointer"
                  >
                    <span>تصفّح المصحف الشريف</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="relative flex-1 flex min-h-0">
          {/* Scroll-Snap Vertical Feed */}
          <div
            ref={feedRef}
            className="flex-1 h-full overflow-y-auto snap-y snap-mandatory no-scrollbar lg:pt-24 lg:pb-4"
          >
            {visibleReels.map((reel, idx) => (
              <SingleReelCard
                key={reel.id}
                reel={reel}
                index={idx}
                total={visibleReels.length}
                isActive={activeId === reel.id}
                muted={muted}
                coverMode={coverMode}
                playbackSpeed={playbackSpeed}
                autoAdvance={autoAdvance}
                khushooMode={khushooMode}
                liked={likedIds.has(reel.id)}
                saved={savedIds.has(reel.id)}
                canManage={canManage}
                digitsMode={settings.digitsMode}
                reciterAvatar={`${import.meta.env.BASE_URL || '/'}app-icon-512.png`}
                onToggleMute={() => setMuted((m) => !m)}
                onCycleCover={handleCycleCover}
                onCycleSpeed={handleCycleSpeed}
                onToggleAutoAdvance={handleToggleAutoAdvance}
                onToggleKhushoo={() => setKhushooMode((k) => !k)}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onOpenComments={setCommentsReel}
                onShare={handleShare}
                onEdit={(r) => {
                  setEditingReel(r);
                  setUploadOpen(true);
                }}
                onDelete={setDeleteTarget}
                onOpenSurah={(surahNum) => navigate(`/read/${surahNum}`)}
                onEndedAdvance={() => {
                  if (idx < visibleReels.length - 1) {
                    scrollToReelByOffset(1);
                  } else {
                    scrollToReelByOffset(-idx);
                  }
                }}
                onRegisterHandle={registerHandle}
              />
            ))}
          </div>

          {/* Desktop Quick Up/Down Navigation Rail */}
          {visibleReels.length > 1 && !khushooMode && (
            <div className="hidden lg:flex flex-col items-center justify-center gap-3 px-4 z-20 shrink-0">
              <button
                type="button"
                onClick={() => scrollToReelByOffset(-1)}
                disabled={activeIndex <= 0}
                aria-label="المقطع السابق"
                className="w-11 h-11 rounded-lg bg-black/50 border border-white/20 text-white flex items-center justify-center hover:bg-[#0E5A4A] hover:border-[#E5BE62]/45 transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronUp className="w-5 h-5" />
              </button>
              <span className="text-xs font-semibold text-white/80 tabular-nums">
                {toArabicDigits((activeIndex >= 0 ? activeIndex : 0) + 1, settings.digitsMode)} /{' '}
                {toArabicDigits(visibleReels.length, settings.digitsMode)}
              </span>
              <button
                type="button"
                onClick={() => scrollToReelByOffset(1)}
                disabled={activeIndex >= visibleReels.length - 1}
                aria-label="المقطع التالي"
                className="w-11 h-11 rounded-lg bg-black/50 border border-white/20 text-white flex items-center justify-center hover:bg-[#0E5A4A] hover:border-[#E5BE62]/45 transition-colors disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
          )}

          {/* Desktop Companion Details & Controls Panel */}
          {activeReel && !khushooMode && (
            <aside className="hidden xl:flex flex-col w-80 shrink-0 border-s border-white/10 bg-[#071914]/90 backdrop-blur-md pt-28 pb-6 px-5 text-white justify-between gap-4 overflow-y-auto no-scrollbar">
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <img
                    src={`${import.meta.env.BASE_URL || '/'}app-icon-512.png`}
                    alt={activeReel.authorName}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-lg border border-[#E5BE62]/50 object-cover shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate">{activeReel.authorName}</div>
                    <div className="text-xs text-white/70 flex items-center gap-1.5">
                      <span>{getReelCategoryLabel(activeReel.category)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {toArabicDigits(Math.max(0, activeReel.viewCount), settings.digitsMode)} مشاهدة
                      </span>
                    </div>
                  </div>
                </div>

                <div className="space-y-2 border-t border-white/10 pt-4">
                  <h2 className="font-amiri text-2xl font-semibold text-[#F3DC99] leading-snug text-balance">
                    {activeReel.title}
                  </h2>
                  {activeReel.caption && (
                    <p className="text-sm text-white/85 leading-relaxed whitespace-pre-line">
                      {activeReel.caption}
                    </p>
                  )}
                </div>

                {activeSurahMeta && (
                  <button
                    type="button"
                    onClick={() => navigate(`/read/${activeSurahMeta.number}`)}
                    className="w-full min-h-[48px] px-4 rounded-lg bg-[#0E5A4A]/80 border border-[#E5BE62]/40 text-white text-xs font-semibold flex items-center justify-between gap-2 hover:bg-[#0E5A4A] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-[#F3DC99]" />
                      <span>
                        افتح سورة {activeSurahMeta.name}
                        {activeReel.ayahRange ? ` (${activeReel.ayahRange})` : ''}
                      </span>
                    </span>
                    <span className="text-[#F3DC99]">←</span>
                  </button>
                )}

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handlesRef.current.get(activeReel.id)?.togglePlay()}
                    className="min-h-[42px] px-3 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>تشغيل / إيقاف</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyCaption(activeReel)}
                    className="min-h-[42px] px-3 rounded-lg bg-white/10 border border-white/15 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-white/15 transition-colors cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>نسخ النص</span>
                  </button>
                </div>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4 text-xs text-white/70">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5 text-[#F3DC99]" />
                    سرعة العرض
                  </span>
                  <button
                    type="button"
                    onClick={handleCycleSpeed}
                    className="text-[#F3DC99] font-semibold tabular-nums cursor-pointer hover:underline"
                  >
                    {toArabicDigits(playbackSpeed, settings.digitsMode)}×
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5">
                    <SkipForward className="w-3.5 h-3.5 text-[#F3DC99]" />
                    الانتقال التلقائي
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleAutoAdvance}
                    className="text-[#F3DC99] font-semibold cursor-pointer hover:underline"
                  >
                    {autoAdvance ? 'مفعّل' : 'متوقف'}
                  </button>
                </div>
                <p className="text-xs text-white/55 leading-relaxed pt-1">
                  اختصارات لوحة المفاتيح: الأسهم للتنقّل · المسافة للإيقاف · M للصوت · L للإعجاب · S للحفظ · C للتعليقات
                </p>
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Comments Sheet with quick du'a replies & relative timestamps */}
      <Sheet
        open={Boolean(commentsReel)}
        onClose={() => setCommentsReel(null)}
        title={`التعليقات (${toArabicDigits(comments.length, settings.digitsMode)})`}
        footer={
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {QUICK_DUA_REPLIES.map((phrase) => (
                <button
                  key={phrase}
                  type="button"
                  onClick={() =>
                    setCommentText((prev) => (prev.trim() ? `${prev.trim()} ${phrase}` : phrase))
                  }
                  className="shrink-0 min-h-[34px] px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-xs font-semibold text-[var(--primary)] hover:border-[var(--primary)] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {phrase}
                </button>
              ))}
            </div>
            <form onSubmit={handlePostComment} className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={user ? 'اكتب تعليقًا طيبًا…' : 'سجّل الدخول للتعليق'}
                maxLength={600}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-[var(--surface-2)] border border-[var(--line)] text-sm"
              />
              <Button
                type="submit"
                variant="primary"
                loading={postingComment}
                icon={<Send className="w-4 h-4" />}
              >
                إرسال
              </Button>
            </form>
          </div>
        }
      >
        {comments.length === 0 ? (
          <EmptyState
            icon={<MessageCircle className="w-6 h-6" />}
            title="لا توجد تعليقات بعد"
            description="كن أول من يشارك كلمة طيبة أو دعاءً حول هذا المقطع."
          />
        ) : (
          <div className="space-y-3">
            {comments.map((cm) => {
              const canDeleteComment = user && (user.uid === cm.authorUid || canManage);
              const initial = (cm.authorName || 'م').trim().slice(0, 1);
              return (
                <Surface
                  key={cm.id}
                  variant="inset"
                  padding="sm"
                  className="flex items-start gap-2.5"
                >
                  {cm.authorPhotoURL ? (
                    <img
                      src={cm.authorPhotoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover border border-[var(--line)] shrink-0"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-lg bg-[var(--primary-tint)] text-[var(--primary)] font-semibold text-sm flex items-center justify-center shrink-0"
                    >
                      {initial}
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-xs flex-wrap">
                      <span className="font-semibold text-[var(--primary)] truncate">
                        {cm.authorName}
                      </span>
                      {(cm.authorRole === 'reader' || cm.authorRole === 'owner') && (
                        <span className="text-[var(--gold)] font-semibold">
                          · {cm.authorRole === 'reader' ? 'القارئ' : 'الإدارة'}
                        </span>
                      )}
                      {cm.createdAt > 0 && (
                        <span className="text-[var(--ink-2)]">
                          · {formatRelativeArabic(cm.createdAt, settings.digitsMode)}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-[var(--ink)] leading-relaxed break-words">
                      {cm.text}
                    </p>
                  </div>
                  {canDeleteComment && commentsReel && (
                    <IconButton
                      label="حذف التعليق"
                      variant="ghost"
                      onClick={() => deleteReelComment(commentsReel.id, cm.id)}
                    >
                      <Trash2 className="w-4 h-4 text-[var(--danger)]" />
                    </IconButton>
                  )}
                </Surface>
              );
            })}
          </div>
        )}
      </Sheet>

      {/* Upload / Metadata-Only Edit Sheet */}
      {canManage && (
        <ReelUploadSheet
          open={uploadOpen}
          onClose={() => {
            setUploadOpen(false);
            setEditingReel(null);
          }}
          editingReel={editingReel}
        />
      )}

      {/* Delete Confirmation Sheet */}
      <Sheet
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="تأكيد حذف المقطع"
        footer={
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => setDeleteTarget(null)}>
              إلغاء
            </Button>
            <Button variant="danger" loading={deleting} onClick={handleConfirmDelete}>
              حذف نهائي
            </Button>
          </div>
        }
      >
        <p className="text-sm text-[var(--ink)] leading-relaxed">
          هل أنت متأكد من حذف مقطع <strong>{deleteTarget?.title}</strong> من مِشكاة؟
        </p>
      </Sheet>
    </div>
  );
};
