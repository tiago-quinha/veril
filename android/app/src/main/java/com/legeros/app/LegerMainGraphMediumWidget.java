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

public class LegerMainGraphMediumWidget extends AppWidgetProvider {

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
        String surplus = prefs.getString("surplus_text", "+€410 Projected");
        String safeBurn = prefs.getString("safe_daily_burn", "34.20");
        String pointsJson = prefs.getString("main_graph_points", "[]");

        boolean isPositiveSurplus = !surplus.startsWith("-");
        int surplusColor = isPositiveSurplus ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_main_graph_medium);
        views.setTextViewText(R.id.widget_mg_medium_balance, currencySymbol + balance);
        views.setTextViewText(R.id.widget_mg_medium_velocity, velocity);
        views.setTextViewText(R.id.widget_mg_medium_surplus, surplus);
        views.setTextColor(R.id.widget_mg_medium_surplus, surplusColor);
        views.setTextViewText(R.id.widget_mg_medium_burn_rate, "Safe Burn: " + currencySymbol + safeBurn + "/d");

        // Render native chart area (matching app monochrome CSS)
        Bitmap chartBitmap = LegerChartRenderer.renderChartBitmap(
            pointsJson,
            480, 140,
            Color.parseColor("#ffffff"),
            Color.parseColor("#26ffffff"),
            true
        );
        views.setImageViewBitmap(R.id.widget_mg_medium_chart, chartBitmap);

        // Quick Button: Add Entry (+ ENTRY) -> opens /expenses?action=add
        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setAction(Intent.ACTION_VIEW);
        addIntent.setData(Uri.parse("https://leger-os.vercel.app/expenses?action=add"));
        addIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent addPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 1, addIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_mg_btn_add, addPending);

        // Tap background opens Dashboard
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://leger-os.vercel.app/dashboard"));
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(context, appWidgetId * 10, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_main_graph_medium_container, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerMainGraphMediumWidget.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
