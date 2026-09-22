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

public class LegerMainGraphSmallWidget extends AppWidgetProvider {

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
        String cyclePace = prefs.getString("cycle_pace", "Day 14/30 · +€410");
        String pointsJson = prefs.getString("main_graph_points", "[]");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_main_graph_small);
        views.setTextViewText(R.id.widget_mg_small_burn, currencySymbol + safeBurn + "/d");
        views.setTextViewText(R.id.widget_mg_small_pace, cyclePace);

        // Render native chart sparkline (smooth monochrome matching app CSS)
        Bitmap chartBitmap = LegerChartRenderer.renderChartBitmap(
            pointsJson,
            240, 90,
            Color.parseColor("#ffffff"),
            Color.parseColor("#26ffffff"),
            true
        );
        views.setImageViewBitmap(R.id.widget_mg_small_chart, chartBitmap);

        // Tap opens Dashboard
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://leger-os.vercel.app/dashboard"));
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(context, appWidgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_main_graph_small_container, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerMainGraphSmallWidget.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
