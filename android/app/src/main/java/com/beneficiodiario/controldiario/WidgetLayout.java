package com.beneficiodiario.controldiario;

import android.appwidget.AppWidgetManager;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.widget.RemoteViews;
import androidx.annotation.NonNull;
import androidx.core.os.BundleCompat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Qué diseño toca según el hueco que la persona le da al widget en su pantalla de inicio. */
enum WidgetLayout {
    /** De una fila baja, solo los iconos; con más alto, el nombre debajo; y con mucho, uno encima de otro. */
    QUICK(
        R.layout.widget_quick,
        new Step(0, 0, R.layout.widget_quick_compact),
        new Step(200, 84, R.layout.widget_quick),
        new Step(150, 176, R.layout.widget_quick_tall)
    ),
    /** Pequeño, solo lo gastado; ancho, las dos cifras juntas; y con alto, una encima de otra. */
    SUMMARY(
        R.layout.widget_summary,
        new Step(0, 0, R.layout.widget_summary_compact),
        new Step(270, 84, R.layout.widget_summary_wide),
        new Step(0, 150, R.layout.widget_summary)
    );

    interface Builder {
        RemoteViews build(int layout);
    }

    /** Tamaño a partir del cual se usa cada diseño, en dp. */
    private static final class Step {

        final float width;
        final float height;
        final int layout;

        Step(float width, float height, int layout) {
            this.width = width;
            this.height = height;
            this.layout = layout;
        }
    }

    /** Android no admite más diseños en un mismo widget. */
    private static final int MAX_SIZES = 16;

    /** El del tamaño con el que se añade, por si la pantalla de inicio no dice cuánto mide. */
    private final int initial;

    /** De menos a más hueco: gana el último que cabe. */
    private final Step[] steps;

    WidgetLayout(int initial, Step... steps) {
        this.initial = initial;
        this.steps = steps;
    }

    int layoutFor(float width, float height) {
        if (width <= 0 || height <= 0) return initial;
        int layout = initial;
        for (Step step : steps) if (width >= step.width && height >= step.height) layout = step.layout;
        return layout;
    }

    @NonNull
    RemoteViews build(@NonNull AppWidgetManager manager, int id, @NonNull Builder builder) {
        Bundle options = manager.getAppWidgetOptions(id);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            // Un diseño por cada medida que puede tener (vertical, horizontal, plegado): cambia sin avisar a la app.
            List<SizeF> sizes = BundleCompat.getParcelableArrayList(options, AppWidgetManager.OPTION_APPWIDGET_SIZES, SizeF.class);
            if (sizes != null && !sizes.isEmpty()) {
                Map<SizeF, RemoteViews> views = new LinkedHashMap<>();
                for (SizeF size : sizes.subList(0, Math.min(sizes.size(), MAX_SIZES))) {
                    views.put(size, builder.build(layoutFor(size.getWidth(), size.getHeight())));
                }
                return new RemoteViews(views);
            }
        }
        // En vertical, que es como se usa el móvil, el hueco mide el ancho mínimo por el alto máximo.
        return builder.build(
            layoutFor(
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
                options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT)
            )
        );
    }
}
