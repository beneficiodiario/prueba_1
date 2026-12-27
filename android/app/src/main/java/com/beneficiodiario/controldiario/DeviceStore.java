package com.beneficiodiario.controldiario;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * Lo que la app guarda en el móvil: el ajuste del bloqueo y los textos del widget. Ni sesión, ni cookies, ni claves.
 * Es un fichero privado de la app y no entra en las copias de seguridad (allowBackup=false).
 */
final class DeviceStore {

    private static final String FILE = "velora_device";
    private static final String LANG = "lang";
    private static final String LOCK_ENABLED = "lock_enabled";
    private static final String LOCK_DELAY = "lock_delay_seconds";
    private static final String ACCOUNT = "summary_account";
    private static final String SHOW_AMOUNTS = "summary_show_amounts";
    private static final String SPENT_LABEL = "summary_spent_label";
    private static final String SPENT = "summary_spent";
    private static final String BALANCE_LABEL = "summary_balance_label";
    private static final String BALANCE = "summary_balance";
    private static final String DATE = "summary_date";

    /** Igual que src/lib/i18n.ts: quien lee en estas lenguas ve la app en español y el resto, en inglés. */
    private static final List<String> SPANISH_READERS = Arrays.asList("es", "ca", "gl", "eu");

    private final Context context;
    private final SharedPreferences prefs;

    DeviceStore(@NonNull Context context) {
        this.context = context;
        prefs = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    boolean lockEnabled() {
        return prefs.getBoolean(LOCK_ENABLED, false);
    }

    int lockDelaySeconds() {
        int seconds = prefs.getInt(LOCK_DELAY, 0);
        return LockState.isValidDelay(seconds) ? seconds : 0;
    }

    void setLockEnabled(boolean enabled) {
        prefs.edit().putBoolean(LOCK_ENABLED, enabled).apply();
    }

    void setLockDelaySeconds(int seconds) {
        prefs.edit().putInt(LOCK_DELAY, seconds).apply();
    }

    @NonNull
    SummaryData summary() {
        return SummaryData.of(
            prefs.getString(ACCOUNT, null),
            prefs.getBoolean(SHOW_AMOUNTS, false),
            SummaryData.Figures.of(
                prefs.getString(SPENT_LABEL, null),
                prefs.getString(SPENT, null),
                prefs.getString(BALANCE_LABEL, null),
                prefs.getString(BALANCE, null),
                prefs.getString(DATE, null)
            )
        );
    }

    void setSummary(@NonNull SummaryData data) {
        SummaryData.Figures figures = data.figures;
        // putString con null borra la clave: no queda rastro de lo que había.
        prefs
            .edit()
            .putString(ACCOUNT, data.account)
            .putBoolean(SHOW_AMOUNTS, data.showAmounts)
            .putString(SPENT_LABEL, figures == null ? null : figures.spentLabel)
            .putString(SPENT, figures == null ? null : figures.spent)
            .putString(BALANCE_LABEL, figures == null ? null : figures.balanceLabel)
            .putString(BALANCE, figures == null ? null : figures.balance)
            .putString(DATE, figures == null ? null : figures.date)
            .apply();
    }

    /** Idioma elegido en la app; hasta que se abre por primera vez, el del móvil. */
    @NonNull
    String lang() {
        String saved = prefs.getString(LANG, null);
        return saved != null ? saved : defaultLang(Locale.getDefault().getLanguage());
    }

    void setLang(@Nullable String lang) {
        prefs.edit().putString(LANG, "es".equals(lang) ? "es" : "en").apply();
    }

    static String defaultLang(@NonNull String systemLanguage) {
        return SPANISH_READERS.contains(systemLanguage) ? "es" : "en";
    }

    /** Contexto para leer los textos en el idioma de la app, que puede no ser el del móvil. */
    @NonNull
    Context texts() {
        Configuration override = new Configuration();
        override.setLocale(Locale.forLanguageTag(lang()));
        return context.createConfigurationContext(override);
    }
}
