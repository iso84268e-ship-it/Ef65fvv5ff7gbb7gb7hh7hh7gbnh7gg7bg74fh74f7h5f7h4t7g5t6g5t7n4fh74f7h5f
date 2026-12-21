package com.islamramadan.fareedhussein;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.text.TextUtils;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.auth.api.signin.GoogleSignInStatusCodes;
import com.google.android.gms.common.ConnectionResult;
import com.google.android.gms.common.GoogleApiAvailability;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.tasks.Task;

/**
 * Native Google Play Services account picker plugin for Capacitor Android.
 * Always opens the system "Choose an account" dialog (including "Add another account")
 * and returns a Firebase-compatible Google ID token for signInWithCredential().
 */
@CapacitorPlugin(name = "NativeGoogleAuth")
public class NativeGoogleAuthPlugin extends Plugin {

    private String resolveWebClientId(PluginCall call, Activity activity) {
        String passed = call != null ? call.getString("webClientId", "") : "";
        if (!TextUtils.isEmpty(passed)) {
            return passed.trim();
        }
        int resId = activity.getResources().getIdentifier(
            "default_web_client_id",
            "string",
            activity.getPackageName()
        );
        if (resId != 0) {
            String fromRes = activity.getString(resId);
            if (!TextUtils.isEmpty(fromRes)) {
                return fromRes.trim();
            }
        }
        return "";
    }

    private GoogleSignInClient buildClient(Activity activity, String webClientId) {
        GoogleSignInOptions.Builder builder =
            new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
                .requestEmail()
                .requestProfile();
        if (!TextUtils.isEmpty(webClientId)) {
            builder.requestIdToken(webClientId);
        }
        return GoogleSignIn.getClient(activity, builder.build());
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        Activity activity = getActivity();
        Context context = getContext();
        if (activity == null || context == null) {
            call.reject("Android activity is not available.", "SIGN_IN_FAILED");
            return;
        }

        int playStatus = GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context);
        if (playStatus != ConnectionResult.SUCCESS) {
            call.reject(
                "Google Play Services is unavailable or outdated on this device (status " + playStatus + ").",
                "PLAY_SERVICES_UNAVAILABLE"
            );
            return;
        }

        String webClientId = resolveWebClientId(call, activity);
        if (TextUtils.isEmpty(webClientId)) {
            call.reject(
                "Missing web OAuth client ID (oAuthClientId / default_web_client_id).",
                "MISSING_CLIENT_ID"
            );
            return;
        }

        boolean promptSelectAccount = call.getBoolean("promptSelectAccount", true);
        GoogleSignInClient client = buildClient(activity, webClientId);

        if (promptSelectAccount) {
            // Signing out the cached Play Services session guarantees the full
            // "Choose an account" picker dialog appears every time.
            client.signOut().addOnCompleteListener(activity, task -> {
                Intent signInIntent = client.getSignInIntent();
                startActivityForResult(call, signInIntent, "handleGoogleSignInResult");
            });
        } else {
            activity.runOnUiThread(() -> {
                Intent signInIntent = client.getSignInIntent();
                startActivityForResult(call, signInIntent, "handleGoogleSignInResult");
            });
        }
    }

    @ActivityCallback
    private void handleGoogleSignInResult(PluginCall call, ActivityResult result) {
        if (call == null) return;

        if (result == null || result.getData() == null) {
            if (result == null || result.getResultCode() == Activity.RESULT_CANCELED) {
                call.reject("Google sign-in cancelled.", "CANCELLED");
            } else {
                call.reject("Google sign-in returned no data.", "SIGN_IN_FAILED");
            }
            return;
        }

        try {
            Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(result.getData());
            GoogleSignInAccount account = task.getResult(ApiException.class);
            if (account == null) {
                call.reject("Google account result was empty.", "SIGN_IN_FAILED");
                return;
            }

            String idToken = account.getIdToken();
            if (TextUtils.isEmpty(idToken)) {
                call.reject(
                    "Google did not return an ID token. Verify the web OAuth client ID and Android SHA-1 fingerprint in Firebase Console.",
                    "MISSING_ID_TOKEN"
                );
                return;
            }

            JSObject ret = new JSObject();
            ret.put("idToken", idToken);
            if (account.getEmail() != null) ret.put("email", account.getEmail());
            if (account.getDisplayName() != null) ret.put("displayName", account.getDisplayName());
            Uri photo = account.getPhotoUrl();
            if (photo != null) ret.put("photoUrl", photo.toString());
            call.resolve(ret);
        } catch (ApiException e) {
            int code = e.getStatusCode();
            if (code == GoogleSignInStatusCodes.SIGN_IN_CANCELLED
                || code == CommonStatusCodes.CANCELED) {
                call.reject("Google sign-in cancelled.", "CANCELLED");
            } else if (code == CommonStatusCodes.DEVELOPER_ERROR) {
                call.reject(
                    "Google Sign-In DEVELOPER_ERROR (10): add this APK's SHA-1 & SHA-256 fingerprint to Firebase Console for com.islamramadan.fareedhussein.",
                    "DEVELOPER_ERROR"
                );
            } else if (code == CommonStatusCodes.NETWORK_ERROR) {
                call.reject("Network error during Google sign-in.", "NETWORK_ERROR");
            } else if (code == GoogleSignInStatusCodes.SIGN_IN_CURRENTLY_IN_PROGRESS) {
                call.reject("Google sign-in is already in progress.", "IN_PROGRESS");
            } else {
                call.reject(
                    "Google sign-in failed (status " + code + ").",
                    "SIGN_IN_FAILED"
                );
            }
        } catch (Exception e) {
            call.reject("Unexpected Google sign-in error: " + e.getMessage(), "SIGN_IN_FAILED");
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve();
            return;
        }
        String webClientId = resolveWebClientId(call, activity);
        GoogleSignInClient client = buildClient(activity, webClientId);
        client.signOut().addOnCompleteListener(activity, task -> call.resolve());
    }
}
