package com.islamramadan.fareedhussein;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;

public class AdhanPlaybackService extends Service {
    public static final String CHANNEL_ID = "sakina_adhan_service_v2";
    public static final int NOTIFICATION_ID = 7701;

    public static final String ACTION_PLAY = "com.islamramadan.fareedhussein.ACTION_PLAY_ADHAN";
    public static final String ACTION_STOP = "com.islamramadan.fareedhussein.ACTION_STOP_ADHAN";

    public static final String EXTRA_RES_NAME = "resName";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_ROUTE = "route";
    public static final String EXTRA_KIND = "kind";
    public static final String EXTRA_PRAYER_KEY = "prayerKey";

    private MediaPlayer mediaPlayer;
    private PowerManager.WakeLock wakeLock;
    private AudioManager audioManager;
    private AudioFocusRequest focusRequest;

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        createSilentNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || ACTION_STOP.equals(intent.getAction())) {
            stopAndFinish();
            return START_NOT_STICKY;
        }

        String resName = intent.getStringExtra(EXTRA_RES_NAME);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String route = intent.getStringExtra(EXTRA_ROUTE);
        String kind = intent.getStringExtra(EXTRA_KIND);
        String prayerKey = intent.getStringExtra(EXTRA_PRAYER_KEY);

        if ("azkar".equals(kind)) {
            stopAndFinish();
            return START_NOT_STICKY;
        }

        if (resName == null || resName.isEmpty() || (!"fajr".equals(prayerKey) && resName.contains("fajr"))) {
            resName = "adhan_minshawi";
        }
        if (title == null || title.isEmpty()) {
            title = "حان وقت الأذان";
        }
        if (body == null || body.isEmpty()) {
            body = "حيّ على الصلاة · حيّ على الفلاح";
        }
        if (route == null || route.isEmpty()) {
            route = "/prayer";
        }

        Notification notification = buildNotification(title, body, route, resName, prayerKey, false);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                    NOTIFICATION_ID,
                    notification,
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
        } catch (Exception ignored) {
            stopSelf();
            return START_NOT_STICKY;
        }

        acquireWakeLock();
        startLocalAudio(resName, isAzkar);
        return START_NOT_STICKY;
    }

    private void createSilentNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "الأذان",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("تشغيل الأذان كاملًا حتى عند إغلاق التطبيق");
        channel.setSound(null, null); // Audio is played directly by MediaPlayer so nothing overlaps
        channel.enableVibration(true);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        channel.setBypassDnd(true);
        nm.createNotificationChannel(channel);
    }

    private Notification buildNotification(
        String title,
        String body,
        String route,
        String resName,
        String prayerKey,
        boolean isAzkar
    ) {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra("route", route);
        PendingIntent openPending = PendingIntent.getActivity(
            this,
            isAzkar ? 701 : 702,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(this, AdhanAlarmReceiver.class);
        stopIntent.setAction(AdhanAlarmReceiver.ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getBroadcast(
            this,
            703,
            stopIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        int iconRes = getApplicationInfo().icon;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(iconRes != 0 ? iconRes : android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setSilent(true)
            .setContentIntent(openPending)
            .addAction(
                android.R.drawable.ic_menu_close_clear_cancel,
                "إيقاف الأذان",
                stopPending
            );

        if (!isAzkar) {
            Intent snoozeIntent = new Intent(this, AdhanAlarmReceiver.class);
            snoozeIntent.setAction(AdhanAlarmReceiver.ACTION_SNOOZE);
            snoozeIntent.putExtra(EXTRA_TITLE, title);
            snoozeIntent.putExtra(EXTRA_BODY, body);
            snoozeIntent.putExtra(EXTRA_RES_NAME, resName);
            snoozeIntent.putExtra(EXTRA_ROUTE, route);
            snoozeIntent.putExtra(EXTRA_PRAYER_KEY, prayerKey != null ? prayerKey : "");
            PendingIntent snoozePending = PendingIntent.getBroadcast(
                this,
                704,
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            builder.addAction(
                android.R.drawable.ic_popup_reminder,
                "تأجيل ٥ د",
                snoozePending
            );
            builder.setFullScreenIntent(openPending, true);
        } else {
            builder.addAction(
                android.R.drawable.ic_menu_view,
                "فتح الأذكار",
                openPending
            );
        }

        return builder.build();
    }

    private void acquireWakeLock() {
        releaseWakeLock();
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fareed:adhan_playback");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(6 * 60 * 1000L);
            }
        } catch (Exception ignored) {}
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {}
        wakeLock = null;
    }

    private void requestFocus() {
        if (audioManager == null) return;
        try {
            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(focusChange -> {
                        // Keep playing alarm unless explicitly stopped
                    })
                    .build();
                audioManager.requestAudioFocus(focusRequest);
            } else {
                audioManager.requestAudioFocus(null, AudioManager.STREAM_ALARM, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT);
            }
        } catch (Exception ignored) {}
    }

    private void abandonFocus() {
        if (audioManager == null) return;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && focusRequest != null) {
                audioManager.abandonAudioFocusRequest(focusRequest);
                focusRequest = null;
            }
        } catch (Exception ignored) {}
    }

    private void startLocalAudio(String resName, boolean isAzkar) {
        releasePlayer();
        int rawId = getResources().getIdentifier(resName, "raw", getPackageName());
        if (rawId == 0) {
            rawId = getResources().getIdentifier(
                "adhan_minshawi",
                "raw",
                getPackageName()
            );
        }
        if (rawId == 0) {
            stopAndFinish();
            return;
        }

        try {
            requestFocus();
            android.content.res.AssetFileDescriptor afd = getResources().openRawResourceFd(rawId);
            if (afd == null) {
                stopAndFinish();
                return;
            }

            AudioAttributes attrs = new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM)
                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                .build();

            mediaPlayer = new MediaPlayer();
            mediaPlayer.setAudioAttributes(attrs);
            mediaPlayer.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            afd.close();

            mediaPlayer.setOnPreparedListener(MediaPlayer::start);
            mediaPlayer.setOnCompletionListener(mp -> stopAndFinish());
            mediaPlayer.setOnErrorListener((mp, what, extra) -> {
                stopAndFinish();
                return true;
            });
            mediaPlayer.prepareAsync();
        } catch (Exception ignored) {
            stopAndFinish();
        }
    }

    private void releasePlayer() {
        try {
            if (mediaPlayer != null) {
                if (mediaPlayer.isPlaying()) {
                    mediaPlayer.stop();
                }
                mediaPlayer.reset();
                mediaPlayer.release();
            }
        } catch (Exception ignored) {}
        mediaPlayer = null;
        abandonFocus();
    }

    private void stopAndFinish() {
        releasePlayer();
        releaseWakeLock();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {}
        stopSelf();
    }

    @Override
    public void onDestroy() {
        releasePlayer();
        releaseWakeLock();
        super.onDestroy();
    }
}
