import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
} from 'react-router';
import { onAuthStateChanged } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import type { SettingsState } from './types';
import {
  auth,
  completeGoogleRedirectLogin,
  ensureUserProfile,
  incrementRecitationListenCount,
  subscribeToAdhanVoices,
  subscribeToCurrentUserRole,
  subscribeToMakerConfig,
  subscribeToRecitations,
  subscribeToReciterProfile,
} from './services/firebase';
import { pullAndMergeUserCloudData, pushUserCloudData } from './services/userSync';
import { AUDIO_CACHE_UPDATED_EVENT, getCachedAudioUrl } from './services/audioCache';
import { downloadManager } from './services/downloadManager';
import {
  isFirestoreAudioUrl,
  resolvePlayableFirestoreAudioUrl,
} from './services/firestoreAudioStore';
import { fetchRecitationsVersionManifest } from './services/mediaUpload';
import {
  dismissRecitationUpdates,
  findPendingRecitationUpdates,
  markRecitationUpdated,
  seedInitialAcknowledgedRecitations,
} from './services/recitationUpdates';
import { SURAHS_META, getSurahMeta, getSurahVerses } from './data/quranData';
import {
  analyzeAudioBlob,
  buildAssistedWordTimings,
  buildSmartEstimatedTiming,
  refineTimingWithSilenceValleys,
} from './utils/quranSync';
import {
  LOCAL_AZKAR_AUDIO,
  resolveAdhanVoiceForPrayer,
} from './data/adhanVoices';
import { audioEngine, syncEngine } from './engines';
import { adhanEngine } from './services/adhanEngine';
import { Capacitor } from '@capacitor/core';
import { registerNativeBackListener, updateMediaSession } from './platform';
import {
  PRAYER_LABELS,
  attachAdhanNotificationActionListener,
  getNotificationPermissionState,
  planRollingNotifications,
  pushInboxNotification,
  scheduleSnoozedAdhanNotification,
  triggerWebAdhanNotification,
} from './services/notificationPlanner';
import {
  getPrayerTimes,
  getResolvedCityFromPrefs,
  loadStoredPrayerPrefs,
} from './services/prayerTimes';
import { syncDynamicAppIcon } from './utils/dynamicAppIcon';
import { applySakinaTheme } from './design/theme';
import { ErrorBoundary } from './design/ui';
import { AppShell } from './components/layout';
import {
  useDownloadsStore,
  usePlayerStore,
  useUiStore,
  useUserDataStore,
} from './stores';
import { SplashScreen } from './components/SplashScreen';
import { OnboardingSheet } from './components/OnboardingSheet';
import { SleepOverlay } from './components/SleepOverlay';
import { AuthSheet } from './components/AuthSheet';
import { LogoutSheet } from './components/LogoutSheet';
import { LegalSheet } from './components/LegalSheet';
import { NotificationPromptSheet } from './components/NotificationPromptSheet';
import { RecitationUpdateBanner } from './components/RecitationUpdateBanner';

const HomePage = React.lazy(() =>
  import('./pages/HomePage').then((m) => ({ default: m.HomePage }))
);
const NowPlayingPage = React.lazy(() =>
  import('./pages/NowPlayingPage').then((m) => ({ default: m.NowPlayingPage }))
);
const ReaderPage = React.lazy(() =>
  import('./pages/ReaderPage').then((m) => ({ default: m.ReaderPage }))
);
const QuranIndexPage = React.lazy(() =>
  import('./pages/QuranIndexPage').then((m) => ({ default: m.QuranIndexPage }))
);
const PrayerTimesPage = React.lazy(() =>
  import('./pages/PrayerTimesPage').then((m) => ({ default: m.PrayerTimesPage }))
);
const QiblaPage = React.lazy(() =>
  import('./pages/PrayerTimesPage').then((m) => ({ default: m.QiblaPage }))
);
const MonthlyPrayerPage = React.lazy(() =>
  import('./pages/PrayerTimesPage').then((m) => ({ default: m.MonthlyPrayerPage }))
);
const AzkarPage = React.lazy(() =>
  import('./pages/AzkarPage').then((m) => ({ default: m.AzkarPage }))
);
const DuasPage = React.lazy(() =>
  import('./pages/DuasPage').then((m) => ({ default: m.DuasPage }))
);
const RecitersPage = React.lazy(() =>
  import('./pages/RecitersPage').then((m) => ({ default: m.RecitersPage }))
);
const TasbeehPage = React.lazy(() =>
  import('./pages/TasbeehPage').then((m) => ({ default: m.TasbeehPage }))
);
const ReelsPage = React.lazy(() =>
  import('./pages/ReelsPage').then((m) => ({ default: m.ReelsPage }))
);
const MorePage = React.lazy(() =>
  import('./pages/MorePage').then((m) => ({ default: m.MorePage }))
);
const SettingsPage = React.lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const AboutPage = React.lazy(() =>
  import('./pages/AboutPage').then((m) => ({ default: m.AboutPage }))
);
const StudioPage = React.lazy(() =>
  import('./pages/StudioPage').then((m) => ({ default: m.StudioPage }))
);
const SyncStudioPage = React.lazy(() =>
  import('./pages/SyncStudioPage').then((m) => ({ default: m.SyncStudioPage }))
);
const OwnerPage = React.lazy(() =>
  import('./pages/OwnerPage').then((m) => ({ default: m.OwnerPage }))
);
const SyncStudioWorkspace = React.lazy(() =>
  import('./components/SyncStudioOverlay').then((m) => ({ default: m.SyncStudioWorkspace }))
);

const INTRO_SEEN_KEY = 'fareed_intro_seen_v2';
const NOTIF_PROMPT_DISMISSED_KEY = 'fareed_notif_prompt_dismissed_at_v1';

function AppContent() {
  const navigate = useNavigate();

  const user = useUserDataStore((s) => s.user);
  const settings = useUserDataStore((s) => s.settings);
  const favorites = useUserDataStore((s) => s.favorites);
  const bookmarks = useUserDataStore((s) => s.bookmarks);
  const history = useUserDataStore((s) => s.history);
  const setUser = useUserDataStore((s) => s.setUser);
  const updateSettings = useUserDataStore((s) => s.updateSettings);
  const recordHistory = useUserDataStore((s) => s.recordHistory);
  const replaceUserData = useUserDataStore((s) => s.replaceUserData);

  const recitations = usePlayerStore((s) => s.recitations);
  const reciterProfile = usePlayerStore((s) => s.reciterProfile);
  const makerConfig = usePlayerStore((s) => s.makerConfig);
  const adhanVoices = usePlayerStore((s) => s.adhanVoices);
  const selectedAdhanVoiceId = usePlayerStore((s) => s.selectedAdhanVoiceId);
  const selectedSurahNumber = usePlayerStore((s) => s.selectedSurahNumber);
  const resolvedAudioUrl = usePlayerStore((s) => s.resolvedAudioUrl);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const durationSec = usePlayerStore((s) => s.durationSec);
  const sleepTimer = usePlayerStore((s) => s.sleepTimer);
  const abLoop = usePlayerStore((s) => s.abLoop);

  const setRecitations = usePlayerStore((s) => s.setRecitations);
  const setReciterProfile = usePlayerStore((s) => s.setReciterProfile);
  const setMakerConfig = usePlayerStore((s) => s.setMakerConfig);
  const setAdhanVoices = usePlayerStore((s) => s.setAdhanVoices);
  const setSelectedSurahNumber = usePlayerStore((s) => s.setSelectedSurahNumber);
  const setDeepLinkAyah = usePlayerStore((s) => s.setDeepLinkAyah);
  const setResolvedAudioUrl = usePlayerStore((s) => s.setResolvedAudioUrl);
  const setIsPlaying = usePlayerStore((s) => s.setIsPlaying);
  const setDurationSec = usePlayerStore((s) => s.setDurationSec);
  const setSleepTimer = usePlayerStore((s) => s.setSleepTimer);
  const clearSleepTimer = usePlayerStore((s) => s.clearSleepTimer);
  const clearAbLoop = usePlayerStore((s) => s.clearAbLoop);

  const refreshDownloadStats = useDownloadsStore((s) => s.refreshStats);

  const authSheetOpen = useUiStore((s) => s.authSheetOpen);
  const logoutModalOpen = useUiStore((s) => s.logoutModalOpen);
  const legalDoc = useUiStore((s) => s.legalDoc);
  const syncModalRec = useUiStore((s) => s.syncModalRecitation);
  const onboardingOpen = useUiStore((s) => s.onboardingOpen);
  const showToast = useUiStore((s) => s.showToast);
  const setAuthSheetOpen = useUiStore((s) => s.setAuthSheetOpen);
  const setLogoutModalOpen = useUiStore((s) => s.setLogoutModalOpen);
  const setLegalDoc = useUiStore((s) => s.setLegalDoc);
  const setSyncModalRec = useUiStore((s) => s.setSyncModalRecitation);
  const setOnboardingOpen = useUiStore((s) => s.setOnboardingOpen);

  const [showSplash, setShowSplash] = useState(true);
  const [notifPromptOpen, setNotifPromptOpen] = useState(false);
  const notifCheckedRef = useRef(false);
  const [isRepeatVisit] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem(INTRO_SEEN_KEY) || localStorage.getItem('fareed_intro_seen_v1'));
    } catch {
      return false;
    }
  });
  const [isOffline, setIsOffline] = useState(!navigator.onLine);

  const pendingAutoPlayRef = useRef(false);
  const listenedSessionSetRef = useRef<Set<string>>(new Set());
  const lastHistorySaveAtRef = useRef<number>(0);

  const downloadTasks = useDownloadsStore((s) => s.tasks);
  const downloadMetadata = useDownloadsStore((s) => s.metadata);
  const [updateCheckTick, setUpdateCheckTick] = useState(0);
  const [updateBannerDismissedTick, setUpdateBannerDismissedTick] = useState(0);
  const [isBatchUpdating, setIsBatchUpdating] = useState(false);
  const lastServerManifestVersionRef = useRef<number>(0);

  // Initialize URL query deep links once (?surah=&ayah=)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const s = Number(params.get('surah'));
    const a = Number(params.get('ayah'));
    if (Number.isInteger(s) && s >= 1 && s <= 114) {
      setSelectedSurahNumber(s);
    }
    if (Number.isInteger(a) && a >= 1) {
      setDeepLinkAyah(a);
    }
  }, [setSelectedSurahNumber, setDeepLinkAyah]);

  // Apply Sakina theme and watch system theme changes when mode === 'system'
  useEffect(() => {
    applySakinaTheme(settings.theme);
    if (settings.theme !== 'system' && settings.theme !== 'living_horizon') return;
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return;
    const onChange = () => applySakinaTheme(settings.theme);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, [settings.theme]);

  // Online/offline watcher
  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Automatically prompt for essential permissions (Location + Notifications) after splash
  useEffect(() => {
    if (showSplash || notifCheckedRef.current) return;
    notifCheckedRef.current = true;

    let dismissedAt = 0;
    try {
      dismissedAt = Number(localStorage.getItem(NOTIF_PROMPT_DISMISSED_KEY) || 0);
    } catch {
      dismissedAt = 0;
    }
    const cooldownMs = 3 * 24 * 60 * 60 * 1000;
    const withinCooldown = dismissedAt > 0 && Date.now() - dismissedAt < cooldownMs;

    const timer = window.setTimeout(async () => {
      if (withinCooldown) return;
      const [notifState, locState] = await Promise.all([
        getNotificationPermissionState(),
        import('./services/permissions').then((m) => m.getLocationPermissionState()),
      ]);
      const needsNotif = notifState === 'prompt';
      const needsLoc = locState === 'prompt';
      if (needsNotif || needsLoc) {
        setNotifPromptOpen(true);
      }
    }, 550);

    return () => window.clearTimeout(timer);
  }, [showSplash, updateSettings]);

  // Firebase subscriptions
  const syncedUidRef = useRef<string | null>(null);

  useEffect(() => {
    let unsubRole: (() => void) | null = null;
    completeGoogleRedirectLogin()
      .then((profile) => {
        if (profile) setUser(profile);
      })
      .catch(() => {});

    const unsubAuth = onAuthStateChanged(auth, async (fbUser) => {
      if (unsubRole) {
        unsubRole();
        unsubRole = null;
      }
      if (fbUser) {
        const profile = await ensureUserProfile(fbUser);
        setUser(profile);
        unsubRole = subscribeToCurrentUserRole(fbUser, (nextRole) => {
          const current = useUserDataStore.getState().user;
          if (current && current.uid === fbUser.uid && current.role !== nextRole) {
            useUserDataStore.getState().setUser({ ...current, role: nextRole });
          }
        });
        if (syncedUidRef.current !== fbUser.uid) {
          syncedUidRef.current = fbUser.uid;
          const localSnap = useUserDataStore.getState();
          const merged = await pullAndMergeUserCloudData(fbUser.uid, {
            settings: localSnap.settings,
            favorites: localSnap.favorites,
            bookmarks: localSnap.bookmarks,
            history: localSnap.history,
          });
          replaceUserData(merged);
        }
      } else {
        syncedUidRef.current = null;
        setUser(null);
      }
    });

    const unsubRecs = subscribeToRecitations(setRecitations);
    const unsubProfile = subscribeToReciterProfile(setReciterProfile);
    const unsubMaker = subscribeToMakerConfig(setMakerConfig);
    const unsubAdhan = subscribeToAdhanVoices(setAdhanVoices);

    return () => {
      if (unsubRole) unsubRole();
      unsubAuth();
      unsubRecs();
      unsubProfile();
      unsubMaker();
      unsubAdhan();
    };
  }, [setUser, setRecitations, setReciterProfile, setMakerConfig, setAdhanVoices, replaceUserData]);

  // Native notification action buttons & foreground Adhan trigger
  const triggeredPrayersRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const detach = attachAdhanNotificationActionListener({
      onPlayPrayer: (label) => {
        const { adhanVoices, selectedAdhanVoiceId } = usePlayerStore.getState();
        const prefs = loadStoredPrayerPrefs();
        const prayerKey = label.includes('الفجر') ? 'fajr' : 'dhuhr';
        const active = resolveAdhanVoiceForPrayer(adhanVoices, selectedAdhanVoiceId, prayerKey, prefs.prayerVoiceIds);
        void adhanEngine.playAdhan(active, { label });
      },
      onStopAdhan: () => {
        adhanEngine.stop();
        showToast('تم إيقاف الأذان.', 'info');
      },
      onSnoozeAdhan: (label, minutes) => {
        adhanEngine.stop();
        void scheduleSnoozedAdhanNotification(label, minutes, () => {
          const { adhanVoices, selectedAdhanVoiceId } = usePlayerStore.getState();
          const prefs = loadStoredPrayerPrefs();
          const prayerKey = label.includes('الفجر') ? 'fajr' : 'dhuhr';
          const active = resolveAdhanVoiceForPrayer(adhanVoices, selectedAdhanVoiceId, prayerKey, prefs.prayerVoiceIds);
          void adhanEngine.playAdhan(active, { label: `تذكير: ${label}` });
        }).then((res) => {
          showToast(res.message, res.ok ? 'success' : 'warning');
        });
      },
      onOpenPrayer: () => {
        navigate('/prayer');
      },
    });
    return detach;
  }, [navigate, showToast]);

  // Preload active non-Fajr Adhan voice so playback starts instantaneously (0ms delay)
  useEffect(() => {
    const prefs = loadStoredPrayerPrefs();
    const activeVoice = resolveAdhanVoiceForPrayer(adhanVoices, selectedAdhanVoiceId, 'dhuhr', prefs.prayerVoiceIds);
    adhanEngine.preloadVoice(activeVoice);
  }, [adhanVoices, selectedAdhanVoiceId]);

  // Silently keep native Android/iOS alarms synced whenever notification prefs or chosen Muezzin changes
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    if (!settings.notifAdhan && !settings.notifAzkarMorning && !settings.notifAzkarEvening) return;
    const t = window.setTimeout(() => {
      const prefs = loadStoredPrayerPrefs();
      void planRollingNotifications({
        enabledPrayers: settings.notifAdhan ? prefs.enabledPrayers : {},
        azkarMorning: settings.notifAzkarMorning,
        azkarEvening: settings.notifAzkarEvening,
        silent: true,
      });
    }, 800);
    return () => window.clearTimeout(t);
  }, [
    settings.notifAdhan,
    settings.notifAzkarMorning,
    settings.notifAzkarEvening,
    selectedAdhanVoiceId,
  ]);

  useEffect(() => {
    if (!settings.notifAdhan && !settings.notifAzkarMorning && !settings.notifAzkarEvening) return;

    const checkPrayerAndAzkarNow = () => {
      try {
        const prefs = loadStoredPrayerPrefs();
        const city = getResolvedCityFromPrefs(prefs);
        const lat = prefs.customCoords ? prefs.customCoords.lat : city.latitude;
        const lng = prefs.customCoords ? prefs.customCoords.lng : city.longitude;
        const tz = prefs.customCoords ? prefs.customCoords.timeZone : city.timeZone;
        const now = new Date();
        const dateKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;

        if (settings.notifAdhan) {
          const pt = getPrayerTimes(
            lat,
            lng,
            prefs.method || city.method,
            tz,
            prefs.madhab,
            prefs.offsets,
            'arabic',
            now
          );
          const prayerKeys = Object.keys(PRAYER_LABELS) as Array<keyof typeof PRAYER_LABELS>;

          for (const key of prayerKeys) {
            if (!prefs.enabledPrayers[key]) continue;
            const fireTs = pt.timestamps[key];
            const diffMs = now.getTime() - fireTs;
            const dedupeKey = `${dateKey}_${key}`;
            if (diffMs >= 0 && diffMs < 60_000 && !triggeredPrayersRef.current.has(dedupeKey)) {
              triggeredPrayersRef.current.add(dedupeKey);
              const label = `حان وقت ${PRAYER_LABELS[key]}`;
              const { adhanVoices: liveVoices, selectedAdhanVoiceId: liveId } = usePlayerStore.getState();
              const activeVoice = resolveAdhanVoiceForPrayer(liveVoices, liveId, key, prefs.prayerVoiceIds);
              pushInboxNotification(label, `${city.name} · ${activeVoice.name}`);
              void triggerWebAdhanNotification(label, `${city.name} · حيّ على الصلاة`, {
                onClick: () => navigate('/prayer'),
              });
              void adhanEngine.playAdhan(activeVoice, { label });
              return;
            }
          }
        }

        // Foreground silent text-only Azkar reminders (no spoken audio alarms)
        const hh = now.getHours();
        const mm = now.getMinutes();
        if (settings.notifAzkarMorning && hh === 6 && mm === 30) {
          const dedupeKey = `${dateKey}_azkar_morning`;
          if (!triggeredPrayersRef.current.has(dedupeKey)) {
            triggeredPrayersRef.current.add(dedupeKey);
            pushInboxNotification(LOCAL_AZKAR_AUDIO.morning.title, LOCAL_AZKAR_AUDIO.morning.body);
            void triggerWebAdhanNotification(
              LOCAL_AZKAR_AUDIO.morning.title,
              LOCAL_AZKAR_AUDIO.morning.body,
              { onClick: () => navigate(LOCAL_AZKAR_AUDIO.morning.route) }
            );
            return;
          }
        }
        if (settings.notifAzkarEvening && hh === 17 && mm === 15) {
          const dedupeKey = `${dateKey}_azkar_evening`;
          if (!triggeredPrayersRef.current.has(dedupeKey)) {
            triggeredPrayersRef.current.add(dedupeKey);
            pushInboxNotification(LOCAL_AZKAR_AUDIO.evening.title, LOCAL_AZKAR_AUDIO.evening.body);
            void triggerWebAdhanNotification(
              LOCAL_AZKAR_AUDIO.evening.title,
              LOCAL_AZKAR_AUDIO.evening.body,
              { onClick: () => navigate(LOCAL_AZKAR_AUDIO.evening.route) }
            );
          }
        }
      } catch {
        // Non-blocking background check
      }
    };

    const intervalId = window.setInterval(checkPrayerAndAzkarNow, 20_000);
    return () => window.clearInterval(intervalId);
  }, [settings.notifAdhan, settings.notifAzkarMorning, settings.notifAzkarEvening, navigate]);

  // Debounced cross-device user cloud sync on data changes
  useEffect(() => {
    if (!user?.uid) return;
    const t = window.setTimeout(() => {
      pushUserCloudData(user.uid, {
        settings,
        favorites,
        bookmarks,
        history,
      });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [user?.uid, settings, favorites, bookmarks, history]);

  const currentRecitation = useMemo(() => {
    return (
      recitations.find((r) => r.surahNumber === selectedSurahNumber && r.status !== 'draft') ||
      null
    );
  }, [recitations, selectedSurahNumber]);

  // Resolve cached audio URL when recitation changes & load into audioEngine
  useEffect(() => {
    let active = true;
    let objUrlToRevoke: string | null = null;
    clearAbLoop();

    if (!currentRecitation?.audioUrl) {
      setResolvedAudioUrl('');
      setIsPlaying(false);
      setDurationSec(0);
      audioEngine.loadTrack('');
      return;
    }

    const isBundledLocal = /^\/?audio\/recitations\//i.test(currentRecitation.audioUrl);
    const isLocalPath = /^\/?(?:audio|uploads)\//i.test(currentRecitation.audioUrl);
    const shouldStreamDirectly = isBundledLocal || (isLocalPath && !isOffline);

    if (shouldStreamDirectly) {
      setResolvedAudioUrl(currentRecitation.audioUrl);
      setDurationSec(currentRecitation.duration || 0);
      const shouldAutoPlay = pendingAutoPlayRef.current;
      pendingAutoPlayRef.current = false;
      audioEngine.loadTrack(currentRecitation.audioUrl, {
        autoPlay: shouldAutoPlay,
        durationHintSec: currentRecitation.duration || 0,
      });
      return () => {
        active = false;
      };
    }

    if (isFirestoreAudioUrl(currentRecitation.audioUrl)) {
      resolvePlayableFirestoreAudioUrl(currentRecitation.audioUrl, {
        chunkCount: currentRecitation.audioChunkCount,
        mimeType: currentRecitation.audioMimeType,
      })
        .then((url) => {
          if (!active) return;
          // Note: memory blob URLs are managed & evicted by firestoreAudioStore
          setResolvedAudioUrl(url);
          setDurationSec(currentRecitation.duration || 0);
          const shouldAutoPlay = pendingAutoPlayRef.current;
          pendingAutoPlayRef.current = false;
          audioEngine.loadTrack(url, {
            autoPlay: shouldAutoPlay,
            durationHintSec: currentRecitation.duration || 0,
          });
        })
        .catch(() => {
          if (!active) return;
          setResolvedAudioUrl('');
          setIsPlaying(false);
          showToast('تعذّر تحميل ملف التلاوة من السحابة. تحقق من الاتصال وحاول مجددًا.', 'danger');
        });

      return () => {
        active = false;
      };
    }

    getCachedAudioUrl(currentRecitation.audioUrl)
      .then((url) => {
        if (!active) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url);
          return;
        }
        if (url.startsWith('blob:')) objUrlToRevoke = url;
        setResolvedAudioUrl(url);
        setDurationSec(currentRecitation.duration || 0);
        const shouldAutoPlay = pendingAutoPlayRef.current;
        pendingAutoPlayRef.current = false;
        audioEngine.loadTrack(url, {
          autoPlay: shouldAutoPlay,
          durationHintSec: currentRecitation.duration || 0,
          fallbackUrl: url !== currentRecitation.audioUrl ? currentRecitation.audioUrl : undefined,
        });
      })
      .catch(() => {
        if (!active) return;
        setResolvedAudioUrl('');
        setIsPlaying(false);
      });

    return () => {
      active = false;
      if (objUrlToRevoke) URL.revokeObjectURL(objUrlToRevoke);
    };
  }, [
    currentRecitation?.id,
    currentRecitation?.audioUrl,
    currentRecitation?.audioChunkCount,
    currentRecitation?.audioMimeType,
    currentRecitation?.duration,
    isOffline,
    setResolvedAudioUrl,
    setIsPlaying,
    setDurationSec,
    clearAbLoop,
    showToast,
  ]);

  // Sync playbackRate, volume, A-B loop & timing config to engines outside React
  useEffect(() => {
    audioEngine.setPlaybackRate(settings.playbackRate);
    audioEngine.setVolume(settings.volume);
  }, [settings.playbackRate, settings.volume]);

  useEffect(() => {
    audioEngine.setAbLoop(abLoop.enabled, abLoop.startSec, abLoop.endSec);
  }, [abLoop.enabled, abLoop.startSec, abLoop.endSec]);

  useEffect(() => {
    const hasVerifiedTiming = Boolean(
      currentRecitation?.timing &&
        currentRecitation.timing.timingMode !== 'none' &&
        Array.isArray(currentRecitation.timing.segments) &&
        currentRecitation.timing.segments.length > 0
    );

    if (hasVerifiedTiming && currentRecitation?.timing) {
      syncEngine.setTiming(currentRecitation.timing, settings.syncOffsetMs);
      return undefined;
    }

    if (!currentRecitation?.audioUrl) {
      syncEngine.setTiming(null, settings.syncOffsetMs);
      return undefined;
    }

    // Smart auto-tracking fallback so bundled Surah 76 and newly uploaded surahs
    // immediately illuminate verses & words while the reciter reads.
    let active = true;
    const surahMeta = getSurahMeta(currentRecitation.surahNumber);
    const estDurationMs = Math.round(
      (durationSec > 0
        ? durationSec
        : currentRecitation.durationMs
          ? currentRecitation.durationMs / 1000
          : currentRecitation.duration || 0) * 1000
    );

    getSurahVerses(currentRecitation.surahNumber)
      .then(async (verses) => {
        if (!active) return;
        let estimated = buildSmartEstimatedTiming({
          recitationId: currentRecitation.id,
          surahNumber: currentRecitation.surahNumber,
          verses,
          durationMs: estDurationMs,
          hasBasmalahHeader: surahMeta.hasBasmalahHeader,
        });
        if (!estimated) {
          syncEngine.setTiming(null, settings.syncOffsetMs);
          return;
        }
        syncEngine.setTiming(estimated, settings.syncOffsetMs);

        // Acoustic breath-pause snapping for same-origin audio (/audio/ or /uploads/)
        const url = currentRecitation.audioUrl;
        if (url.startsWith('/audio/') || url.startsWith('/uploads/')) {
          try {
            const valleyCache =
              (window as unknown as { __fareedValleyCache?: Map<string, number[]> })
                .__fareedValleyCache ??
              ((window as unknown as { __fareedValleyCache: Map<string, number[]> })
                .__fareedValleyCache = new Map());
            let valleys = valleyCache.get(url);
            if (!valleys) {
              const resp = await fetch(url);
              if (resp.ok) {
                const len = Number(resp.headers.get('content-length') || 0);
                if (len === 0 || len <= 16 * 1024 * 1024) {
                  const blob = await resp.blob();
                  if (blob.size <= 16 * 1024 * 1024) {
                    const analyzed = await analyzeAudioBlob(blob, 60);
                    valleys = analyzed.valleysMs;
                    if (valleyCache.size >= 12) {
                      const oldestKey = valleyCache.keys().next().value;
                      if (oldestKey) valleyCache.delete(oldestKey);
                    }
                    valleyCache.set(url, valleys);
                  }
                }
              }
            }
            if (active && valleys && valleys.length >= 2) {
              const refined = refineTimingWithSilenceValleys(estimated, valleys, 950);
              const withWords = {
                ...refined,
                segments: refined.segments.map((seg) => {
                  if (seg.kind !== 'ayah' || !seg.ayahNumber) return seg;
                  const verse = verses.find((v) => v.id === seg.ayahNumber);
                  return verse
                    ? {
                        ...seg,
                        words: buildAssistedWordTimings(seg, verse.words, 'auto_estimated', 0.56),
                      }
                    : seg;
                }),
              };
              syncEngine.setTiming(withWords, settings.syncOffsetMs);
            }
          } catch {
            // Keep proportional smart estimate cleanly if audio decoding is unavailable
          }
        }
      })
      .catch(() => {
        if (active) syncEngine.setTiming(null, settings.syncOffsetMs);
      });

    return () => {
      active = false;
    };
  }, [
    currentRecitation?.id,
    currentRecitation?.surahNumber,
    currentRecitation?.audioUrl,
    currentRecitation?.duration,
    currentRecitation?.durationMs,
    currentRecitation?.timing,
    durationSec,
    settings.syncOffsetMs,
  ]);

  useEffect(() => {
    syncEngine.setAutoScroll(settings.autoScrollToAyah);
  }, [settings.autoScrollToAyah]);

  // Sleep Timer deadline countdown with smooth fade-out & visibilitychange reconciliation
  useEffect(() => {
    if (sleepTimer.mode !== 'minutes' || !sleepTimer.endsAtEpochMs) return;
    const deadlineMs = sleepTimer.endsAtEpochMs;
    const fadeSec = Math.max(1, sleepTimer.fadeOutSeconds || 10);
    const fadeMs = fadeSec * 1000;

    const triggerDeadlineStop = () => {
      audioEngine.pause();
      setIsPlaying(false);
      clearSleepTimer();
    };

    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      triggerDeadlineStop();
      return;
    }

    const actualFadeMs = Math.min(fadeMs, Math.round(remainingMs * 0.5));
    const timeout = window.setTimeout(() => {
      audioEngine.startFadeOut(actualFadeMs, () => {
        setIsPlaying(false);
        clearSleepTimer();
      });
    }, Math.max(0, remainingMs - actualFadeMs));

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && Date.now() >= deadlineMs) {
        triggerDeadlineStop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearTimeout(timeout);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [sleepTimer.mode, sleepTimer.endsAtEpochMs, sleepTimer.fadeOutSeconds, setIsPlaying, clearSleepTimer]);

  // Low-frequency audio telemetry (10s listen counter + throttled history saving, zero React ticks)
  useEffect(() => {
    if (!currentRecitation) return;
    return audioEngine.subscribeTime((sec, dur) => {
      if (
        audioEngine.isPlaying() &&
        sec >= 10 &&
        !currentRecitation.isBundled &&
        !listenedSessionSetRef.current.has(currentRecitation.id)
      ) {
        listenedSessionSetRef.current.add(currentRecitation.id);
        incrementRecitationListenCount(currentRecitation.id);
      }
      const now = Date.now();
      if (sec > 1 && now - lastHistorySaveAtRef.current > 10_000) {
        lastHistorySaveAtRef.current = now;
        recordHistory({
          surahNumber: currentRecitation.surahNumber,
          recitationId: currentRecitation.id,
          positionSec: Math.round(sec),
          durationSec: Math.round(dur || currentRecitation.duration || 0),
        });
      }
    });
  }, [currentRecitation, recordHistory]);

  // Refresh offline cache stats
  useEffect(() => {
    const urls = recitations
      .filter((r) => r.status !== 'draft' && r.audioUrl)
      .map((r) => r.audioUrl);
    refreshDownloadStats(urls);
    const onUpdate = () => refreshDownloadStats(urls);
    window.addEventListener(AUDIO_CACHE_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(AUDIO_CACHE_UPDATED_EVENT, onUpdate);
  }, [recitations, refreshDownloadStats]);

  // Seed initial catalog once so only newly uploaded/updated recitations trigger the WhatsApp-style update card
  useEffect(() => {
    if (recitations.length > 0) {
      seedInitialAcknowledgedRecitations(recitations);
    }
  }, [recitations]);

  // WhatsApp-style 5-second online checker (uses zero-Firestore-cost /api/recitations/version endpoint)
  useEffect(() => {
    if (isOffline) return;
    let active = true;

    const checkOnce = async () => {
      if (!navigator.onLine) return;
      const manifest = await fetchRecitationsVersionManifest();
      if (!active || !manifest) return;
      if (lastServerManifestVersionRef.current === 0) {
        lastServerManifestVersionRef.current = manifest.version;
        return;
      }
      if (manifest.version > lastServerManifestVersionRef.current) {
        lastServerManifestVersionRef.current = manifest.version;
        setUpdateCheckTick((t) => t + 1);
      }
    };

    void checkOnce();
    const timer = window.setInterval(() => {
      void checkOnce();
    }, 5000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isOffline]);

  const pendingRecitationUpdates = useMemo(() => {
    void updateCheckTick;
    void updateBannerDismissedTick;
    return findPendingRecitationUpdates(recitations, downloadMetadata);
  }, [recitations, downloadMetadata, updateCheckTick, updateBannerDismissedTick]);

  // Track completion of batch updates and mark downloaded recitations as up-to-date
  useEffect(() => {
    if (!isBatchUpdating || pendingRecitationUpdates.length === 0) return;
    let stillActive = false;
    let completedAny = false;
    for (const rec of pendingRecitationUpdates) {
      const t = downloadTasks[rec.id];
      if (!t) continue;
      if (t.status === 'queued' || t.status === 'downloading') {
        stillActive = true;
      } else if (t.status === 'completed') {
        markRecitationUpdated(rec);
        completedAny = true;
      }
    }
    if (!stillActive && completedAny) {
      setIsBatchUpdating(false);
      setUpdateCheckTick((t) => t + 1);
      showToast('تم تنزيل التلاوات الجديدة بنجاح وأصبحت جاهزة دون إنترنت.', 'success');
    } else if (!stillActive && !pendingRecitationUpdates.some((r) => downloadTasks[r.id]?.status === 'queued' || downloadTasks[r.id]?.status === 'downloading')) {
      setIsBatchUpdating(false);
    }
  }, [isBatchUpdating, pendingRecitationUpdates, downloadTasks, showToast]);

  const handleApplyRecitationUpdates = useCallback(() => {
    if (pendingRecitationUpdates.length === 0) return;
    setIsBatchUpdating(true);
    for (const rec of pendingRecitationUpdates) {
      downloadManager.enqueue(rec);
    }
  }, [pendingRecitationUpdates]);

  const handleDismissRecitationUpdates = useCallback(() => {
    dismissRecitationUpdates(pendingRecitationUpdates);
    setUpdateBannerDismissedTick((t) => t + 1);
  }, [pendingRecitationUpdates]);

  // Android / Browser back
  const handleNativeBack = useCallback(() => {
    if (window.history.length > 1) {
      navigate(-1);
      return true;
    }
    if (window.location.pathname !== '/') {
      navigate('/', { replace: true });
      return true;
    }
    return false;
  }, [navigate]);

  useEffect(() => {
    return registerNativeBackListener(handleNativeBack);
  }, [handleNativeBack]);

  const handleUpdateSettings = useCallback(
    (partial: Partial<SettingsState>) => {
      updateSettings(partial);
    },
    [updateSettings]
  );

  const handleSelectSurah = useCallback(
    (surahNum: number, autoPlay = false, targetRoute: 'now' | 'read' = 'read') => {
      setDeepLinkAyah(null);
      const targetRec = recitations.find(
        (r) => r.surahNumber === surahNum && r.status !== 'draft' && r.audioUrl
      );
      if (surahNum !== selectedSurahNumber) {
        setSelectedSurahNumber(surahNum);
        pendingAutoPlayRef.current = autoPlay;
        if (autoPlay && targetRec?.audioUrl && /^\/?(?:audio|uploads)\//i.test(targetRec.audioUrl) && !isOffline) {
          // Load and kick off playback synchronously inside the user click gesture
          pendingAutoPlayRef.current = false;
          audioEngine.loadTrack(targetRec.audioUrl, {
            autoPlay: true,
            durationHintSec: targetRec.duration || 0,
          });
        }
      } else if (autoPlay) {
        if (resolvedAudioUrl) {
          void audioEngine.play();
        } else if (targetRec?.audioUrl && !isFirestoreAudioUrl(targetRec.audioUrl)) {
          audioEngine.loadTrack(targetRec.audioUrl, {
            autoPlay: true,
            durationHintSec: targetRec.duration || 0,
          });
        } else {
          pendingAutoPlayRef.current = true;
        }
      }
      navigate(targetRoute === 'now' ? '/now' : `/read/${surahNum}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [
      recitations,
      selectedSurahNumber,
      resolvedAudioUrl,
      isOffline,
      setDeepLinkAyah,
      setSelectedSurahNumber,
      navigate,
    ]
  );

  const handleTogglePlayPause = useCallback(() => {
    audioEngine.togglePlayPause();
  }, []);

  const handleSeekSec = useCallback((sec: number) => {
    audioEngine.seek(sec);
    syncEngine.evaluateOnce();
  }, []);

  const handleNextSurah = useCallback(() => {
    const nextNum = selectedSurahNumber >= 114 ? 1 : selectedSurahNumber + 1;
    const hasAudio = recitations.some((r) => r.surahNumber === nextNum && r.status !== 'draft');
    handleSelectSurah(nextNum, hasAudio);
  }, [selectedSurahNumber, recitations, handleSelectSurah]);

  const handlePrevSurah = useCallback(() => {
    const prevNum = selectedSurahNumber <= 1 ? 114 : selectedSurahNumber - 1;
    const hasAudio = recitations.some((r) => r.surahNumber === prevNum && r.status !== 'draft');
    handleSelectSurah(prevNum, hasAudio);
  }, [selectedSurahNumber, recitations, handleSelectSurah]);

  // Wire audioEngine singleton callbacks
  useEffect(() => {
    audioEngine.setCallbacks({
      onPlayStateChange: (playing) => {
        setIsPlaying(playing);
        if (playing) {
          syncEngine.startLoop();
        } else {
          syncEngine.stopLoop();
          if (currentRecitation) {
            recordHistory({
              surahNumber: currentRecitation.surahNumber,
              recitationId: currentRecitation.id,
              positionSec: Math.round(audioEngine.getCurrentTimeSec()),
              durationSec: Math.round(audioEngine.getDurationSec() || currentRecitation.duration || 0),
            });
          }
        }
      },
      onDurationChange: (dur) => {
        setDurationSec(dur);
      },
      onEnded: () => {
        setIsPlaying(false);
        syncEngine.stopLoop();
        if (sleepTimer.mode === 'end_of_surah') {
          clearSleepTimer();
          return;
        }
        if (settings.repeatOne) {
          audioEngine.seek(0);
          audioEngine.play();
          return;
        }
        if (settings.autoPlayNextSurah) {
          handleNextSurah();
        }
      },
      onError: (msg) => {
        showToast(msg, 'danger');
      },
    });
  }, [
    currentRecitation,
    sleepTimer.mode,
    settings.repeatOne,
    settings.autoPlayNextSurah,
    setIsPlaying,
    setDurationSec,
    clearSleepTimer,
    handleNextSurah,
    recordHistory,
    showToast,
  ]);

  const handleSelectSleepTimer = useCallback(
    (minutes: number | null) => {
      audioEngine.resetFade();
      if (minutes === null) {
        clearSleepTimer();
        return;
      }
      if (minutes === -1) {
        setSleepTimer({
          mode: 'end_of_surah',
          minutes: -1,
          endsAtEpochMs: null,
          fadeOutSeconds: 10,
        });
        return;
      }
      setSleepTimer({
        mode: 'minutes',
        minutes,
        endsAtEpochMs: Date.now() + minutes * 60_000,
        fadeOutSeconds: 10,
      });
    },
    [setSleepTimer, clearSleepTimer]
  );

  // Live sync favicon, touch icon, OG image, and PWA manifest with the reciter portrait
  useEffect(() => {
    syncDynamicAppIcon(reciterProfile.avatarUrl, reciterProfile.name);
  }, [reciterProfile.avatarUrl, reciterProfile.name]);

  // OS Lockscreen Media Session
  useEffect(() => {
    if (!currentRecitation) return;
    const meta = SURAHS_META.find((s) => s.number === currentRecitation.surahNumber);
    const liveArtwork =
      reciterProfile.avatarUrl && /^(https?:\/\/|data:image\/)/i.test(reciterProfile.avatarUrl)
        ? reciterProfile.avatarUrl
        : `${import.meta.env.BASE_URL || '/'}app-icon-512.png`;
    updateMediaSession({
      title: `سورة ${meta?.name || currentRecitation.surahName}`,
      artist: reciterProfile.name,
      album: `القارئ فريد حسين — ${currentRecitation.rewaya}`,
      artworkUrl: liveArtwork,
      isPlaying,
      durationSec,
      currentSec: audioEngine.getCurrentTimeSec(),
      playbackRate: settings.playbackRate,
      onPlay: () => audioEngine.play(),
      onPause: () => audioEngine.pause(),
      onPrev: handlePrevSurah,
      onNext: handleNextSurah,
      onSeekTo: handleSeekSec,
    });
  }, [
    currentRecitation,
    reciterProfile.name,
    reciterProfile.avatarUrl,
    isPlaying,
    durationSec,
    settings.playbackRate,
    handlePrevSurah,
    handleNextSurah,
    handleSeekSec,
  ]);

  const renderNowPlaying = () => (
    <NowPlayingPage
      onSelectSurah={handleSelectSurah}
      onNextSurah={handleNextSurah}
      onPrevSurah={handlePrevSurah}
      onTogglePlayPause={handleTogglePlayPause}
      onSeekSec={handleSeekSec}
      onSelectSleepTimer={handleSelectSleepTimer}
    />
  );

  return (
    <>
      {showSplash && (
        <SplashScreen
          makerConfig={makerConfig}
          reciterProfile={reciterProfile}
          isRepeatVisit={isRepeatVisit && settings.introShortAfterFirst}
          onDismiss={() => {
            try {
              localStorage.setItem(INTRO_SEEN_KEY, '1');
            } catch {
              // ignore
            }
            setShowSplash(false);
          }}
        />
      )}

      <AppShell
        isOffline={isOffline}
        reciterProfile={reciterProfile}
        user={user}
        makerConfig={makerConfig}
        hapticsEnabled={settings.hapticsEnabled}
        currentRecitation={currentRecitation}
        isPlaying={isPlaying}
        durationSec={durationSec}
        onOpenAuth={() => setAuthSheetOpen(true)}
        onOpenLogout={() => setLogoutModalOpen(true)}
        onTogglePlayPause={handleTogglePlayPause}
        onNextSurah={handleNextSurah}
      >
        <ErrorBoundary>
          <Suspense
            fallback={
              <div className="py-20 flex items-center justify-center gap-2 text-xs font-semibold text-[var(--ink-2)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
                <span>جاري الفتح...</span>
              </div>
            }
          >
            <Routes>
              <Route
                path="/"
                element={
                  <HomePage
                    onSelectSurah={handleSelectSurah}
                    onTogglePlayPause={handleTogglePlayPause}
                  />
                }
              />
              <Route path="/now" element={renderNowPlaying()} />
              <Route
                path="/read/:surah"
                element={
                  <ReaderPage
                    onSelectSurah={handleSelectSurah}
                    onTogglePlayPause={handleTogglePlayPause}
                    onSeekSec={handleSeekSec}
                  />
                }
              />
              <Route
                path="/quran"
                element={
                  <QuranIndexPage
                    onSelectSurah={handleSelectSurah}
                    onTogglePlayPause={handleTogglePlayPause}
                  />
                }
              />
              <Route path="/prayer" element={<PrayerTimesPage />} />
              <Route path="/prayer/qibla" element={<QiblaPage />} />
              <Route path="/prayer/month" element={<MonthlyPrayerPage />} />
              <Route path="/azkar" element={<AzkarPage />} />
              <Route path="/azkar/:categoryId" element={<AzkarPage />} />
              <Route path="/duas" element={<DuasPage />} />
              <Route path="/reciters" element={<RecitersPage />} />
              <Route path="/tasbeeh" element={<TasbeehPage />} />
              <Route path="/reels" element={<ReelsPage />} />
              <Route path="/more" element={<MorePage />} />
              <Route path="/about" element={<AboutPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/studio" element={<StudioPage />} />
              <Route path="/studio/sync/:id" element={<SyncStudioPage />} />
              <Route path="/owner" element={<OwnerPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </AppShell>

      <OnboardingSheet
        open={onboardingOpen}
        settings={settings}
        onUpdateSettings={handleUpdateSettings}
        onClose={() => setOnboardingOpen(false)}
      />

      <NotificationPromptSheet
        open={notifPromptOpen}
        onUpdateSettings={handleUpdateSettings}
        onFeedback={(msg, tone) => useUiStore.getState().showToast(msg, tone)}
        onDismiss={(cooldownDays = 3) => {
          setNotifPromptOpen(false);
          if (cooldownDays > 0) {
            try {
              localStorage.setItem(NOTIF_PROMPT_DISMISSED_KEY, String(Date.now()));
            } catch {
              // ignore
            }
          }
        }}
      />

      <SleepOverlay onCancelTimer={() => handleSelectSleepTimer(null)} />

      <AuthSheet
        open={authSheetOpen}
        onClose={() => setAuthSheetOpen(false)}
        onOpenLegal={() => {
          setAuthSheetOpen(false);
          setLegalDoc('privacy');
        }}
      />

      <LogoutSheet
        open={logoutModalOpen}
        userName={user?.displayName}
        userEmail={user?.email}
        onCancel={() => setLogoutModalOpen(false)}
        onCompleteLogout={() => {
          setLogoutModalOpen(false);
          setUser(null);
          if (
            window.location.pathname.includes('/studio') ||
            window.location.pathname.includes('/owner')
          ) {
            navigate('/', { replace: true });
          }
        }}
        onAccountDeleted={() => {
          setLogoutModalOpen(false);
          setUser(null);
          navigate('/', { replace: true });
        }}
      />

      <LegalSheet
        open={Boolean(legalDoc)}
        activeDoc={legalDoc || 'privacy'}
        onSwitchDoc={setLegalDoc}
        onClose={() => setLegalDoc(null)}
      />

      <RecitationUpdateBanner
        pendingRecitations={showSplash ? [] : pendingRecitationUpdates}
        tasks={downloadTasks}
        updating={isBatchUpdating}
        onUpdateAll={handleApplyRecitationUpdates}
        onDismiss={handleDismissRecitationUpdates}
      />

      {syncModalRec && (
        <Suspense fallback={null}>
          <SyncStudioWorkspace
            isOpen={true}
            recitation={syncModalRec}
            settings={settings}
            currentUserId={user?.uid}
            onClose={() => setSyncModalRec(null)}
            onSaved={() => {}}
          />
        </Suspense>
      )}
    </>
  );
}

export function App() {
  const basePath = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '') || '/';
  return (
    <BrowserRouter basename={basePath}>
      <AppContent />
    </BrowserRouter>
  );
}

export default App;
