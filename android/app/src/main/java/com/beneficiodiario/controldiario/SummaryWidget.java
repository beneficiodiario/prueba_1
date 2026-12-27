package com.beneficiodiario.controldiario;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.NonNull;

/**
 * Widget con lo gastado este mes y el patrimonio. Enseña lo que dejó la web la última vez que se abrió la app: no
 * se conecta a ningún sitio. No se puede cambiar el nombre de la clase: los widgets ya puestos dejarían de ir.
 */
public class SummaryWidget extends AppWidgetProvider {

    static boolean isInstalled(@NonNull Context context) {
        return ids(context).length > 0;
    }

    static void refresh(@NonNull Context context) {
        update(context, AppWidgetManager.getInstance(context), ids(context));
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        update(context, manager, ids);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        update(context, manager, new int[] { id });
    }

    /** Al quitar el último, los datos ya no hacen falta en el móvil. */
    @Override
    public void onDisabled(Context context) {
        new DeviceStore(context).setSummary(SummaryData.NONE);
    }

    private static int[] ids(Context context) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, SummaryWidget.class));
    }

    private static void update(Context context, AppWidgetManager manager, int[] ids) {
        if (ids.length == 0) return;
        DeviceStore store = new DeviceStore(context);
        Context texts = store.texts();
        SummaryData data = store.summary();
        for (int id : ids) {
            manager.updateAppWidget(id, WidgetLayout.SUMMARY.build(manager, id, (layout) -> views(context, texts, data, layout)));
        }
    }

    static RemoteViews views(Context context, Context texts, SummaryData data, int layout) {
        RemoteViews views = new RemoteViews(context.getPackageName(), layout);
        views.setOnClickPendingIntent(android.R.id.background, openApp(context));

        SummaryData.State state = data.state();
        boolean empty = state == SummaryData.State.EMPTY;
        views.setViewVisibility(R.id.summary_empty, empty ? View.VISIBLE : View.GONE);
        views.setViewVisibility(R.id.summary_figures, empty ? View.GONE : View.VISIBLE);
        if (empty) {
            String message = texts.getString(R.string.widget_summary_empty);
            views.setTextViewText(R.id.summary_empty, message);
            views.setContentDescription(android.R.id.background, message);
            return views;
        }

        SummaryData.Figures figures = data.figures;
        String spentLabel = figures == null ? texts.getString(R.string.widget_spent) : figures.spentLabel;
        String balanceLabel = figures == null ? texts.getString(R.string.widget_balance) : figures.balanceLabel;
        String mask = texts.getString(R.string.widget_hidden_amount);
        // En el pequeño no cabe la frase: solo «Ocultos» o la fecha.
        boolean compact = layout == R.layout.widget_summary_compact;
        String note;
        if (figures == null) note = texts.getString(compact ? R.string.widget_hidden_short : R.string.widget_hidden_note);
        else note = compact ? figures.date : texts.getString(R.string.widget_summary_note, figures.date);
        views.setTextViewText(R.id.summary_spent_label, spentLabel);
        views.setTextViewText(R.id.summary_spent, figures == null ? mask : figures.spent);
        views.setTextViewText(R.id.summary_balance_label, balanceLabel);
        views.setTextViewText(R.id.summary_balance, figures == null ? mask : figures.balance);
        views.setTextViewText(R.id.summary_note, note);
        // Una sola frase: TalkBack no va saltando de texto en texto ni lee los puntos que tapan el importe.
        views.setContentDescription(
            android.R.id.background,
            figures == null
                ? texts.getString(R.string.widget_hidden_description)
                : texts.getString(
                      R.string.widget_summary_description,
                      figures.spentLabel,
                      figures.spent,
                      figures.balanceLabel,
                      figures.balance,
                      figures.date
                  )
        );
        return views;
    }

    private static PendingIntent openApp(Context context) {
        Intent intent = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
