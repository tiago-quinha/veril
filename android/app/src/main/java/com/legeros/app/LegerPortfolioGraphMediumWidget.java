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

public class LegerPortfolioGraphMediumWidget extends AppWidgetProvider {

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
        String assets = prefs.getString("portfolio_assets", "STOCKS · ETFS · CRYPTO · CASH");
        String pointsJson = prefs.getString("portfolio_graph_points", "[]");

        boolean isPositive = !dayReturn.startsWith("-");
        int lineColor = isPositive ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");
        int gradColor = isPositive ? Color.parseColor("#3310b981") : Color.parseColor("#33ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_portfolio_graph_medium);
        views.setTextViewText(R.id.widget_pg_medium_total, currencySymbol + netWorth);
        views.setTextViewText(R.id.widget_pg_medium_return, dayReturn);
        views.setTextColor(R.id.widget_pg_medium_return, lineColor);
        views.setTextViewText(R.id.widget_pg_medium_assets, assets);

        // Render native 24H chart area (smooth curve)
        Bitmap chartBitmap = LegerChartRenderer.renderChartBitmap(
            pointsJson,
            480, 140,
            lineColor,
            gradColor,
            false
        );
        views.setImageViewBitmap(R.id.widget_pg_medium_chart, chartBitmap);

        // Button: Add Asset (+ ASSET) -> opens /portfolio?action=add
        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setAction(Intent.ACTION_VIEW);
        addIntent.setData(Uri.parse("https://leger-os.vercel.app/portfolio?action=add"));
        addIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent addPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 1, addIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_pg_btn_add, addPending);

        // Tap background opens Portfolio
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://leger-os.vercel.app/portfolio"));
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(context, appWidgetId * 10, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_pg_medium_container, pendingIntent);

        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerPortfolioGraphMediumWidget.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
