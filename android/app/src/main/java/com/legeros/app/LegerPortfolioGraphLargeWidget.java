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

public class LegerPortfolioGraphLargeWidget extends AppWidgetProvider {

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
        String netWorth = prefs.getString("portfolio_total", "14,850.20");
        String dayReturn = prefs.getString("portfolio_return", "+€124.50 (+0.84%) 24h");
        String assets = prefs.getString("portfolio_assets", "STOCKS · ETFS · CRYPTO · COMMODITIES");
        String pointsJson = prefs.getString("portfolio_graph_points", "[]");

        int lineColor = Color.parseColor("#ffffff");
        int gradColor = Color.parseColor("#26ffffff");

        boolean isPositive = !dayReturn.startsWith("-");
        int returnColor = isPositive ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_portfolio_graph_large);
        views.setTextViewText(R.id.widget_pg_large_total, currencySymbol + netWorth);
        views.setTextViewText(R.id.widget_pg_large_return, dayReturn);
        views.setTextColor(R.id.widget_pg_large_return, returnColor);
        views.setTextViewText(R.id.widget_pg_large_assets, assets);

        // Render native 24H chart area (smooth curve matching app CSS)
        Bitmap chartBitmap = LegerChartRenderer.renderChartBitmap(
            pointsJson,
            520, 220,
            lineColor,
            gradColor,
            false
        );
        views.setImageViewBitmap(R.id.widget_pg_large_chart, chartBitmap);

        // Tap widget opens Portfolio
        Intent bgIntent = new Intent(context, MainActivity.class);
        bgIntent.setAction(Intent.ACTION_VIEW);
        bgIntent.setData(Uri.parse("https://leger-os.vercel.app/portfolio"));
        bgIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent bgPending = PendingIntent.getActivity(context, appWidgetId * 10, bgIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_pg_large_container, bgPending);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerPortfolioGraphLargeWidget.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
