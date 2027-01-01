package com.legeros.app;

import androidx.core.content.ContextCompat;
import android.content.IntentFilter;
import android.content.BroadcastReceiver;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Veril Native Bank Notification Listener
 * Automatically intercepts incoming payment notifications from banking apps (MB WAY, Santander, Revolut, etc.)
 * and posts them directly to the Veril transaction ingestion engine.
 * Includes instant local notification (0ms latency), persistent offline retry queuing, and atomic deduplication.
 */
public class LegerBankNotificationListenerService extends NotificationListenerService {

    private static final String TAG = "VERIL_BANK_SYNC";

    public static LegerBankNotificationListenerService instance = null;
    private static final AtomicBoolean isDraining = new AtomicBoolean(false);
    private static final Object QUEUE_LOCK = new Object();
    private static final ExecutorService backgroundExecutor = Executors.newFixedThreadPool(4);

    // Dynamic package heuristic patterns (Global Banking, Payments, FinTech & Digital Wallets)
    private static final String[] BANK_PACKAGE_HEURISTICS = {
        "mbway", "santander", "revolut", "bcp", "cgd", "activobank", "novobanco", "bancoctt",
        "bpi", "bankinter", "montepio", "moey", "creditoagricola", "eurobic", "abanca",
        "universo", "wizink", "cofidis", "bbva", "caixabank", "imagin", "sabadell", "openbank",
        "number26", "n26", "transferwise", "wise", "monzo", "starling", "curve", "paypal",
        "wallet", "google.pay", "chase", "barclays", "hsbc", "lloyds", "natwest", "citibank",
        "bankofamerica", "wellsfargo", "capitalone", "americanexpress", "amex", "nubank", "itau",
        "bradesco", "bancodobrasil", "bancointer", "mercadopago", "bnpparibas", "societegenerale",
        "creditagricole", "deutschebank", "ing", "abnamro", "rabobank", "intesasanpaolo", "unicredit",
        "pkobp", "mbank", "postepay", "bank", "banco", "banque", "banking"
    };

    // Layer 2 Multi-Lingual Anti-Patterns (PT, EN, ES, FR, DE, IT, NL, PL)
    private static final String[] MARKETING_AND_REWARD_PATTERNS = {
        // Loans & Credit Offers
        "crédito pessoal", "credito pessoal", "pré-aprovado", "pre-aprovado", "peça já", "peca ja", "ganhe até", "ganhe ate",
        "convide um amigo", "oferta especial", "oferta exclusiva", "campanha", "desconto", "taxa de juro", "taeg", "simule já",
        "limite disponível", "pre-approved", "apply now", "loan offer", "personal loan", "special offer", "exclusive deal",
        "cashback offer", "préstamo", "prestamo preconcedido", "solicita ya", "promoción", "prêt personnel", "offre spéciale",
        "kreditangebot", "sonderangebot", "prestito personale", "persoonlijke lening", "pożyczka gotówkowa",
        
        // Loyalty Points & Gamification
        "pontos", "esfera", "recompensas", "recompensa", "clube santander", "santander plus", "programa de pontos",
        "saldo de pontos", "raspadinha", "roda da sorte", "sorteio", "ganhe prémios", "cupão", "cupao", "cupom", "voucher",
        "reward points", "loyalty points", "bonus points", "redeem points", "scratch card", "spin the wheel", "win prizes",
        "canjea tus pontos", "puntos acumulados", "points de fidélité", "treuepunkte", "punti fedeltà", "punkty lojalnościowe",
        
        // Security Codes & OTPs
        "código de validação", "código de segurança", "código de autorização", "codigo de validacao", "codigo de seguranca",
        "código sms", "código de verificação", "verification code", "security code", "auth code", "one-time password", "otp",
        "code de sécurité", "sicherheitscode", "bestätigungscode", "codice di sicurezza", "kod weryfikacyjny",
        
        // Surveys & Informational Alerts
        "avalie a app", "pesquisa de satisfação", "pesquisa de satisfacao", "atualize a app", "aviso de privacidade",
        "termos e condições", "saldo contabilístico", "extrato disponível", "extrato disponivel", "fatura disponível",
        "rate our app", "satisfaction survey", "statement is ready", "e-statement", "extracto disponible", "relevé disponible",
        "kontoauszug verfügbar", "estratto conto", "wyciąg jest gotowy"
    };

    private static final String PREFS_NAME = "leger_bank_sync_prefs";
    private static final String KEY_PACKAGES = "selected_bank_packages";
    private static final String KEY_USER_ID = "user_id";
    private static final String KEY_RETRY_QUEUE = "pending_notification_dispatches";
    private static final String KEY_PROCESSED_HASHES = "processed_notification_hashes";

    private static String md5(String s) {
        try {
            MessageDigest digest = MessageDigest.getInstance("MD5");
            byte[] bytes = digest.digest(s.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : bytes) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(s.hashCode());
        }
    }

    private static final Pattern NOT_PAID = Pattern.compile("recusad|rejeitad|declin|insuficiente|insufficient|falhou|failed|cancelad|anulad|pediu|pedido de|request|agendad|scheduled|\\b(?:autorize|autoriza|aprove|aprova|confirme|confirma|approve|confirm)\\b", Pattern.CASE_INSENSITIVE);

    private static Double extractAmountLocally(String text) {
        if (text == null || text.isEmpty()) return null;
        try {
            // Nothing was paid: refused, asked for, or still to happen
            if (NOT_PAID.matcher(text).find()) return null;
            // Only a number with its currency beside it: "1.250,99 €", "EUR 8,90", "€12". Card numbers and times are not money
            String number = "([0-9]{1,3}(?:[ .,][0-9]{3})+(?:[.,][0-9]{1,2})?|[0-9]+(?:[.,][0-9]{1,2})?)";
            Matcher matcher = Pattern.compile("(?:[€$£]|EUR|USD|GBP)\\s?-?\\s?" + number + "|" + number + "\\s?(?:[€$£]|EUR|USD|GBP)", Pattern.CASE_INSENSITIVE).matcher(text);
            if (matcher.find()) {
                String found = (matcher.group(1) != null ? matcher.group(1) : matcher.group(2)).replace(" ", "");
                Matcher cents = Pattern.compile("[.,]([0-9]{1,2})$").matcher(found);
                boolean hasCents = cents.find();
                String whole = (hasCents ? found.substring(0, cents.start()) : found).replaceAll("[.,]", "");
                return Double.parseDouble(hasCents ? whole + "." + cents.group(1) : whole);
            }
        } catch (Exception ignored) {}
        return null;
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        instance = this;
        Log.d(TAG, "Veril Bank Notification Listener Connected.");
        drainRetryQueue();
        watchScreen();
    }

    @Override
    public void onListenerDisconnected() {
        super.onListenerDisconnected();
        stopWatchingScreen();
        if (instance == this) {
            instance = null;
        }
        Log.d(TAG, "Veril Bank Notification Listener Disconnected.");
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        stopWatchingScreen();
        if (instance == this) {
            instance = null;
        }
    }

    /** This service is always running, so it refreshes the widgets as the phone is unlocked. */
    private BroadcastReceiver screenReceiver;

    private void watchScreen() {
        if (screenReceiver != null) return;
        screenReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                Log.d(TAG, "Phone unlocked, refreshing widgets.");
                VerilWidgets.refresh(context, 60000, null);
            }
        };
        // Exported on purpose: SystemUI sends this, not the system user, so a private receiver
        // never hears it. Only the system may send this action, so nothing else can reach it.
        ContextCompat.registerReceiver(this, screenReceiver, new IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_EXPORTED);
    }

    private void stopWatchingScreen() {
        if (screenReceiver == null) return;
        unregisterReceiver(screenReceiver);
        screenReceiver = null;
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        processNotification(sbn, false);
    }

    public boolean processNotification(StatusBarNotification sbn, boolean isRescan) {
        if (sbn == null || sbn.getNotification() == null) return false;

        String packageName = sbn.getPackageName();
        if (packageName == null) return false;

        // Hard block self app notifications (never intercept Veril's own notifications)
        if (packageName.equals("com.legeros.app") || packageName.equals(getPackageName())) {
            return false;
        }

        // Hard block: NEVER process messaging, chat, social media, or system apps
        String lowerPkg = packageName.toLowerCase();
        if (lowerPkg.contains("telegram") || lowerPkg.contains("whatsapp") || lowerPkg.contains("discord") ||
            lowerPkg.contains("signal") || lowerPkg.contains("viber") || lowerPkg.contains("messenger") ||
            lowerPkg.contains("instagram") || lowerPkg.contains("twitter") || lowerPkg.contains("reddit") ||
            lowerPkg.contains("android.systemui") || lowerPkg.contains("android.providers") ||
            lowerPkg.contains("legeros")) {
            return false;
        }

        // Strictly enforce user's selected bank apps from SharedPreferences
        Set<String> userSelectedPackages = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getStringSet(KEY_PACKAGES, null);

        boolean isPermittedApp;
        if (userSelectedPackages != null && !userSelectedPackages.isEmpty()) {
            isPermittedApp = userSelectedPackages.contains(packageName);
        } else {
            // Dynamic package matching across global banking heuristics
            // Strict opt-in (Google Play compliance): never intercept notifications unless the user explicitly selected banking apps
            isPermittedApp = false;
        }

        if (!isPermittedApp) {
            return false;
        }

        // Extract title and text
        Bundle extras = sbn.getNotification().extras;
        String title = extras != null ? extras.getString(Notification.EXTRA_TITLE, "") : "";
        CharSequence textChar = extras != null ? extras.getCharSequence(Notification.EXTRA_TEXT) : "";
        String text = textChar != null ? textChar.toString() : "";

        if (title.isEmpty() && text.isEmpty()) {
            return false;
        }

        String combinedLower = (title + " " + text).toLowerCase();

        // Layer 2: Fast multi-lingual rejection of marketing, rewards, loans, scratchcards, and OTP codes
        for (String pattern : MARKETING_AND_REWARD_PATTERNS) {
            if (combinedLower.contains(pattern)) {
                Log.d(TAG, "Locally filtered non-transaction alert [" + pattern + "]: " + title + " - " + text);
                return false;
            }
        }

        // Compute deterministic deduplication hash & idempotency key (2-minute window prevents duplicate broadcasts while allowing repeat purchases)
        long postTime = sbn.getPostTime();
        if (postTime <= 0) postTime = System.currentTimeMillis();
        String contentSig = md5(packageName + "::" + title.trim() + "::" + text.trim());
        long timeSlot = postTime / (2 * 60 * 1000); // 2-minute bucket
        String idempotencyKey = "sbn_" + packageName + "_" + timeSlot + "_" + contentSig;

        if (isProcessedHash(idempotencyKey)) {
            Log.d(TAG, "Notification already processed previously within 2m window: " + idempotencyKey);
            return false;
        }

        markHashProcessed(idempotencyKey);

        Log.d(TAG, "Bank Notification Captured (" + (isRescan ? "Rescan" : "Live") + ") from: " + packageName + " | Title: " + title + " | Text: " + text);

        // INSTANT 0MS NATIVE NOTIFICATION on live intercept (Zero reliance on network socket state)
        if (!isRescan) {
            Double localAmt = extractAmountLocally(title + " " + text);
            if (localAmt != null && localAmt > 0) {
                boolean isInflow = combinedLower.contains("recebeu") || combinedLower.contains("recebida") || 
                                   combinedLower.contains("crédito(entrada)") || combinedLower.contains("received") || 
                                   combinedLower.contains("transferência recebida") || combinedLower.contains("reembolso") ||
                                   combinedLower.contains("salary") || combinedLower.contains("vencimento");
                String formattedAmt = String.format("%.2f", localAmt);
                String displayTitle = (isInflow ? "Entrada registada" : "Compra com cartão") + " · " + (isInflow ? "+" : "-") + "€" + formattedAmt;
                String displayMsg = isInflow ? "Entrada recebida · toca para dizer de quem é." : "Toca para dizer a loja e a categoria.";
                showNativeNotificationStatic(this, displayTitle, displayMsg, idempotencyKey);
            }
        }

        // Dispatch transaction to Veril Webhook asynchronously
        dispatchToVeril(packageName, title, text, postTime, idempotencyKey);
        return true;
    }

    private boolean isProcessedHash(String hash) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        Set<String> processed = prefs.getStringSet(KEY_PROCESSED_HASHES, null);
        return processed != null && processed.contains(hash);
    }

    private synchronized void markHashProcessed(String hash) {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        Set<String> existing = prefs.getStringSet(KEY_PROCESSED_HASHES, new HashSet<>());
        Set<String> processed = new HashSet<>(existing);
        processed.add(hash);
        if (processed.size() > 500) {
            // Retain recent items instead of completely wiping cache
            Set<String> trimmed = new HashSet<>();
            int count = 0;
            for (String item : processed) {
                trimmed.add(item);
                count++;
                if (count >= 250) break;
            }
            trimmed.add(hash);
            processed = trimmed;
        }
        prefs.edit().putStringSet(KEY_PROCESSED_HASHES, processed).commit();
    }

    private void dispatchToVeril(String packageName, String title, String text, long postTime, String idempotencyKey) {
        backgroundExecutor.execute(() -> {
            boolean success = sendPayloadToServer(this, packageName, title, text, postTime, idempotencyKey, false);
            if (!success) {
                enqueueFailedDispatch(this, packageName, title, text, postTime, idempotencyKey);
            }
        });
    }

    private static void enqueueFailedDispatch(Context context, String packageName, String title, String text, long postTime, String idempotencyKey) {
        synchronized (QUEUE_LOCK) {
            try {
                SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                String rawQueue = prefs.getString(KEY_RETRY_QUEUE, "[]");
                JSONArray queue = new JSONArray(rawQueue);

                JSONObject item = new JSONObject();
                item.put("packageName", packageName);
                item.put("title", title);
                item.put("text", text);
                item.put("timestamp", postTime);
                item.put("idempotencyKey", idempotencyKey);

                queue.put(item);
                if (queue.length() > 25) {
                    JSONArray capped = new JSONArray();
                    for (int i = queue.length() - 25; i < queue.length(); i++) {
                        capped.put(queue.get(i));
                    }
                    queue = capped;
                }

                prefs.edit().putString(KEY_RETRY_QUEUE, queue.toString()).apply();
                Log.d(TAG, "Enqueued failed notification dispatch for retry. Queue length: " + queue.length());
            } catch (Exception e) {
                Log.e(TAG, "Failed to enqueue retry payload: " + e.getMessage());
            }
        }
    }

    public static void drainRetryQueueStatic(Context context) {
        if (!isDraining.compareAndSet(false, true)) {
            Log.d(TAG, "Queue drain already in progress, skipping duplicate execution.");
            return;
        }

        backgroundExecutor.execute(() -> {
            try {
                JSONArray itemsToProcess;
                synchronized (QUEUE_LOCK) {
                    SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                    String rawQueue = prefs.getString(KEY_RETRY_QUEUE, "[]");
                    itemsToProcess = new JSONArray(rawQueue);
                    if (itemsToProcess.length() == 0) {
                        return;
                    }
                    // Temporarily clear the queue while processing
                    prefs.edit().putString(KEY_RETRY_QUEUE, "[]").apply();
                }

                JSONArray stillFailed = new JSONArray();
                for (int i = 0; i < itemsToProcess.length(); i++) {
                    JSONObject item = itemsToProcess.getJSONObject(i);
                    String pkg = item.optString("packageName");
                    String title = item.optString("title");
                    String text = item.optString("text");
                    long ts = item.optLong("timestamp", System.currentTimeMillis());
                    String idKey = item.optString("idempotencyKey", "");

                    boolean sent = sendPayloadToServer(context, pkg, title, text, ts, idKey, true);
                    if (!sent) {
                        stillFailed.put(item);
                    }
                }

                if (stillFailed.length() > 0) {
                    synchronized (QUEUE_LOCK) {
                        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
                        String currentRaw = prefs.getString(KEY_RETRY_QUEUE, "[]");
                        JSONArray currentQueue = new JSONArray(currentRaw);
                        for (int i = 0; i < stillFailed.length(); i++) {
                            currentQueue.put(stillFailed.get(i));
                        }
                        prefs.edit().putString(KEY_RETRY_QUEUE, currentQueue.toString()).apply();
                        Log.d(TAG, "Re-queued " + stillFailed.length() + " failed retry items.");
                    }
                }
            } catch (Exception e) {
                Log.e(TAG, "Error draining retry queue: " + e.getMessage());
            } finally {
                isDraining.set(false);
            }
        });
    }

    public void drainRetryQueue() {
        drainRetryQueueStatic(this);
    }

    public int syncActiveNotifications() {
        try {
            StatusBarNotification[] activeSbns = getActiveNotifications();
            int processed = 0;
            if (activeSbns != null) {
                for (StatusBarNotification sbn : activeSbns) {
                    if (sbn == null) continue;
                    if (processNotification(sbn, true)) {
                        processed++;
                    }
                }
            }
            drainRetryQueue();
            return processed;
        } catch (Exception e) {
            Log.e(TAG, "Error in syncActiveNotifications: " + e.getMessage());
            drainRetryQueue();
            return 0;
        }
    }

    private static boolean sendPayloadToServer(Context context, String packageName, String title, String text, long postTime, String idempotencyKey, boolean isRetry) {
        HttpURLConnection conn = null;
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            String savedUserId = prefs.getString(KEY_USER_ID, "");
            String savedBaseUrl = LegerUrls.syncBaseUrl(prefs);

            String endpoint = savedBaseUrl + "/api/transactions/device-push";
            if (savedUserId != null && !savedUserId.isEmpty()) {
                endpoint += "?userId=" + savedUserId;
            }

            URL url = new URL(endpoint);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type", "application/json; utf-8");
            conn.setRequestProperty("Accept", "application/json");
            conn.setDoOutput(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);

            JSONObject payload = new JSONObject();
            payload.put("appName", packageName);
            payload.put("title", title);
            payload.put("text", text);
            payload.put("raw_text", title + " - " + text);
            payload.put("idempotency_key", idempotencyKey);
            payload.put("is_retry", isRetry);
            if (savedUserId != null && !savedUserId.isEmpty()) {
                payload.put("userId", savedUserId);
            }
            payload.put("timestamp", postTime > 0 ? postTime : System.currentTimeMillis());
            payload.put("source", "native_android_listener");

            byte[] input = payload.toString().getBytes(StandardCharsets.UTF_8);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(input, 0, input.length);
            }

            int responseCode = conn.getResponseCode();
            Log.d(TAG, "Dispatched bank notification to Veril (retry=" + isRetry + "): HTTP " + responseCode);

            if (responseCode >= 200 && responseCode < 300) {
                // A new purchase changes the numbers on the home screen
                VerilWidgets.refresh(context, 0, null);
                try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    StringBuilder responseSb = new StringBuilder();
                    String line;
                    while ((line = br.readLine()) != null) {
                        responseSb.append(line.trim());
                    }

                    JSONObject resJson = new JSONObject(responseSb.toString());

                    // If server ignored or deduplicated the notification, exit cleanly with zero extra notifications
                    if (resJson.optBoolean("ignored", false) || resJson.optBoolean("deduplicated", false)) {
                        Log.d(TAG, "Notification was ignored/deduplicated by server: " + resJson.optString("message"));
                        return true;
                    }

                    // For retried queue dispatches, do not trigger a second notification
                    if (isRetry) {
                        Log.d(TAG, "Offline retry successfully persisted to server without duplicate notification.");
                        return true;
                    }

                    if (!resJson.has("transaction") || resJson.isNull("transaction")) {
                        Log.d(TAG, "No transaction recorded in response, skipping notification.");
                        return true;
                    }

                    JSONObject txObj = resJson.getJSONObject("transaction");
                    String merchant = txObj.optString("merchant", "").trim();
                    double amount = txObj.optDouble("amount", 0.0);
                    String txId = String.valueOf(txObj.opt("id"));
                    String formattedAmt = String.format("%.2f", Math.abs(amount));

                    boolean isInflow = amount > 0;
                    String displayTitle;
                    String displayMsg;

                    if (merchant.isEmpty() || merchant.equalsIgnoreCase("UNKNOWN MERCHANT") || merchant.startsWith("Compra") || merchant.startsWith("Transaction via")) {
                        displayTitle = (isInflow ? "Entrada registada" : "Compra com cartão") + " · " + (isInflow ? "+" : "-") + "€" + formattedAmt;
                        displayMsg = isInflow ? "Entrada recebida · toca para dizer de quem é." : "Toca para dizer a loja e a categoria.";
                    } else {
                        displayTitle = merchant + " · " + (isInflow ? "+" : "-") + "€" + formattedAmt;
                        displayMsg = isInflow ? "Entrada registada na Veril · toca para ver." : "Movimento registado na Veril · toca para ver.";
                    }

                    // What is left after this payment, when the server can tell
                    if (!isInflow && !resJson.isNull("capture_message")) {
                        displayMsg = resJson.optString("capture_message", displayMsg);
                    }

                    showNativeNotificationStatic(context, displayTitle, displayMsg, idempotencyKey, txId);
                }
                return true;
            } else {
                Log.e(TAG, "Server returned HTTP " + responseCode);
                return false;
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed to dispatch bank notification to Veril: " + e.getMessage());
            return false;
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static void showNativeNotificationStatic(Context context, String displayTitle, String displayMsg, String idempotencyKey) {
        showNativeNotificationStatic(context, displayTitle, displayMsg, idempotencyKey, null);
    }

    private static void showNativeNotificationStatic(Context context, String displayTitle, String displayMsg, String idempotencyKey, String txId) {
        try {
            NotificationManager notificationManager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) return;

            String channelId = "leger_os_transactions";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    channelId,
                    "Movimentos da Veril",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Real-time transaction capture alerts");
                notificationManager.createNotificationChannel(channel);
            }

            Intent intent = new Intent(context, MainActivity.class);
            String targetId = (txId != null && !txId.isEmpty()) ? txId : idempotencyKey;
            if (targetId != null && !targetId.isEmpty()) {
                intent.putExtra("resolveTxId", targetId);
                intent.setData(LegerUrls.page("/resolve/" + targetId));
            }
            intent.setAction(Intent.ACTION_VIEW);
            intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

            // Deterministic notification ID derived from idempotencyKey so updates replace in-place
            int notifId = 8000;
            if (idempotencyKey != null && !idempotencyKey.isEmpty()) {
                notifId = 8000 + Math.abs(idempotencyKey.hashCode() % 1000000);
            } else if (txId != null && !txId.isEmpty()) {
                notifId = 8000 + Math.abs(txId.hashCode() % 1000000);
            }

            PendingIntent pendingIntent = PendingIntent.getActivity(
                context,
                notifId,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(android.R.drawable.stat_notify_more)
                .setContentTitle(displayTitle)
                .setContentText(displayMsg)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent);

            notificationManager.notify(notifId, builder.build());
        } catch (Exception e) {
            Log.e(TAG, "Failed to show native notification: " + e.getMessage());
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        // No-op
    }
}
