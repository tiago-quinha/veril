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

public class LegerPortfolioGraphSmallWidget extends AppWidgetProvider {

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
        String netWorth = prefs.getString("portfolio_total", "14.8k");
        String dayReturn = prefs.getString("portfolio_return_pct", "+0.84% 24h");
        String pointsJson = prefs.getString("portfolio_graph_points", "[]");

        int lineColor = Color.parseColor("#ffffff");
        int gradColor = Color.parseColor("#26ffffff");

        boolean isPositive = !dayReturn.startsWith("-");
        int returnColor = isPositive ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_portfolio_graph_small);
        views.setTextViewText(R.id.widget_pg_small_total, currencySymbol + netWorth);
        views.setTextViewText(R.id.widget_pg_small_return, dayReturn);
        views.setTextColor(R.id.widget_pg_small_return, returnColor);

        // Render native 24H chart sparkline (smooth curve matching app CSS)
        Bitmap chartBitmap = LegerChartRenderer.renderChartBitmap(
            pointsJson,
            240, 90,
            lineColor,
            gradColor,
            false
        );
        views.setImageViewBitmap(R.id.widget_pg_small_chart, chartBitmap);

        // Tap opens Portfolio
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://getveril.vercel.app/portfolio"));
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(context, appWidgetId, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_pg_small_container, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerPortfolioGraphSmallWidget.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
