package com.beneficiodiario.controldiario;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

/**
 * Lo que sabe el widget de resumen y las reglas de lo que puede enseñar. Los importes solo existen aquí si la
 * persona ha elegido verlos: si no, ni se guardan.
 */
final class SummaryData {

    enum State {
        /** Sin cuenta o sin datos todavía: invita a abrir la app. */
        EMPTY,
        /** Hay cuenta, pero los importes están ocultos (así viene de serie). */
        HIDDEN,
        SHOWN
    }

    /** Textos ya escritos por la web en el idioma y la moneda de la cuenta: el móvil no calcula nada. */
    static final class Figures {

        final String spentLabel;
        final String spent;
        final String balanceLabel;
        final String balance;
        final String date;

        private Figures(String spentLabel, String spent, String balanceLabel, String balance, String date) {
            this.spentLabel = spentLabel;
            this.spent = spent;
            this.balanceLabel = balanceLabel;
            this.balance = balance;
            this.date = date;
        }

        /** Todos o ninguno: un importe sin su nombre o sin fecha no dice nada. */
        @Nullable
        static Figures of(
            @Nullable String spentLabel,
            @Nullable String spent,
            @Nullable String balanceLabel,
            @Nullable String balance,
            @Nullable String date
        ) {
            for (String text : new String[] { spentLabel, spent, balanceLabel, balance, date }) {
                if (text == null || text.trim().isEmpty()) return null;
            }
            return new Figures(spentLabel, spent, balanceLabel, balance, date);
        }
    }

    static final SummaryData NONE = new SummaryData(null, false, null);

    /** Huella de la cuenta que ha entrado, no su identificador. */
    @Nullable
    final String account;

    final boolean showAmounts;

    @Nullable
    final Figures figures;

    private SummaryData(@Nullable String account, boolean showAmounts, @Nullable Figures figures) {
        this.account = account;
        this.showAmounts = showAmounts;
        this.figures = figures;
    }

    static SummaryData of(@Nullable String account, boolean showAmounts, @Nullable Figures figures) {
        if (account == null || account.isEmpty()) return NONE;
        return new SummaryData(account, showAmounts, showAmounts ? figures : null);
    }

    /** Con otra cuenta se empieza de cero: no hereda ni los importes ni el permiso para enseñarlos. */
    @NonNull
    SummaryData forAccount(@Nullable String other) {
        return account != null && account.equals(other) ? this : of(other, false, null);
    }

    @NonNull
    SummaryData withAmounts(boolean show) {
        return of(account, show, figures);
    }

    @NonNull
    SummaryData withFigures(@Nullable Figures next) {
        return of(account, showAmounts, next);
    }

    @NonNull
    State state() {
        if (account == null) return State.EMPTY;
        if (!showAmounts) return State.HIDDEN;
        return figures == null ? State.EMPTY : State.SHOWN;
    }
}
