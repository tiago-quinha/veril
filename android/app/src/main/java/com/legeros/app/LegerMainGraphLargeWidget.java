package com.legeros.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.widget.RemoteViews;

public class LegerMainGraphLargeWidget extends AppWidgetProvider {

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
        String balance = prefs.getString("cycle_balance", "1,420.50");
        String velocity = prefs.getString("velocity", "0.92x ON PACE");
        String surplus = prefs.getString("surplus_text", "+€410.00 Surplus Projected");
        String daysInfo = prefs.getString("cycle_days_info", "Day 14 of 30 · Safe Burn: €34.20/d");
        String pointsJson = prefs.getString("main_graph_points", "[]");

        boolean isPositiveSurplus = !surplus.startsWith("-");
        int surplusColor = isPositiveSurplus ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_main_graph_large);
        views.setTextViewText(R.id.widget_mg_large_balance, currencySymbol + balance);
        views.setTextViewText(R.id.widget_mg_large_velocity, velocity);
        views.setTextViewText(R.id.widget_mg_large_surplus, surplus);
        views.setTextColor(R.id.widget_mg_large_surplus, surplusColor);
        views.setTextViewText(R.id.widget_mg_large_days, daysInfo);

        // Render native chart area (matching app monochrome CSS)
        Bitmap chartBitmap = LegerChartRenderer.renderChartBitmap(
            pointsJson,
            520, 220,
            Color.parseColor("#ffffff"),
            Color.parseColor("#26ffffff"),
            true
        );
        views.setImageViewBitmap(R.id.widget_mg_large_chart, chartBitmap);

        // Button 1: Add Entry
        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setAction(Intent.ACTION_VIEW);
        addIntent.setData(Uri.parse("https://getveril.vercel.app/expenses?action=add"));
        addIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent addPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 1, addIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_mg_btn_add, addPending);

        // Button 2: Scan Receipt
        Intent scanIntent = new Intent(context, MainActivity.class);
        scanIntent.setAction(Intent.ACTION_VIEW);
        scanIntent.setData(Uri.parse("https://getveril.vercel.app/expenses?action=scan"));
        scanIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent scanPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 2, scanIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_mg_btn_scan, scanPending);

        // Button 3: Radar
        Intent radarIntent = new Intent(context, MainActivity.class);
        radarIntent.setAction(Intent.ACTION_VIEW);
        radarIntent.setData(Uri.parse("https://getveril.vercel.app/radar"));
        radarIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent radarPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 3, radarIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_mg_btn_radar, radarPending);

        // Background tap -> Dashboard
        Intent dashIntent = new Intent(context, MainActivity.class);
        dashIntent.setAction(Intent.ACTION_VIEW);
        dashIntent.setData(Uri.parse("https://getveril.vercel.app/dashboard"));
        dashIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent dashPending = PendingIntent.getActivity(context, appWidgetId * 10, dashIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_main_graph_large_container, dashPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerMainGraphLargeWidget.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
