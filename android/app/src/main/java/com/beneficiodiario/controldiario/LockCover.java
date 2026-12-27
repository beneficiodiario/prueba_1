package com.beneficiodiario.controldiario;

import android.app.Activity;
import android.content.Context;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;
import androidx.activity.ComponentDialog;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;

/**
 * Pantalla que tapa la app. Es una ventana y no una vista para quedar también por encima de lo que la web abre en
 * ventanas propias (avisos de confirmación, desplegables, selección de texto).
 */
final class LockCover extends ComponentDialog {

    private final Context texts;

    LockCover(@NonNull Activity activity, @NonNull Context texts, @NonNull Runnable onUnlock) {
        super(activity, R.style.LockCover);
        this.texts = texts;
        setContentView(R.layout.lock_cover);
        setCancelable(false);
        setTitle(texts.getString(R.string.app_name));
        ((TextView) findViewById(R.id.lock_title)).setText(texts.getString(R.string.lock_title));
        ((TextView) findViewById(R.id.lock_text)).setText(texts.getString(R.string.lock_text));
        Button button = findViewById(R.id.lock_button);
        button.setText(texts.getString(R.string.lock_button));
        button.setOnClickListener((view) -> onUnlock.run());
        // «Atrás» sale de la app: nunca quita la pantalla de bloqueo.
        getOnBackPressedDispatcher()
            .addCallback(
                this,
                new OnBackPressedCallback(true) {
                    @Override
                    public void handleOnBackPressed() {
                        activity.moveTaskToBack(true);
                    }
                }
            );
    }

    /** Al salir de la app solo se ve el logotipo; bloqueada, también qué pasa y cómo seguir. */
    void setLocked(boolean locked) {
        setTitle(texts.getString(locked ? R.string.lock_title : R.string.app_name));
        findViewById(R.id.lock_message).setVisibility(locked ? View.VISIBLE : View.INVISIBLE);
    }
}
