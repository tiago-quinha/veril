package com.legeros.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LegerBankSyncPlugin.class);
        registerPlugin(LegerWidgetPlugin.class);
        super.onCreate(savedInstanceState);
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().setLayerType(View.LAYER_TYPE_HARDWARE, null);
            CookieManager cookieManager = CookieManager.getInstance();
            cookieManager.setAcceptCookie(true);
            cookieManager.setAcceptThirdPartyCookies(this.bridge.getWebView(), true);
        }
        LegerScheduler.scheduleAllDailyAlarms(this);
        handleResolveTxIntent(getIntent());
        openWidgetPath(getIntent());
    }

    @Override
    public void onPause() {
        super.onPause();
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {}
    }

    @Override
    public void onStop() {
        super.onStop();
        // Whatever was changed in the app shows on the home screen as you leave it
        VerilWidgets.refresh(this, 0, null);
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {}
    }

    @Override
    public void onResume() {
        super.onResume();
        if (LegerBankNotificationListenerService.instance != null) {
            LegerBankNotificationListenerService.instance.syncActiveNotifications();
        } else {
            LegerBankNotificationListenerService.drainRetryQueueStatic(this);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleResolveTxIntent(intent);
        openWidgetPath(intent);
    }

    private void openWidgetPath(Intent intent) {
        String path = intent == null ? null : intent.getStringExtra(VerilWidgetProvider.EXTRA_PATH);
        if (path == null || !path.startsWith("/") || this.bridge == null || this.bridge.getWebView() == null) return;
        intent.removeExtra(VerilWidgetProvider.EXTRA_PATH);
        this.bridge.getWebView().postDelayed(() -> {
            if (this.bridge != null && this.bridge.getWebView() != null) {
                this.bridge.getWebView().loadUrl(BuildConfig.BASE_URL + path);
            }
        }, 150);
    }

    private void handleResolveTxIntent(Intent intent) {
        if (intent == null) return;

        String resolveTxId = intent.getStringExtra("resolveTxId");
        if (resolveTxId == null || resolveTxId.isEmpty()) {
            Uri data = intent.getData();
            if (data != null) {
                String path = data.getPath();
                if (path != null && path.startsWith("/resolve/")) {
                    resolveTxId = path.substring("/resolve/".length());
                } else if (data.getQueryParameter("resolveTxId") != null) {
                    resolveTxId = data.getQueryParameter("resolveTxId");
                }
            }
        }

        if (resolveTxId != null && resolveTxId.matches("^[a-zA-Z0-9_-]{1,64}$")) {
            LegerBankSyncPlugin.setPendingResolveTxId(resolveTxId);
            String targetPath = "/resolve/" + resolveTxId;
            navigateToPath(targetPath);
        }
    }

    private void navigateToPath(String targetPath) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            final String quotedPath = org.json.JSONObject.quote(targetPath);
            this.bridge.getWebView().postDelayed(() -> {
                if (this.bridge != null && this.bridge.getWebView() != null) {
                    this.bridge.getWebView().evaluateJavascript(
                        "(function() {" +
                        "  try {" +
                        "    var p = " + quotedPath + ";" +
                        "    if (!window.location.pathname.includes(p)) {" +
                        "      window.location.href = p;" +
                        "    }" +
                        "  } catch(e) {}" +
                        "})()",
                        null
                    );
                }
            }, 150);
        }
    }
}

