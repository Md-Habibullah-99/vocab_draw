package com.vocabularydrawer.myapp;

import android.accounts.Account;
import android.app.Activity;
import android.os.Build;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/**
 * Gets Google access tokens for the app's private Drive folder.
 *
 * Google identifies the app by its package name and signing key (an
 * "Android" OAuth client in Google Cloud), so there is no client id or
 * secret here. Play services stores and renews the sign-in; this app
 * only ever holds short-lived tokens, in memory.
 *
 * Error codes are the ones utils/driveAuth.js knows.
 */
@CapacitorPlugin(name = "DriveAuth")
public class DriveAuthPlugin extends Plugin {

    private static final String SCOPE = "https://www.googleapis.com/auth/drive.appdata";

    private ActivityResultLauncher<IntentSenderRequest> consentLauncher;
    private PluginCall consentCall;

    @Override
    public void load() {
        consentLauncher = getBridge().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            this::onConsentResult
        );
    }

    /**
     * account: email to use, or empty for "let the learner choose".
     * interactive: whether Google's sign-in screen may be shown.
     */
    @PluginMethod
    public void getToken(PluginCall call) {
        String account = call.getString("account", "");
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", false));

        AuthorizationRequest.Builder request = AuthorizationRequest.builder().setRequestedScopes(
            Collections.singletonList(new Scope(SCOPE))
        );
        if (account != null && !account.isEmpty()) {
            request.setAccount(new Account(account, "com.google"));
        } else {
            request.setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT);
        }

        Identity.getAuthorizationClient(getActivity())
            .authorize(request.build())
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) {
                    resolveToken(call, result);
                } else if (!interactive) {
                    call.reject("Sign-in needed", "signin");
                } else {
                    showConsent(call, result);
                }
            })
            .addOnFailureListener(e -> rejectWith(call, e));
    }

    /** Drops a token Google no longer accepts, so the next one is new. */
    @PluginMethod
    public void clearToken(PluginCall call) {
        Identity.getAuthorizationClient(getActivity())
            .clearToken(ClearTokenRequest.builder().setToken(call.getString("token", "")).build())
            .addOnCompleteListener(task -> call.resolve());
    }

    @PluginMethod
    public void getDeviceName(PluginCall call) {
        call.resolve(new JSObject().put("name", Build.MODEL));
    }

    private void showConsent(PluginCall call, AuthorizationResult result) {
        if (consentCall != null) consentCall.reject("Replaced by a newer request", "cancelled");
        consentCall = call;
        try {
            consentLauncher.launch(new IntentSenderRequest.Builder(result.getPendingIntent().getIntentSender()).build());
        } catch (RuntimeException e) {
            consentCall = null;
            rejectWith(call, e);
        }
    }

    private void onConsentResult(ActivityResult activityResult) {
        PluginCall call = consentCall;
        consentCall = null;
        if (call == null) return;
        // A cancelled result can still carry the reason, such as a setup error.
        if (activityResult.getData() == null) {
            call.reject("Cancelled", "cancelled");
            return;
        }
        try {
            resolveToken(
                call,
                Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(activityResult.getData())
            );
        } catch (ApiException e) {
            boolean unexplained = activityResult.getResultCode() == Activity.RESULT_CANCELED
                && e.getStatusCode() == CommonStatusCodes.INTERNAL_ERROR
                && !isSetupError(e);
            if (unexplained) call.reject("Cancelled", "cancelled");
            else rejectWith(call, e);
        }
    }

    private void resolveToken(PluginCall call, AuthorizationResult result) {
        // Google's consent screen lets people leave the Drive box unticked.
        if (result.getAccessToken() == null || !result.getGrantedScopes().contains(SCOPE)) {
            call.reject("Drive access was not granted", "denied");
            return;
        }
        call.resolve(new JSObject().put("token", result.getAccessToken()));
    }

    private void rejectWith(PluginCall call, Exception e) {
        String code = "other";
        if (e instanceof ApiException) {
            switch (((ApiException) e).getStatusCode()) {
                case CommonStatusCodes.CANCELED:
                    code = "cancelled";
                    break;
                case CommonStatusCodes.NETWORK_ERROR:
                case CommonStatusCodes.TIMEOUT:
                    code = "network";
                    break;
                case CommonStatusCodes.SIGN_IN_REQUIRED:
                case CommonStatusCodes.INVALID_ACCOUNT:
                    code = "signin";
                    break;
                case CommonStatusCodes.API_NOT_CONNECTED:
                    code = "noplay";
                    break;
                default:
                    break;
            }
        }
        if (isSetupError(e)) code = "setup";
        call.reject(e.getMessage() == null ? "Google sign-in failed" : e.getMessage(), code, e);
    }

    /** The package name + signing key pair isn't registered in Google Cloud. */
    private static boolean isSetupError(Exception e) {
        if (e instanceof ApiException && ((ApiException) e).getStatusCode() == CommonStatusCodes.DEVELOPER_ERROR) return true;
        String message = e.getMessage();
        return message != null && (message.contains("Developer console") || message.contains("UNREGISTERED_ON_API_CONSOLE"));
    }
}
