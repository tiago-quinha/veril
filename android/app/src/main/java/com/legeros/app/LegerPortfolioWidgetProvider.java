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

public class LegerPortfolioWidgetProvider extends AppWidgetProvider {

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
        String assets = prefs.getString("portfolio_assets", "Stocks · ETFs · Crypto · Cash");

        boolean isPositive = !dayReturn.startsWith("-");
        int returnColor = isPositive ? Color.parseColor("#10b981") : Color.parseColor("#ef4444");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_portfolio);
        views.setTextViewText(R.id.widget_portfolio_total, currencySymbol + netWorth);
        views.setTextViewText(R.id.widget_portfolio_return, dayReturn);
        views.setTextColor(R.id.widget_portfolio_return, returnColor);
        views.setTextViewText(R.id.widget_portfolio_assets, assets);

        // Button: Add Asset (+ ASSET) -> opens /portfolio?action=add
        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setAction(Intent.ACTION_VIEW);
        addIntent.setData(Uri.parse("https://leger-os.vercel.app/portfolio?action=add"));
        addIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent addPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 1, addIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_portfolio_btn_add, addPending);

        // Intent to launch portfolio on widget body tap
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://leger-os.vercel.app/portfolio"));
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            appWidgetId * 10,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        views.setOnClickPendingIntent(R.id.widget_portfolio_container, pendingIntent);
        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerPortfolioWidgetProvider.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
