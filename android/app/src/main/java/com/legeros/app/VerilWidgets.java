package com.legeros.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.util.Log;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Keeps the home screen widgets up to date without the app being open:
 * they ask the server themselves, signed with the device token.
 */
final class VerilWidgets {
    private static final String TAG = "VerilWidgets";
    private static final String PREFS = "leger_widget_prefs";
    private static final String SYNC_PREFS = "leger_bank_sync_prefs";
    private static final String KEY_SUMMARY = "summary";
    private static final String KEY_ASKED_AT = "asked_at";
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    static final Class<?>[] PROVIDERS = {
        LegerBurnWidgetProvider.class,
        LegerMainGraphMediumWidget.class,
        LegerPortfolioGraphMediumWidget.class
    };

    private VerilWidgets() {}

    static boolean signedIn(Context context) {
        return !context.getSharedPreferences(SYNC_PREFS, Context.MODE_PRIVATE).getString("user_id", "").isEmpty();
    }

    /** The last answer from the server, or null. */
    static String summary(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_SUMMARY, null);
    }

    static boolean placed(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (Class<?> provider : PROVIDERS) {
            if (manager.getAppWidgetIds(new ComponentName(context, provider)).length > 0) return true;
        }
        return false;
    }

    static void renderAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        for (Class<?> provider : PROVIDERS) {
            for (int id : manager.getAppWidgetIds(new ComponentName(context, provider))) {
                VerilWidgetProvider.render(context, manager, id, provider);
            }
        }
    }

    /** Fetches fresh numbers and redraws. Skipped when the last request is younger than minAgeMs. */
    static void refresh(Context context, long minAgeMs, Runnable done) {
        Context app = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            try {
                SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
                long now = System.currentTimeMillis();
                if (placed(app) && now - prefs.getLong(KEY_ASKED_AT, 0) >= minAgeMs) {
                    String body = fetch(app);
                    if (body != null) {
                        prefs.edit().putString(KEY_SUMMARY, body).putLong(KEY_ASKED_AT, now).apply();
                    }
                }
                renderAll(app);
            } catch (Exception e) {
                Log.w(TAG, "Widget refresh failed: " + e.getMessage());
            } finally {
                if (done != null) done.run();
            }
        });
    }

    /** On sign-out: nothing of the previous account stays on the home screen. */
    static void clear(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        context.getSharedPreferences(SYNC_PREFS, Context.MODE_PRIVATE).edit()
            .remove("user_id").remove("base_url").apply();
        renderAll(context);
    }

    private static String fetch(Context context) throws Exception {
        SharedPreferences sync = context.getSharedPreferences(SYNC_PREFS, Context.MODE_PRIVATE);
        String userId = sync.getString("user_id", "");
        if (userId.isEmpty()) return null;

        HttpURLConnection conn = (HttpURLConnection) new URL(LegerUrls.syncBaseUrl(sync) + "/api/widget?userId=" + userId).openConnection();
        try {
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("Accept", "application/json");
            if (conn.getResponseCode() != 200) {
                Log.w(TAG, "Widget data: HTTP " + conn.getResponseCode());
                return null;
            }
            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
            }
            return body.toString();
        } finally {
            conn.disconnect();
        }
    }
}
