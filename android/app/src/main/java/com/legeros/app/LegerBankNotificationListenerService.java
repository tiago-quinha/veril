package com.legeros.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;

/**
 * LEGER_OS Native Bank Notification Listener
 * Automatically intercepts incoming payment notifications from banking apps (MB WAY, Santander, Revolut, etc.)
 * and posts them directly to the LEGER_OS transaction ingestion engine.
 */
public class LegerBankNotificationListenerService extends NotificationListenerService {

    private static final String TAG = "LEGER_OS_BANK_SYNC";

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
        "canjea tus puntos", "puntos acumulados", "points de fidélité", "treuepunkte", "punti fedeltà", "punkty lojalnościowe",
        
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
    private static final String KEY_BASE_URL = "base_url";

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;

        String packageName = sbn.getPackageName();
        if (packageName == null) return;

        // Hard block self app notifications (never intercept LEGER_OS's own notifications)
        if (packageName.equals("com.legeros.app") || packageName.equals(getPackageName())) {
            return;
        }

        // Hard block: NEVER process messaging, chat, social media, or system apps under ANY circumstances
        String lowerPkg = packageName.toLowerCase();
        if (lowerPkg.contains("telegram") || lowerPkg.contains("whatsapp") || lowerPkg.contains("discord") ||
            lowerPkg.contains("signal") || lowerPkg.contains("viber") || lowerPkg.contains("messenger") ||
            lowerPkg.contains("instagram") || lowerPkg.contains("twitter") || lowerPkg.contains("reddit") ||
            lowerPkg.contains("android.systemui") || lowerPkg.contains("android.providers") ||
            lowerPkg.contains("legeros")) {
            return;
        }

        // Strictly enforce user's selected bank apps from SharedPreferences
        Set<String> userSelectedPackages = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getStringSet(KEY_PACKAGES, null);

        boolean isPermittedApp;
        if (userSelectedPackages != null && !userSelectedPackages.isEmpty()) {
            isPermittedApp = userSelectedPackages.contains(packageName);
        } else {
            // Dynamic package matching across global banking heuristics
            boolean matchesHeuristic = false;
            for (String pattern : BANK_PACKAGE_HEURISTICS) {
                if (lowerPkg.contains(pattern)) {
                    matchesHeuristic = true;
                    break;
                }
            }
            isPermittedApp = matchesHeuristic;
        }

        if (!isPermittedApp) {
            return; // Ignore any non-banking application immediately
        }

        // Extract title and text
        Bundle extras = sbn.getNotification().extras;
        String title = extras != null ? extras.getString(Notification.EXTRA_TITLE, "") : "";
        CharSequence textChar = extras != null ? extras.getCharSequence(Notification.EXTRA_TEXT) : "";
        String text = textChar != null ? textChar.toString() : "";

        String combinedLower = (title + " " + text).toLowerCase();

        // Layer 2: Fast multi-lingual rejection of marketing, rewards, loans, scratchcards, and OTP codes
        for (String pattern : MARKETING_AND_REWARD_PATTERNS) {
            if (combinedLower.contains(pattern)) {
                Log.d(TAG, "Locally filtered non-transaction alert [" + pattern + "]: " + title + " - " + text);
                return;
            }
        }

        Log.d(TAG, "Bank Notification Captured from: " + packageName + " | Title: " + title + " | Text: " + text);

        // Dispatch transaction to LEGER_OS Webhook asynchronously
        dispatchToLegerOS(packageName, title, text);
    }

    private void dispatchToLegerOS(String packageName, String title, String text) {
        new Thread(() -> {
            try {
                String savedUserId = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_USER_ID, "");
                String savedBaseUrl = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getString(KEY_BASE_URL, "https://leger-os.vercel.app");

                String endpoint = savedBaseUrl + "/api/transactions/device-push";
                if (savedUserId != null && !savedUserId.isEmpty()) {
                    endpoint += "?userId=" + savedUserId;
                }

                URL url = new URL(endpoint);
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json; utf-8");
                conn.setRequestProperty("Accept", "application/json");
                conn.setDoOutput(true);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);

                JSONObject payload = new JSONObject();
                payload.put("appName", packageName);
                payload.put("title", title);
                payload.put("text", text);
                payload.put("raw_text", title + " - " + text);
                if (savedUserId != null && !savedUserId.isEmpty()) {
                    payload.put("userId", savedUserId);
                }
                payload.put("timestamp", System.currentTimeMillis());
                payload.put("source", "native_android_listener");

                byte[] input = payload.toString().getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(input, 0, input.length);
                }

                int responseCode = conn.getResponseCode();
                Log.d(TAG, "Dispatched bank notification to LEGER_OS: HTTP " + responseCode);

                if (responseCode >= 200 && responseCode < 300) {
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                        StringBuilder responseSb = new StringBuilder();
                        String line;
                        while ((line = br.readLine()) != null) {
                            responseSb.append(line.trim());
                        }

                        JSONObject resJson = new JSONObject(responseSb.toString());

                        // If server ignored the notification (marketing, non-transaction, duplicate), NEVER display notification
                        if (resJson.optBoolean("ignored", false) || resJson.optBoolean("deduplicated", false)) {
                            Log.d(TAG, "Notification was ignored/deduplicated by server: " + resJson.optString("message"));
                            conn.disconnect();
                            return;
                        }

                        if (!resJson.has("transaction") || resJson.isNull("transaction")) {
                            Log.d(TAG, "No transaction recorded in response, skipping notification.");
                            conn.disconnect();
                            return;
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
                            displayTitle = (isInflow ? "Inflow Captured" : "Card Purchase") + " · " + (isInflow ? "+" : "-") + "€" + formattedAmt;
                            displayMsg = isInflow ? "Inflow received · Tap to identify sender & categorize." : "Tap to identify store & categorize.";
                        } else {
                            displayTitle = merchant + " · " + (isInflow ? "+" : "-") + "€" + formattedAmt;
                            displayMsg = isInflow ? "Inflow logged in LEGER_OS · Tap to view." : "Transaction logged in LEGER_OS · Tap to view.";
                        }

                        showNativeNotification(displayTitle, displayMsg, txId);
                    } catch (Exception parseEx) {
                        Log.e(TAG, "Error parsing LEGER_OS response: " + parseEx.getMessage());
                    }
                }

                conn.disconnect();
            } catch (Exception e) {
                Log.e(TAG, "Failed to dispatch bank notification to LEGER_OS: " + e.getMessage());
            }
        }).start();
    }

    private void showNativeNotification(String displayTitle, String displayMsg, String txId) {
        try {
            NotificationManager notificationManager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (notificationManager == null) return;

            String channelId = "leger_os_transactions";
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                NotificationChannel channel = new NotificationChannel(
                    channelId,
                    "LEGER_OS Transactions",
                    NotificationManager.IMPORTANCE_HIGH
                );
                channel.setDescription("Real-time transaction capture alerts");
                notificationManager.createNotificationChannel(channel);
            }

            Intent intent = new Intent(this, MainActivity.class);
            if (txId != null && !txId.isEmpty()) {
                intent.putExtra("resolveTxId", txId);
                intent.setData(Uri.parse("https://leger-os.vercel.app/resolve/" + txId));
            }
            intent.setAction(Intent.ACTION_VIEW);
            intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

            PendingIntent pendingIntent = PendingIntent.getActivity(
                this,
                (int) System.currentTimeMillis(),
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
                .setSmallIcon(android.R.drawable.stat_notify_more)
                .setContentTitle(displayTitle)
                .setContentText(displayMsg)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pendingIntent);

            notificationManager.notify((int) (System.currentTimeMillis() % 100000), builder.build());
        } catch (Exception e) {
            Log.e(TAG, "Failed to show native notification: " + e.getMessage());
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        // No-op
    }
}
