package com.legeros.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.widget.RemoteViews;

public class LegerCommandCenterWidgetProvider extends AppWidgetProvider {

    public static final String PREFS_NAME = "leger_widget_prefs";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateAppWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void updateAppWidget(Context context, AppWidgetManager appWidgetManager, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);

        String currencySymbol = prefs.getString("currency_symbol", "€");
        String safeBurn = prefs.getString("safe_daily_burn", "34.20");
        String paceSurplus = prefs.getString("surplus_text", "+€410 Surplus");
        String netWorth = prefs.getString("portfolio_total", "14,850.20");
        String pnl24h = prefs.getString("portfolio_return_pct", "+0.84% 24h");
        String status = prefs.getString("status_text", "ONLINE · 0.92x");

        boolean isPacePos = !paceSurplus.startsWith("-");
        int paceColor = isPacePos ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");
        boolean isPnlPos = !pnl24h.startsWith("-");
        int pnlColor = isPnlPos ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_command_center);
        views.setTextViewText(R.id.widget_command_status, status);
        views.setTextViewText(R.id.widget_command_burn, currencySymbol + safeBurn);
        views.setTextViewText(R.id.widget_command_pace, paceSurplus);
        views.setTextColor(R.id.widget_command_pace, paceColor);
        views.setTextViewText(R.id.widget_command_networth, currencySymbol + netWorth);
        views.setTextViewText(R.id.widget_command_pnl, pnl24h);
        views.setTextColor(R.id.widget_command_pnl, pnlColor);

        // Button 1: Add Entry (+ ENTRY) -> opens /expenses?action=add
        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setAction(Intent.ACTION_VIEW);
        addIntent.setData(Uri.parse("https://leger-os.vercel.app/expenses?action=add"));
        addIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent addPending = PendingIntent.getActivity(context, 1001, addIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_add, addPending);

        // Button 2: Scan Receipt (📷 SCAN) -> opens /expenses?action=scan
        Intent scanIntent = new Intent(context, MainActivity.class);
        scanIntent.setAction(Intent.ACTION_VIEW);
        scanIntent.setData(Uri.parse("https://leger-os.vercel.app/expenses?action=scan"));
        scanIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent scanPending = PendingIntent.getActivity(context, 1002, scanIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_scan, scanPending);

        // Button 3: Radar (⚡ RADAR) -> opens /radar
        Intent radarIntent = new Intent(context, MainActivity.class);
        radarIntent.setAction(Intent.ACTION_VIEW);
        radarIntent.setData(Uri.parse("https://leger-os.vercel.app/radar"));
        radarIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent radarPending = PendingIntent.getActivity(context, 1003, radarIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_btn_radar, radarPending);

        // Background tap -> opens Dashboard
        Intent dashIntent = new Intent(context, MainActivity.class);
        dashIntent.setAction(Intent.ACTION_VIEW);
        dashIntent.setData(Uri.parse("https://leger-os.vercel.app/dashboard"));
        dashIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent dashPending = PendingIntent.getActivity(context, 1000, dashIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_command_container, dashPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerCommandCenterWidgetProvider.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
