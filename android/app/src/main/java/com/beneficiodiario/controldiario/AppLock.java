package com.beneficiodiario.controldiario;

import android.app.KeyguardManager;
import android.content.Context;
import android.os.Build;
import android.os.SystemClock;
import android.view.View;
import android.view.WindowManager;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

/**
 * Pide la huella, la cara o el código del móvil al abrir Velora y tapa la app hasta entonces.
 *
 * Protege lo que se ve en la pantalla, no cifra nada. Los enlaces, los avisos y los widgets abren su pantalla por
 * debajo: se llega a ella después de desbloquear.
 */
final class AppLock {

    static final String CANCELLED = "cancelled";
    static final String FAILED = "failed";
    static final String NO_SCREEN_LOCK = "no-screen-lock";

    interface Answer {
        /** `error` es null si la persona ha confirmado quién es. */
        void onAnswer(@Nullable String error);
    }

    /** La cara de algunos móviles es de clase débil. Con el código como alternativa nadie se queda fuera. */
    private static final int AUTHENTICATORS = Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL;

    /** Del proceso y no de la actividad: Android la rehace al cambiar el tamaño de letra y eso no es salir. */
    private static final LockState STATE = new LockState();

    private final FragmentActivity activity;
    private final View content;
    private final DeviceStore store;
    private final BiometricPrompt prompt;

    @Nullable
    private LockCover cover;

    @Nullable
    private Answer pending;

    private boolean started;
    private boolean authenticating;

    /** Se pide sola una vez por cada entrada; si se cancela, queda el botón. */
    private boolean autoPrompt = true;

    AppLock(@NonNull FragmentActivity activity, @NonNull View content, @NonNull DeviceStore store) {
        this.activity = activity;
        this.content = content;
        this.store = store;
        prompt = new BiometricPrompt(
            activity,
            ContextCompat.getMainExecutor(activity),
            new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    STATE.unlock();
                    finish(null);
                }

                @Override
                public void onAuthenticationError(int code, @NonNull CharSequence message) {
                    // Android quita la petición al salir de la app y lo cuenta al volver: entonces se repite.
                    if (!started) autoPrompt = true;
                    finish(errorFor(code));
                }
            }
        );
    }

    /** El móvil tiene PIN, patrón o contraseña (sin eso Android tampoco deja usar la huella ni la cara). */
    static boolean hasScreenLock(@NonNull Context context) {
        KeyguardManager keyguard = context.getSystemService(KeyguardManager.class);
        return keyguard != null && keyguard.isDeviceSecure();
    }

    /** Activar y desactivar pide confirmar quién es. */
    void setEnabled(boolean enabled, @NonNull Answer answer) {
        if (enabled == store.lockEnabled()) {
            answer.onAnswer(null);
            return;
        }
        if (!hasScreenLock(activity)) {
            answer.onAnswer(NO_SCREEN_LOCK);
            return;
        }
        if (authenticating) {
            answer.onAnswer(CANCELLED);
            return;
        }
        pending = (error) -> {
            if (error == null) store.setLockEnabled(enabled);
            answer.onAnswer(error);
        };
        authenticate(R.string.lock_confirm_title);
    }

    void onStart() {
        started = true;
        STATE.comeBack(SystemClock.elapsedRealtime(), store.lockDelaySeconds() * 1000L);
        refresh();
    }

    void onResume() {
        refresh();
        if (isLocked() && autoPrompt && !authenticating) unlock();
    }

    void onPause() {
        // Se tapa ya, antes de que Android la enseñe en Recientes.
        if (isActive() && !activity.isFinishing()) showCover();
    }

    void onStop() {
        started = false;
        if (!activity.isChangingConfigurations()) STATE.leave(SystemClock.elapsedRealtime());
        // En Android 10 y anteriores el código se pide en otra pantalla: ir a ella no cuenta como salir.
        if (!authenticating) autoPrompt = true;
    }

    void onDestroy() {
        if (!activity.isChangingConfigurations()) STATE.lock();
        hideCover();
    }

    /** El ajuste solo se aplica si el móvil sigue teniendo bloqueo de pantalla: sin él no habría forma de entrar. */
    private boolean isActive() {
        return store.lockEnabled() && hasScreenLock(activity);
    }

    private boolean isLocked() {
        return isActive() && STATE.isLocked();
    }

    private void unlock() {
        // Con la petición a la vista no se puede pulsar el botón: si parece que sigue ahí, es que se perdió.
        if (authenticating) prompt.cancelAuthentication();
        if (pending != null) finish(CANCELLED);
        autoPrompt = false;
        authenticate(R.string.lock_prompt_title);
    }

    private void authenticate(int title) {
        // Con la app ya en segundo plano, la petición no llegaría a salir ni avisaría.
        if (activity.getSupportFragmentManager().isStateSaved()) {
            finish(CANCELLED);
            return;
        }
        authenticating = true;
        prompt.authenticate(
            new BiometricPrompt.PromptInfo.Builder()
                .setTitle(store.texts().getString(title))
                .setAllowedAuthenticators(AUTHENTICATORS)
                .setConfirmationRequired(false)
                .build()
        );
    }

    private void finish(@Nullable String error) {
        authenticating = false;
        Answer answer = pending;
        pending = null;
        if (answer != null) answer.onAnswer(error);
        refresh();
    }

    private void refresh() {
        boolean locked = isLocked();
        // Invisible tampoco se dibuja un instante ni la lee TalkBack; la página sigue cargando debajo.
        content.setVisibility(locked ? View.INVISIBLE : View.VISIBLE);
        if (locked) showCover();
        else hideCover();
        hideFromRecents(isActive());
    }

    private void showCover() {
        if (cover == null) {
            cover = new LockCover(activity, store.texts(), this::unlock);
            cover.setLocked(isLocked());
            cover.show();
        } else {
            cover.setLocked(isLocked());
        }
    }

    private void hideCover() {
        if (cover != null) cover.dismiss();
        cover = null;
    }

    private void hideFromRecents(boolean hide) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            activity.setRecentsScreenshotEnabled(!hide);
        } else if (hide) {
            // Hasta Android 12 no hay otra forma, y de paso impide las capturas de pantalla.
            activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        } else {
            activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }
    }

    private static String errorFor(int code) {
        switch (code) {
            case BiometricPrompt.ERROR_CANCELED:
            case BiometricPrompt.ERROR_USER_CANCELED:
            case BiometricPrompt.ERROR_NEGATIVE_BUTTON:
                return CANCELLED;
            case BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL:
                return NO_SCREEN_LOCK;
            default:
                return FAILED;
        }
    }
}
