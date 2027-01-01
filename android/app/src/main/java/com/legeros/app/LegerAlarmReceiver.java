package com.legeros.app;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class LegerAlarmReceiver extends BroadcastReceiver {
    private static final String TAG = "VERIL_ALARM_RECEIVER";
    private static final String PREFS_NAME = "leger_bank_sync_prefs";
    private static final String KEY_USER_ID = "user_id";

    private static final int MAX_RECURSION_DEPTH = 3;

    @Override
    public void onReceive(Context context, Intent intent) {
        String actionType = intent.getStringExtra("action_type");
        if (actionType == null) actionType = "morning_outlook";

        Log.d(TAG, "Alarm triggered for action: " + actionType);

        final String finalAction = actionType;
        final PendingResult pendingResult = goAsync();

        new Thread(() -> {
            try {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
                String savedUserId = prefs.getString(KEY_USER_ID, "");
                String savedBaseUrl = LegerUrls.syncBaseUrl(prefs);

                if ("morning_outlook".equals(finalAction)) {
                    // Reschedule for tomorrow
                    LegerScheduler.scheduleAlarm(context, 8, 30, LegerScheduler.REQ_CODE_MORNING, "morning_outlook");
                    fetchAndShowMorningBriefRecursive(context, savedBaseUrl, savedUserId, 1, MAX_RECURSION_DEPTH);
                } else if ("midday_pulse".equals(finalAction)) {
                    // Reschedule for tomorrow
                    LegerScheduler.scheduleAlarm(context, 14, 30, LegerScheduler.REQ_CODE_MIDDAY, "midday_pulse");
                    if (!savedUserId.isEmpty()) fetchAndShowMiddayPulseRecursive(context, savedBaseUrl, savedUserId, 1, MAX_RECURSION_DEPTH);
                } else if ("market_check".equals(finalAction)) {
                    // Reschedule for tomorrow
                    LegerScheduler.scheduleAlarm(context, 17, 30, LegerScheduler.REQ_CODE_MARKET_CHECK, "market_check");
                    fetchAndShowMarketCheckRecursive(context, savedBaseUrl, savedUserId, 1, MAX_RECURSION_DEPTH);
                } else if ("evening_wrap".equals(finalAction)) {
                    // Reschedule for tomorrow
                    LegerScheduler.scheduleAlarm(context, 21, 30, LegerScheduler.REQ_CODE_EVENING, "evening_wrap");
                    if (!savedUserId.isEmpty()) fetchAndShowEveningWrapRecursive(context, savedBaseUrl, savedUserId, 1, MAX_RECURSION_DEPTH);
                }
            } catch (Exception e) {
                Log.e(TAG, "Error processing alarm: " + e.getMessage());
            } finally {
                pendingResult.finish();
            }
        }).start();
    }

    private boolean isMorningPlaceholder(String title, String summary) {
        if (title == null || title.trim().isEmpty() || summary == null || summary.trim().isEmpty()) {
            return true;
        }
        String t = title.toLowerCase().trim();
        String s = summary.toLowerCase().trim();

        // Exact generic title match without day or currency or date details
        if (t.equals("🌅 morning financial outlook") || t.equals("morning financial outlook") || t.equals("morning outlook")) {
            if (!t.contains("day ") && !t.contains("€") && !t.contains("$") && !t.contains("£")) {
                return true;
            }
        }

        // Generic fallback summary phrases
        if (s.contains("safe variable burn active. tap to view today's financial forecast") ||
            s.equals("safe variable burn active") ||
            s.equals("daily morning brief processed")) {
            return true;
        }

        // Complete data must have cycle day or calculated figures
        boolean hasNumbers = s.contains("€") || s.contains("$") || s.contains("£") || s.matches(".*\\d+\\.\\d{2}.*");
        if (!hasNumbers && !t.contains("day ")) {
            return true;
        }

        return false;
    }

    private void fetchAndShowMorningBriefRecursive(Context context, String baseUrl, String userId, int depth, int maxDepth) {
        String title = "🌅 Morning Financial Outlook";
        String body = "Safe variable burn active. Tap to view today's financial forecast.";
        boolean success = false;

        try {
            String endpoint = baseUrl + "/api/notifications/daily-outlook";
            if (userId != null && !userId.isEmpty()) {
                endpoint += "?userId=" + userId + "&source=native_android&attempt=" + depth;
            } else {
                endpoint += "?source=native_android&attempt=" + depth;
            }

            Log.d(TAG, "Fetching dynamic morning brief (attempt " + depth + "/" + maxDepth + "): " + endpoint);

            URL url = new URL(endpoint);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "Veril_Android/1.0");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            if (conn.getResponseCode() == 200) {
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                JSONObject res = new JSONObject(sb.toString());

                String fetchedTitle = res.optString("title", "").trim();
                String fetchedBody = res.optString("summary", "").trim();

                if (!fetchedTitle.isEmpty() && !fetchedBody.isEmpty()) {
                    title = fetchedTitle;
                    body = fetchedBody;
                    success = !isMorningPlaceholder(title, body);
                }
            } else {
                Log.w(TAG, "Server returned HTTP " + conn.getResponseCode() + " on attempt " + depth);
            }
            conn.disconnect();
        } catch (Exception e) {
            Log.e(TAG, "Error fetching morning brief on attempt " + depth + ": " + e.getMessage());
        }

        // If placeholder detected or fetch failed, execute bounded recursion
        if (!success) {
            if (depth < maxDepth) {
                long backoffMs = depth * 1500L;
                Log.w(TAG, "Placeholder or incomplete brief detected on attempt " + depth + "/" + maxDepth + 
                    " [title='" + title + "']. Recursively retrying in " + backoffMs + "ms...");
                try {
                    Thread.sleep(backoffMs);
                } catch (InterruptedException ignored) {}
                fetchAndShowMorningBriefRecursive(context, baseUrl, userId, depth + 1, maxDepth);
                return;
            } else {
                Log.w(TAG, "Recursion limit (" + maxDepth + ") reached to prevent infinite loop. Constructing complete date-enriched brief.");
                try {
                    java.text.SimpleDateFormat sdf = new java.text.SimpleDateFormat("EEE, d MMM", java.util.Locale.getDefault());
                    String fullDate = sdf.format(new java.util.Date());
                    title = "🌅 Morning Outlook · " + fullDate;
                    body = "Daily cycle tracking active · Tap to view today's financial forecast.";
                } catch (Exception dateEx) {
                    title = "🌅 Morning Outlook";
                }
            }
        }

        showSystemNotification(context, 101, title, body, "/");
    }

    private boolean isEveningPlaceholder(String title, String summary) {
        if (title == null || title.trim().isEmpty() || summary == null || summary.trim().isEmpty()) {
            return true;
        }
        String t = title.toLowerCase().trim();
        String s = summary.toLowerCase().trim();

        if (t.equals("📈 portfolio wrap") || t.equals("portfolio wrap")) {
            if (!t.contains("%") && !t.contains("€") && !t.contains("$") && !t.contains("£")) {
                return true;
            }
        }

        if (s.contains("daily market session closed. tap to view today's portfolio performance") ||
            s.equals("daily market session closed")) {
            return true;
        }

        return false;
    }

    private void fetchAndShowEveningWrapRecursive(Context context, String baseUrl, String userId, int depth, int maxDepth) {
        String title = "📈 Portfolio Wrap";
        String body = "Daily market session closed. Tap to view today's portfolio performance.";
        boolean success = false;

        try {
            String endpoint = baseUrl + "/api/cron/sync-market-data";
            if (userId != null && !userId.isEmpty()) {
                endpoint += "?userId=" + userId + "&source=native_android&attempt=" + depth;
            } else {
                endpoint += "?source=native_android&attempt=" + depth;
            }

            Log.d(TAG, "Fetching dynamic evening wrap (attempt " + depth + "/" + maxDepth + "): " + endpoint);

            URL url = new URL(endpoint);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "Veril_Android/1.0");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            if (conn.getResponseCode() == 200) {
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                JSONObject res = new JSONObject(sb.toString());

                // Nothing invested: a market notification would only be noise
                if (!res.optBoolean("hasPortfolio", true)) {
                    conn.disconnect();
                    return;
                }

                String fetchedTitle = res.optString("wrapTitle", "").trim();
                String fetchedBody = res.optString("wrapSummary", "").trim();

                if (!fetchedTitle.isEmpty() && !fetchedBody.isEmpty()) {
                    title = fetchedTitle;
                    body = fetchedBody;
                    success = !isEveningPlaceholder(title, body);
                }

                // Process high-priority individual asset surges (>= 10%) & breaking market news
                processSurgeAndNewsAlerts(context, res);
            } else {
                Log.w(TAG, "Server returned HTTP " + conn.getResponseCode() + " on attempt " + depth);
            }
            conn.disconnect();
        } catch (Exception e) {
            Log.e(TAG, "Error fetching evening wrap on attempt " + depth + ": " + e.getMessage());
        }

        if (!success) {
            if (depth < maxDepth) {
                long backoffMs = depth * 1500L;
                Log.w(TAG, "Portfolio wrap placeholder detected on attempt " + depth + "/" + maxDepth + 
                    ". Recursively retrying in " + backoffMs + "ms...");
                try {
                    Thread.sleep(backoffMs);
                } catch (InterruptedException ignored) {}
                fetchAndShowEveningWrapRecursive(context, baseUrl, userId, depth + 1, maxDepth);
                return;
            } else {
                Log.w(TAG, "Evening wrap recursion limit reached to prevent infinite loop. Constructing date-calibrated notification.");
                try {
                    java.text.SimpleDateFormat sdf = new java.text.SimpleDateFormat("EEE, d MMM", java.util.Locale.getDefault());
                    String fullDate = sdf.format(new java.util.Date());
                    title = "📈 Portfolio Wrap · " + fullDate;
                    body = "Session closed · Tap to view portfolio performance.";
                } catch (Exception dateEx) {
                    title = "📈 Portfolio Wrap";
                }
            }
        }

        showSystemNotification(context, 102, title, body, "/portfolio");
    }

    private void fetchAndShowMiddayPulseRecursive(Context context, String baseUrl, String userId, int depth, int maxDepth) {
        String title = "📈 Midday Market Pulse";
        String body = "Active market trading session · Tap to view live portfolio quotes.";
        boolean success = false;

        try {
            String endpoint = baseUrl + "/api/cron/sync-market-data?type=midday";
            if (userId != null && !userId.isEmpty()) {
                endpoint += "&userId=" + userId + "&source=native_android&attempt=" + depth;
            } else {
                endpoint += "&source=native_android&attempt=" + depth;
            }

            Log.d(TAG, "Fetching dynamic midday pulse (attempt " + depth + "/" + maxDepth + "): " + endpoint);

            URL url = new URL(endpoint);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "Veril_Android/1.0");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            if (conn.getResponseCode() == 200) {
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                JSONObject res = new JSONObject(sb.toString());

                // Nothing invested: a market notification would only be noise
                if (!res.optBoolean("hasPortfolio", true)) {
                    conn.disconnect();
                    return;
                }

                String fetchedTitle = res.optString("wrapTitle", "").trim();
                String fetchedBody = res.optString("wrapSummary", "").trim();

                if (!fetchedTitle.isEmpty() && !fetchedBody.isEmpty()) {
                    title = fetchedTitle;
                    body = fetchedBody;
                    success = !isEveningPlaceholder(title, body);
                }

                // Process high-priority individual asset surges (>= 10%) & breaking market news
                processSurgeAndNewsAlerts(context, res);
            } else {
                Log.w(TAG, "Server returned HTTP " + conn.getResponseCode() + " on attempt " + depth);
            }
            conn.disconnect();
        } catch (Exception e) {
            Log.e(TAG, "Error fetching midday pulse on attempt " + depth + ": " + e.getMessage());
        }

        if (!success) {
            if (depth < maxDepth) {
                long backoffMs = depth * 1500L;
                Log.w(TAG, "Midday pulse placeholder detected on attempt " + depth + "/" + maxDepth + 
                    ". Recursively retrying in " + backoffMs + "ms...");
                try {
                    Thread.sleep(backoffMs);
                } catch (InterruptedException ignored) {}
                fetchAndShowMiddayPulseRecursive(context, baseUrl, userId, depth + 1, maxDepth);
                return;
            } else {
                Log.w(TAG, "Midday pulse recursion limit reached. Constructing date-calibrated notification.");
                try {
                    java.text.SimpleDateFormat sdf = new java.text.SimpleDateFormat("EEE, d MMM", java.util.Locale.getDefault());
                    String fullDate = sdf.format(new java.util.Date());
                    title = "📈 Midday Pulse · " + fullDate;
                    body = "US & European markets open · Tap to view live portfolio movers.";
                } catch (Exception dateEx) {
                    title = "📈 Midday Pulse";
                }
            }
        }

        showSystemNotification(context, 103, title, body, "/portfolio");
    }

    private void fetchAndShowMarketCheckRecursive(Context context, String baseUrl, String userId, int depth, int maxDepth) {
        try {
            String endpoint = baseUrl + "/api/cron/sync-market-data?type=market_check";
            if (userId != null && !userId.isEmpty()) {
                endpoint += "&userId=" + userId + "&source=native_android&attempt=" + depth;
            } else {
                endpoint += "&source=native_android&attempt=" + depth;
            }

            Log.d(TAG, "Fetching market surge & news check (attempt " + depth + "/" + maxDepth + "): " + endpoint);

            URL url = new URL(endpoint);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "Veril_Android/1.0");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            if (conn.getResponseCode() == 200) {
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                JSONObject res = new JSONObject(sb.toString());

                // Process high-priority individual asset surges (>= 10%) & breaking market news
                processSurgeAndNewsAlerts(context, res);
            }
            conn.disconnect();
        } catch (Exception e) {
            Log.e(TAG, "Error in market check: " + e.getMessage());
        }
    }

    private void processSurgeAndNewsAlerts(Context context, JSONObject res) {
        if (res == null) return;
        try {
            // 1. Process Asset Surge Alerts (Consolidated into 1 clean notification)
            org.json.JSONArray surgeArray = res.optJSONArray("surgeAlerts");
            if (surgeArray != null && surgeArray.length() > 0) {
                if (surgeArray.length() == 1) {
                    JSONObject surgeObj = surgeArray.optJSONObject(0);
                    if (surgeObj != null) {
                        String sTitle = surgeObj.optString("title", "").trim();
                        String sBody = surgeObj.optString("body", "").trim();
                        String sRoute = surgeObj.optString("route", "/portfolio").trim();
                        if (!sTitle.isEmpty() && !sBody.isEmpty()) {
                            showSystemNotification(context, 104, sTitle, sBody, sRoute);
                        }
                    }
                } else {
                    // Consolidate multiple movers into 1 clean summary notification
                    StringBuilder summary = new StringBuilder();
                    for (int i = 0; i < Math.min(surgeArray.length(), 3); i++) {
                        JSONObject s = surgeArray.optJSONObject(i);
                        if (s != null) {
                            String sym = s.optString("symbol", "");
                            double ch = s.optDouble("change24h", 0.0);
                            if (!sym.isEmpty()) {
                                if (summary.length() > 0) summary.append(", ");
                                summary.append(sym).append(" (").append(ch >= 0 ? "+" : "").append(String.format(java.util.Locale.US, "%.1f", ch)).append("%)");
                            }
                        }
                    }
                    String sTitle = "📈 Market Movers · " + surgeArray.length() + " Holdings Active";
                    String sBody = summary.toString() + " · Tap to view portfolio.";
                    showSystemNotification(context, 104, sTitle, sBody, "/portfolio");
                }
            }

            // 2. Process Breaking Market News & Catalyst Alerts (Top breaking catalyst only)
            org.json.JSONArray newsArray = res.optJSONArray("newsAlerts");
            if (newsArray != null && newsArray.length() > 0) {
                JSONObject newsObj = newsArray.optJSONObject(0);
                if (newsObj != null) {
                    String nTitle = newsObj.optString("title", "").trim();
                    String nBody = newsObj.optString("body", "").trim();
                    String nRoute = newsObj.optString("route", "/portfolio").trim();
                    if (!nTitle.isEmpty() && !nBody.isEmpty()) {
                        showSystemNotification(context, 105, nTitle, nBody, nRoute);
                    }
                }
            }
        } catch (Exception e) {
            Log.e(TAG, "Error parsing surge/news alerts: " + e.getMessage());
        }
    }

    private void showSystemNotification(Context context, int notifId, String title, String body, String route) {
        try {
            NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) return;

            String channelId = "leger_os_daily_briefs";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    channelId,
                    "Veril Daily Briefs",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Morning financial outlook and evening market wrap notifications");
                notificationManager.createNotificationChannel(channel);
            }

            Intent intent = new Intent(context, MainActivity.class);
            intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (route != null) {
                intent.putExtra("route", route);
            }

            PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                notifId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.stat_notify_more)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent);

            notificationManager.notify(notifId, builder.build());
        } catch (Exception e) {
            Log.e(TAG, "Failed to display system notification: " + e.getMessage());
        }
    }
}
