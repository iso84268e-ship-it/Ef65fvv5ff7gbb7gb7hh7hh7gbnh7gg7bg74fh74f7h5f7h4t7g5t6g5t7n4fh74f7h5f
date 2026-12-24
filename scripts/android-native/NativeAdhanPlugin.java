package com.islamramadan.fareedhussein;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.Window;

import androidx.core.content.ContextCompat;
import androidx.core.location.LocationManagerCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "NativeAdhan",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        )
    }
)
public class NativeAdhanPlugin extends Plugin {

    @PluginMethod
    public void scheduleAlarms(PluginCall call) {
        Context context = getContext();
        JSArray alarms = call.getArray("alarms");
        AdhanAlarmReceiver.cancelAllStoredAlarms(context);

        JSONArray saved = new JSONArray();
        int scheduled = 0;
        boolean exactAllowed = true;
        long now = System.currentTimeMillis();

        if (alarms != null) {
            for (int i = 0; i < alarms.length(); i++) {
                try {
                    JSONObject obj = alarms.getJSONObject(i);
                    long atMs = obj.optLong("atMs", 0);
                    if (atMs <= now + 3_000L) continue;
                    int id = obj.optInt("id", 2000 + i);
                    String title = obj.optString("title", "حان وقت الأذان");
                    String body = obj.optString("body", "حيّ على الصلاة");
                    String resName = obj.optString("resName", "adhan_minshawi");
                    String route = obj.optString("route", "/prayer");
                    String kind = obj.optString("kind", "adhan");
                    String prayerKey = obj.optString("prayerKey", "");
                    if ("azkar".equals(kind)) continue;
                    if (!"fajr".equals(prayerKey) && resName.contains("fajr")) {
                        resName = "adhan_minshawi";
                    }

                    boolean okExact = AdhanAlarmReceiver.scheduleSingleAlarm(
                        context, id, atMs, title, body, resName, route, kind, prayerKey
                    );
                    if (!okExact) exactAllowed = false;
                    saved.put(obj);
                    scheduled++;
                } catch (Exception ignored) {}
            }
        }

        SharedPreferences prefs = context.getSharedPreferences(AdhanAlarmReceiver.PREFS_NAME, Context.MODE_PRIVATE);
        prefs.edit().putString(AdhanAlarmReceiver.PREFS_KEY_ALARMS, saved.toString()).apply();

        JSObject ret = new JSObject();
        ret.put("scheduled", scheduled);
        ret.put("exactAllowed", exactAllowed);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAllAlarms(PluginCall call) {
        AdhanAlarmReceiver.cancelAllStoredAlarms(getContext());
        call.resolve();
    }

    @PluginMethod
    public void stopAdhan(PluginCall call) {
        try {
            Intent stopSvc = new Intent(getContext(), AdhanPlaybackService.class);
            stopSvc.setAction(AdhanPlaybackService.ACTION_STOP);
            getContext().startService(stopSvc);
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void playLocalAlarm(PluginCall call) {
        String resName = call.getString("resName", "adhan_minshawi");
        String title = call.getString("title", "حان وقت الأذان");
        String body = call.getString("body", "حيّ على الصلاة");
        String route = call.getString("route", "/prayer");
        String kind = call.getString("kind", "adhan");
        String prayerKey = call.getString("prayerKey", "");
        if ("azkar".equals(kind)) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
            return;
        }
        if (!"fajr".equals(prayerKey) && resName != null && resName.contains("fajr")) {
            resName = "adhan_minshawi";
        }

        try {
            Intent svc = new Intent(getContext(), AdhanPlaybackService.class);
            svc.setAction(AdhanPlaybackService.ACTION_PLAY);
            svc.putExtra(AdhanPlaybackService.EXTRA_RES_NAME, resName);
            svc.putExtra(AdhanPlaybackService.EXTRA_TITLE, title);
            svc.putExtra(AdhanPlaybackService.EXTRA_BODY, body);
            svc.putExtra(AdhanPlaybackService.EXTRA_ROUTE, route);
            svc.putExtra(AdhanPlaybackService.EXTRA_KIND, kind);
            svc.putExtra(AdhanPlaybackService.EXTRA_PRAYER_KEY, prayerKey);
            ContextCompat.startForegroundService(getContext(), svc);

            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } catch (Exception e) {
            JSObject ret = new JSObject();
            ret.put("ok", false);
            call.resolve(ret);
        }
    }

    private boolean hasAnyLocationPermission(Context context) {
        boolean fine = ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(
            context, Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED;
        return fine || coarse;
    }

    @PluginMethod
    public void getCurrentLocation(PluginCall call) {
        Context context = getContext();
        if (!hasAnyLocationPermission(context)) {
            requestPermissionForAlias("location", call, "locationPermsCallback");
            return;
        }
        resolveNativeLocation(call);
    }

    @PermissionCallback
    private void locationPermsCallback(PluginCall call) {
        Context context = getContext();
        if (hasAnyLocationPermission(context) || getPermissionState("location") == PermissionState.GRANTED) {
            resolveNativeLocation(call);
        } else {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("code", "PERMISSION_DENIED");
            call.resolve(ret);
        }
    }

    @SuppressLint("MissingPermission")
    private void resolveNativeLocation(PluginCall call) {
        Context context = getContext();
        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) {
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("code", "UNAVAILABLE");
            call.resolve(ret);
            return;
        }

        boolean locationEnabled = LocationManagerCompat.isLocationEnabled(lm);
        List<String> candidateProviders = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            candidateProviders.add(LocationManager.FUSED_PROVIDER);
        }
        candidateProviders.add(LocationManager.NETWORK_PROVIDER);
        candidateProviders.add(LocationManager.GPS_PROVIDER);
        candidateProviders.add(LocationManager.PASSIVE_PROVIDER);

        Location bestCached = null;
        for (String provider : candidateProviders) {
            try {
                if (!lm.isProviderEnabled(provider) && !LocationManager.PASSIVE_PROVIDER.equals(provider)) {
                    continue;
                }
                Location loc = lm.getLastKnownLocation(provider);
                if (loc == null) continue;
                if (bestCached == null || loc.getTime() > bestCached.getTime()) {
                    bestCached = loc;
                }
            } catch (Exception ignored) {}
        }

        // If a recent fix (< 15 minutes) exists, return immediately (0ms indoor lock!)
        long now = System.currentTimeMillis();
        if (bestCached != null && (now - bestCached.getTime()) < 15 * 60 * 1000L) {
            call.resolve(buildLocationResult(bestCached));
            return;
        }

        if (!locationEnabled) {
            if (bestCached != null) {
                call.resolve(buildLocationResult(bestCached));
                return;
            }
            JSObject ret = new JSObject();
            ret.put("granted", false);
            ret.put("code", "LOCATION_DISABLED");
            call.resolve(ret);
            return;
        }

        final Location cachedFallback = bestCached;
        final AtomicBoolean done = new AtomicBoolean(false);
        final Handler handler = new Handler(Looper.getMainLooper());
        final LocationListener[] listenerRef = new LocationListener[1];

        final Runnable cleanup = () -> {
            try {
                if (listenerRef[0] != null) {
                    lm.removeUpdates(listenerRef[0]);
                }
            } catch (Exception ignored) {}
        };

        final LocationListener listener = new LocationListener() {
            @Override
            public void onLocationChanged(Location location) {
                if (location != null && done.compareAndSet(false, true)) {
                    handler.removeCallbacksAndMessages(null);
                    cleanup.run();
                    call.resolve(buildLocationResult(location));
                }
            }

            @Override
            public void onStatusChanged(String provider, int status, Bundle extras) {}

            @Override
            public void onProviderEnabled(String provider) {}

            @Override
            public void onProviderDisabled(String provider) {}
        };
        listenerRef[0] = listener;

        handler.post(() -> {
            int attached = 0;
            List<String> liveProviders = new ArrayList<>();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                liveProviders.add(LocationManager.FUSED_PROVIDER);
            }
            liveProviders.add(LocationManager.NETWORK_PROVIDER);
            liveProviders.add(LocationManager.GPS_PROVIDER);

            for (String provider : liveProviders) {
                try {
                    if (lm.isProviderEnabled(provider)) {
                        lm.requestLocationUpdates(provider, 0L, 0f, listener, Looper.getMainLooper());
                        attached++;
                    }
                } catch (Exception ignored) {}
            }

            if (attached == 0) {
                if (done.compareAndSet(false, true)) {
                    if (cachedFallback != null) {
                        call.resolve(buildLocationResult(cachedFallback));
                    } else {
                        JSObject ret = new JSObject();
                        ret.put("granted", false);
                        ret.put("code", "UNAVAILABLE");
                        call.resolve(ret);
                    }
                }
                return;
            }

            handler.postDelayed(() -> {
                if (done.compareAndSet(false, true)) {
                    cleanup.run();
                    if (cachedFallback != null) {
                        call.resolve(buildLocationResult(cachedFallback));
                    } else {
                        JSObject ret = new JSObject();
                        ret.put("granted", false);
                        ret.put("code", "TIMEOUT");
                        call.resolve(ret);
                    }
                }
            }, 9000L);
        });
    }

    private JSObject buildLocationResult(Location loc) {
        JSObject ret = new JSObject();
        ret.put("granted", true);
        ret.put("lat", loc.getLatitude());
        ret.put("lng", loc.getLongitude());
        ret.put("accuracy", loc.getAccuracy());
        ret.put("provider", loc.getProvider() != null ? loc.getProvider() : "native");
        return ret;
    }

    @PluginMethod
    public void getPermissions(PluginCall call) {
        Context context = getContext();
        boolean canExact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            canExact = am != null && am.canScheduleExactAlarms();
        }
        boolean ignoringBattery = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            ignoringBattery = pm != null && pm.isIgnoringBatteryOptimizations(context.getPackageName());
        }
        boolean hasLoc = hasAnyLocationPermission(context);
        boolean locEnabled = true;
        try {
            LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) {
                locEnabled = LocationManagerCompat.isLocationEnabled(lm);
            }
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("canScheduleExactAlarms", canExact);
        ret.put("ignoringBatteryOptimizations", ignoringBattery);
        ret.put("hasLocationPermission", hasLoc);
        ret.put("isLocationEnabled", locEnabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + getContext().getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            }
        } catch (Exception ignored) {
            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallback);
            } catch (Exception ignored2) {}
        }
        call.resolve();
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void setSystemBars(PluginCall call) {
        String statusHex = call.getString("statusBarColor", "#F8F5EE");
        String navHex = call.getString("navBarColor", "#FFFDF9");
        boolean isDark = Boolean.TRUE.equals(call.getBoolean("isDark", false));

        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Window window = getActivity().getWindow();
                View decor = window.getDecorView();
                WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, decor);
                if (controller != null) {
                    controller.setAppearanceLightStatusBars(!isDark);
                    controller.setAppearanceLightNavigationBars(!isDark);
                }
                if (Build.VERSION.SDK_INT < 35) {
                    window.setStatusBarColor(Color.parseColor(statusHex));
                    window.setNavigationBarColor(Color.parseColor(navHex));
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    window.setNavigationBarContrastEnforced(false);
                }
            } catch (Exception ignored) {}
            call.resolve();
        });
    }
}
