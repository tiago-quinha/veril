package com.legeros.app;

import android.content.SharedPreferences;
import android.net.Uri;

/** Single source for the web address. BuildConfig.BASE_URL comes from server.url in capacitor.config.ts. */
final class LegerUrls {
    private static final String KEY_BASE_URL = "base_url";

    private LegerUrls() {}

    static Uri page(String path) {
        return Uri.parse(BuildConfig.BASE_URL + path);
    }

    /** Saved sync address, ignoring retired hosts that older installs may still have stored. */
    static String syncBaseUrl(SharedPreferences prefs) {
        return resolve(prefs.getString(KEY_BASE_URL, null), BuildConfig.BASE_URL);
    }

    static String resolve(String saved, String current) {
        if (saved == null || saved.isEmpty()
                || saved.startsWith("https://getveril.vercel.app")
                || saved.startsWith("https://leger-os.vercel.app")) {
            return current;
        }
        return saved;
    }
}
