package com.legeros.app;

import android.content.Intent;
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
        if (intent != null && intent.hasExtra("resolveTxId")) {
            String resolveTxId = intent.getStringExtra("resolveTxId");
            if (resolveTxId != null && !resolveTxId.isEmpty()) {
                String targetPath = "/resolve/" + resolveTxId;
                postNavigate(targetPath, 4);
            }
        }
    }

    private void postNavigate(String targetPath, int retries) {
        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().postDelayed(() -> {
                if (this.bridge != null && this.bridge.getWebView() != null) {
                    this.bridge.getWebView().evaluateJavascript(
                        "if (typeof window !== 'undefined') {" +
                        "  if (!window.location.pathname.includes('" + targetPath + "')) {" +
                        "    window.location.href = '" + targetPath + "';" +
                        "  }" +
                        "}",
                        (res) -> {
                            if (retries > 0) {
                                postNavigate(targetPath, retries - 1);
                            }
                        }
                    );
                }
            }, 350);
        }
    }
}

