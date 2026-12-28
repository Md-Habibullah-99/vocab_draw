package com.vocabularydrawer.myapp;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Paints the areas behind the status and navigation bars in the app's own
 * color, so they blend in with the page in both themes.
 */
@CapacitorPlugin(name = "BarColor")
public class BarColorPlugin extends Plugin {

    private Integer color;
    private boolean darkIcons;

    @PluginMethod
    public void set(PluginCall call) {
        try {
            color = Color.parseColor(call.getString("color", ""));
        } catch (IllegalArgumentException e) {
            call.reject("Invalid color");
            return;
        }
        darkIcons = Boolean.TRUE.equals(call.getBoolean("darkIcons", false));
        getBridge().executeOnMainThread(() -> {
            apply();
            call.resolve();
        });
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        // Capacitor's SystemBars resets the background here; go after it.
        getBridge().getWebView().post(this::apply);
    }

    @SuppressWarnings("deprecation") // No effect on Android 15+, where the background shows through.
    private void apply() {
        if (color == null) return;
        Window window = getActivity().getWindow();
        window.getDecorView().setBackgroundColor(color);
        window.setStatusBarColor(iconSafe(Build.VERSION_CODES.M));
        window.setNavigationBarColor(iconSafe(Build.VERSION_CODES.O));
        getBridge().getWebView().setBackgroundColor(color);
    }

    /** Before dark icons existed, white icons need a dark bar in the light theme. */
    private int iconSafe(int darkIconsSince) {
        return darkIcons && Build.VERSION.SDK_INT < darkIconsSince ? Color.BLACK : color;
    }
}
