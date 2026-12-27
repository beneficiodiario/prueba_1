package com.beneficiodiario.controldiario;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.widget.RemoteViews;
import androidx.annotation.NonNull;

/**
 * Widget de accesos rápidos: apuntar un gasto, un ingreso o escanear un ticket. No enseña ningún dato.
 * No se puede cambiar el nombre de la clase: los widgets ya puestos dejarían de ir.
 */
public class QuickWidget extends AppWidgetProvider {

    static void refresh(@NonNull Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        update(context, manager, manager.getAppWidgetIds(new ComponentName(context, QuickWidget.class)));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        update(context, manager, new int[] { id });
    }

    private static void update(Context context, AppWidgetManager manager, int[] ids) {
        if (ids.length == 0) return;
        Context texts = new DeviceStore(context).texts();
        for (int id : ids) {
            manager.updateAppWidget(id, WidgetLayout.QUICK.build(manager, id, (layout) -> views(context, texts, layout)));
        }
    }

    static RemoteViews views(Context context, Context texts, int layout) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        // El de solo iconos no tiene los textos.
        boolean labels = layout != R.layout.widget_quick_compact;
        bind(views, context, QuickAction.EXPENSE, R.id.quick_expense, texts.getString(R.string.widget_quick_expense_description));
        bind(views, context, QuickAction.INCOME, R.id.quick_income, texts.getString(R.string.widget_quick_income_description));
        bind(views, context, QuickAction.SCAN, R.id.quick_scan, texts.getString(R.string.widget_quick_scan_description));
        if (labels) {
            views.setTextViewText(R.id.quick_expense_label, texts.getString(R.string.widget_quick_expense));
            views.setTextViewText(R.id.quick_income_label, texts.getString(R.string.widget_quick_income));
            views.setTextViewText(R.id.quick_scan_label, texts.getString(R.string.widget_quick_scan));
        }
        return views;
    }

    private static void bind(RemoteViews views, Context context, QuickAction action, int button, String description) {
        Intent intent = new Intent(context, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(QuickAction.EXTRA, action.id);
        // Los extras no distinguen dos PendingIntent: hace falta un número por botón (el 0 abre la app sin más).
        int request = action.ordinal() + 1;
        int flags = PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT;
        views.setOnClickPendingIntent(button, PendingIntent.getActivity(context, request, intent, flags));
        views.setContentDescription(button, description);
    }
}
