package com.legeros.app;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LegerBankSyncPlugin.class);
        super.onCreate(savedInstanceState);
        LegerScheduler.scheduleAllDailyAlarms(this);
        handleResolveTxIntent(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleResolveTxIntent(intent);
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

        if (resolveTxId != null && !resolveTxId.isEmpty()) {
            LegerBankSyncPlugin.setPendingResolveTxId(resolveTxId);
            String targetPath = "/resolve/" + resolveTxId;
            postNavigate(targetPath, 8);
        }
    }

    private void postNavigate(String targetPath, int retries) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().postDelayed(() -> {
                if (this.bridge != null && this.bridge.getWebView() != null) {
                    this.bridge.getWebView().evaluateJavascript(
                        "(function() {" +
                        "  try {" +
                        "    window.dispatchEvent(new CustomEvent('legerResolveTx', { detail: { targetPath: '" + targetPath + "' } }));" +
                        "    if (!window.location.pathname.includes('" + targetPath + "')) {" +
                        "      window.location.href = '" + targetPath + "';" +
                        "    }" +
                        "  } catch(e) {}" +
                        "})()",
                        (res) -> {
                            if (retries > 0) {
                                postNavigate(targetPath, retries - 1);
                            }
                        }
                    );
                }
            }, 300);
        }
    }
}

