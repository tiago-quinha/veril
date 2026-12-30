package com.legeros.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

public class LegerBurnWidgetProvider extends AppWidgetProvider {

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
        String velocity = prefs.getString("velocity", "0.92x ON PACE");
        String cyclePace = prefs.getString("cycle_pace", "Day 14/30 · +€410 Projected");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_safe_burn);
        views.setTextViewText(R.id.widget_burn_amount, currencySymbol + safeBurn);
        views.setTextViewText(R.id.widget_burn_velocity, velocity);
        views.setTextViewText(R.id.widget_burn_cycle_pace, cyclePace);

        // Button: Add Entry (+ ENTRY) -> opens /expenses?action=add
        Intent addIntent = new Intent(context, MainActivity.class);
        addIntent.setAction(Intent.ACTION_VIEW);
        addIntent.setData(Uri.parse("https://getveril.vercel.app/expenses?action=add"));
        addIntent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent addPending = PendingIntent.getActivity(context, (appWidgetId * 10) + 1, addIntent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_burn_btn_add, addPending);

        // Intent to launch dashboard on widget body tap
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_VIEW);
        intent.setData(Uri.parse("https://getveril.vercel.app/dashboard"));
        intent.setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        PendingIntent pendingIntent = PendingIntent.getActivity(
            context,
            appWidgetId * 10,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        views.setOnClickPendingIntent(R.id.widget_burn_container, pendingIntent);
        appWidgetManager.updateAppWidget(appWidgetId, views);
    }

    public static void updateAllWidgets(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LegerBurnWidgetProvider.class));
        for (int id : ids) {
            updateAppWidget(context, manager, id);
        }
    }
}
