package com.islamramadan.fareedhussein;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.PowerManager;

import androidx.core.content.ContextCompat;

import org.json.JSONArray;
import org.json.JSONObject;

public class AdhanAlarmReceiver extends BroadcastReceiver {
    public static final String PREFS_NAME = "fareed_adhan_alarms_v1";
    public static final String PREFS_KEY_ALARMS = "alarms_json";

    public static final String ACTION_FIRE = "com.islamramadan.fareedhussein.ACTION_FIRE_ALARM";
    public static final String ACTION_STOP = "com.islamramadan.fareedhussein.ACTION_STOP_ALARM";
    public static final String ACTION_SNOOZE = "com.islamramadan.fareedhussein.ACTION_SNOOZE_ALARM";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        if (ACTION_STOP.equals(action)) {
            Intent stopSvc = new Intent(context, AdhanPlaybackService.class);
            stopSvc.setAction(AdhanPlaybackService.ACTION_STOP);
            context.startService(stopSvc);
            return;
        }

        if (ACTION_SNOOZE.equals(action)) {
            Intent stopSvc = new Intent(context, AdhanPlaybackService.class);
            stopSvc.setAction(AdhanPlaybackService.ACTION_STOP);
            context.startService(stopSvc);

            String title = intent.getStringExtra(AdhanPlaybackService.EXTRA_TITLE);
            String body = intent.getStringExtra(AdhanPlaybackService.EXTRA_BODY);
            String resName = intent.getStringExtra(AdhanPlaybackService.EXTRA_RES_NAME);
            String route = intent.getStringExtra(AdhanPlaybackService.EXTRA_ROUTE);
            String prayerKey = intent.getStringExtra(AdhanPlaybackService.EXTRA_PRAYER_KEY);
            if (resName == null || resName.isEmpty() || (!"fajr".equals(prayerKey) && resName.contains("fajr"))) {
                resName = "adhan_minshawi";
            }
            long snoozeAt = System.currentTimeMillis() + 5 * 60_000L;

            scheduleSingleAlarm(
                context,
                9901,
                snoozeAt,
                title != null ? "تذكير: " + title : "تذكير بالأذان",
                body != null ? body : "حيّ على الصلاة · حيّ على الفلاح",
                resName,
                route != null ? route : "/prayer",
                "adhan",
                prayerKey != null ? prayerKey : ""
            );
            return;
        }

        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || "android.intent.action.QUICKBOOT_POWERON".equals(action)
            || Intent.ACTION_TIME_CHANGED.equals(action)
            || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            rescheduleStoredAlarms(context);
            return;
        }

        if (ACTION_FIRE.equals(action)) {
            String kind = intent.getStringExtra(AdhanPlaybackService.EXTRA_KIND);
            if ("azkar".equals(kind)) {
                return;
            }
            String prayerKey = intent.getStringExtra(AdhanPlaybackService.EXTRA_PRAYER_KEY);
            String resName = intent.getStringExtra(AdhanPlaybackService.EXTRA_RES_NAME);
            if (resName == null || resName.isEmpty() || (!"fajr".equals(prayerKey) && resName.contains("fajr"))) {
                resName = "adhan_minshawi";
            }

            // Brief wake lock bridges the gap between BroadcastReceiver return and Service.onStartCommand
            PowerManager.WakeLock handoffLock = null;
            try {
                PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    handoffLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fareed:adhan_handoff");
                    handoffLock.setReferenceCounted(false);
                    handoffLock.acquire(15_000L);
                }
            } catch (Exception ignored) {}

            Intent svc = new Intent(context, AdhanPlaybackService.class);
            svc.setAction(AdhanPlaybackService.ACTION_PLAY);
            svc.putExtra(AdhanPlaybackService.EXTRA_RES_NAME, resName);
            svc.putExtra(AdhanPlaybackService.EXTRA_TITLE, intent.getStringExtra(AdhanPlaybackService.EXTRA_TITLE));
            svc.putExtra(AdhanPlaybackService.EXTRA_BODY, intent.getStringExtra(AdhanPlaybackService.EXTRA_BODY));
            svc.putExtra(AdhanPlaybackService.EXTRA_ROUTE, intent.getStringExtra(AdhanPlaybackService.EXTRA_ROUTE));
            svc.putExtra(AdhanPlaybackService.EXTRA_KIND, "adhan");
            svc.putExtra(AdhanPlaybackService.EXTRA_PRAYER_KEY, prayerKey != null ? prayerKey : "");
            try {
                ContextCompat.startForegroundService(context, svc);
            } catch (Exception ignored) {
                try {
                    if (handoffLock != null && handoffLock.isHeld()) handoffLock.release();
                } catch (Exception ignored2) {}
            }
        }
    }

    public static void rescheduleStoredAlarms(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(PREFS_KEY_ALARMS, "[]");
        long now = System.currentTimeMillis();
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject obj = arr.optJSONObject(i);
                if (obj == null) continue;
                String kind = obj.optString("kind", "adhan");
                if ("azkar".equals(kind)) continue;
                long atMs = obj.optLong("atMs", 0);
                if (atMs <= now + 3_000L) continue;
                String prayerKey = obj.optString("prayerKey", "");
                String resName = obj.optString("resName", "adhan_minshawi");
                if (!"fajr".equals(prayerKey) && resName.contains("fajr")) {
                    resName = "adhan_minshawi";
                }
                scheduleSingleAlarm(
                    context,
                    obj.optInt("id", 2000 + i),
                    atMs,
                    obj.optString("title", "حان وقت الأذان"),
                    obj.optString("body", "حيّ على الصلاة"),
                    resName,
                    obj.optString("route", "/prayer"),
                    kind,
                    prayerKey
                );
            }
        } catch (Exception ignored) {}
    }

    public static boolean scheduleSingleAlarm(
        Context context,
        int id,
        long atMs,
        String title,
        String body,
        String resName,
        String route,
        String kind
    ) {
        return scheduleSingleAlarm(context, id, atMs, title, body, resName, route, kind, "");
    }

    public static boolean scheduleSingleAlarm(
        Context context,
        int id,
        long atMs,
        String title,
        String body,
        String resName,
        String route,
        String kind,
        String prayerKey
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        if ("azkar".equals(kind)) return true;

        String safeResName = (resName == null || resName.isEmpty()) ? "adhan_minshawi" : resName;
        if (!"fajr".equals(prayerKey) && safeResName.contains("fajr")) {
            safeResName = "adhan_minshawi";
        }

        Intent intent = new Intent(context, AdhanAlarmReceiver.class);
        intent.setAction(ACTION_FIRE);
        intent.putExtra(AdhanPlaybackService.EXTRA_TITLE, title);
        intent.putExtra(AdhanPlaybackService.EXTRA_BODY, body);
        intent.putExtra(AdhanPlaybackService.EXTRA_RES_NAME, safeResName);
        intent.putExtra(AdhanPlaybackService.EXTRA_ROUTE, route);
        intent.putExtra(AdhanPlaybackService.EXTRA_KIND, kind);
        intent.putExtra(AdhanPlaybackService.EXTRA_PRAYER_KEY, prayerKey != null ? prayerKey : "");

        PendingIntent pi = PendingIntent.getBroadcast(
            context,
            id,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP && "adhan".equals(kind)) {
                Intent showIntent = new Intent(context, MainActivity.class);
                showIntent.putExtra("route", route);
                PendingIntent showPi = PendingIntent.getActivity(
                    context,
                    id + 5000,
                    showIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                AlarmManager.AlarmClockInfo info = new AlarmManager.AlarmClockInfo(atMs, showPi);
                am.setAlarmClock(info, pi);
                return true;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, atMs, pi);
                }
                return false;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                am.setExact(AlarmManager.RTC_WAKEUP, atMs, pi);
            }
            return true;
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, atMs, pi);
            }
            return false;
        }
    }

    public static void cancelAllStoredAlarms(Context context) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(PREFS_KEY_ALARMS, "[]");
        if (am != null) {
            try {
                JSONArray arr = new JSONArray(raw);
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject obj = arr.optJSONObject(i);
                    if (obj == null) continue;
                    int id = obj.optInt("id", 2000 + i);
                    Intent intent = new Intent(context, AdhanAlarmReceiver.class);
                    intent.setAction(ACTION_FIRE);
                    PendingIntent pi = PendingIntent.getBroadcast(
                        context,
                        id,
                        intent,
                        PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
                    );
                    if (pi != null) {
                        am.cancel(pi);
                        pi.cancel();
                    }
                }
            } catch (Exception ignored) {}
        }
        prefs.edit().remove(PREFS_KEY_ALARMS).apply();
    }
}
