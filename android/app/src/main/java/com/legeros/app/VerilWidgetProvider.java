package com.legeros.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;

import java.util.ArrayList;

/** One layout for every widget: a picture drawn like the app, plus invisible tap targets. */
public abstract class VerilWidgetProvider extends AppWidgetProvider {
    static final String EXTRA_PATH = "widgetPath";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) render(context, manager, id, getClass());
        PendingResult pending = goAsync();
        VerilWidgets.refresh(context, 0, pending::finish);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        render(context, manager, id, getClass());
    }

    static void render(Context context, AppWidgetManager manager, int id, Class<?> provider) {
        VerilWidgetRenderer.Kind kind = provider == LegerBurnWidgetProvider.class ? VerilWidgetRenderer.Kind.TODAY
            : provider == LegerMainGraphMediumWidget.class ? VerilWidgetRenderer.Kind.CYCLE
            : VerilWidgetRenderer.Kind.PORTFOLIO;

        SizeF size = size(manager, id, kind);
        VerilWidgetRenderer.Result drawn = VerilWidgetRenderer.draw(
            context, kind, size.getWidth(), size.getHeight(), VerilWidgets.signedIn(context), VerilWidgets.summary(context));

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_canvas);
        views.setImageViewBitmap(R.id.widget_image, drawn.bitmap);
        views.setContentDescription(R.id.widget_image, drawn.description);
        views.setOnClickPendingIntent(R.id.widget_root, open(context, id * 10, kind == VerilWidgetRenderer.Kind.PORTFOLIO ? "/portfolio" : "/"));
        PendingIntent add = open(context, id * 10 + 1, "/expenses?action=add");
        views.setViewVisibility(R.id.widget_add, drawn.addButton && !drawn.addAtTop ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.widget_add_top, drawn.addButton && drawn.addAtTop ? View.VISIBLE : View.GONE);
        views.setOnClickPendingIntent(R.id.widget_add, add);
        views.setOnClickPendingIntent(R.id.widget_add_top, add);
        manager.updateAppWidget(id, views);
    }

    private static SizeF size(AppWidgetManager manager, int id, VerilWidgetRenderer.Kind kind) {
        Bundle options = manager.getAppWidgetOptions(id);
        if (Build.VERSION.SDK_INT >= 31) {
            ArrayList<SizeF> sizes = options.getParcelableArrayList(AppWidgetManager.OPTION_APPWIDGET_SIZES);
            if (sizes != null && !sizes.isEmpty()) {
                SizeF portrait = sizes.get(0);
                for (SizeF s : sizes) if (s.getHeight() > portrait.getHeight()) portrait = s;
                return portrait;
            }
        }
        int width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 0);
        int height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0);
        if (width <= 0) width = kind == VerilWidgetRenderer.Kind.TODAY ? 160 : 340;
        if (height <= 0) height = 170;
        return new SizeF(width, height);
    }

    private static PendingIntent open(Context context, int requestCode, String path) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction(Intent.ACTION_MAIN);
        intent.setData(Uri.parse("veril-widget://open/" + requestCode));
        intent.putExtra(EXTRA_PATH, path);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, requestCode, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
