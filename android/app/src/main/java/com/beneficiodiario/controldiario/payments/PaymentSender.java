package com.beneficiodiario.controldiario.payments;

import android.content.Context;
import java.io.IOException;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Envía los pagos guardados, de uno en uno y en orden, y reintenta los que no salen. */
final class PaymentSender {

    /** Igual que CAPTURE_PATH en src/features/captures/limits.ts. */
    static final String PATH = "/api/public/pagos";

    private static final int TIMEOUT_MS = 15_000;
    private static final int NO_CONNECTION = -1;

    /** Un solo hilo: los avisos se guardan y se envían en orden, fuera del hilo de la pantalla. */
    static final ScheduledExecutorService WORKER = Executors.newSingleThreadScheduledExecutor();

    /** Solo los toca el hilo de trabajo. */
    private static int failures = 0;
    private static ScheduledFuture<?> retry;

    private PaymentSender() {}

    enum Outcome {
        /** Recibido: fuera de la cola. */
        DONE,
        /** El servidor no lo admite y no lo hará nunca (importe, fecha): fuera de la cola, y se le dice a la persona. */
        REJECTED,
        /** Sin conexión, servidor caído, demasiados envíos o bandeja llena: se intenta más tarde. */
        RETRY,
        /** El móvil se ha retirado en la web: se apaga y se borra todo. */
        REVOKED,
    }

    static Outcome outcomeOf(int status) {
        if (status == HttpURLConnection.HTTP_UNAUTHORIZED) return Outcome.REVOKED;
        boolean retry = status < 200 || status == HttpURLConnection.HTTP_CLIENT_TIMEOUT || status == 429 || status >= 500;
        // Una redirección no es la dirección de los pagos: nunca se sigue, porque llevaría el código a otro sitio.
        if (retry || (status >= 300 && status < 400)) return Outcome.RETRY;
        return status < 300 ? Outcome.DONE : Outcome.REJECTED;
    }

    /** 1 min, 2, 4… hasta una hora. */
    static long retryMinutes(int failures) {
        return Math.min(60, 1L << Math.min(failures - 1, 6));
    }

    static void flush(Context context) {
        Context app = context.getApplicationContext();
        WORKER.execute(() -> run(app));
    }

    private static void run(Context context) {
        try {
            for (;;) {
                JSONObject state = PaymentStore.read(context);
                JSONArray queue = state == null ? null : state.getJSONArray("queue");
                if (queue == null || queue.length() == 0) return;
                JSONObject payment = queue.getJSONObject(0);
                String token = state.getString("token");
                Outcome outcome = outcomeOf(post(state.getString("endpoint"), token, payment));
                if (outcome == Outcome.RETRY) {
                    if (retry != null) retry.cancel(false);
                    retry = WORKER.schedule(() -> run(context), retryMinutes(++failures), TimeUnit.MINUTES);
                    return;
                }
                failures = 0;
                if (outcome == Outcome.REVOKED) {
                    PaymentCapture.revoked(context, token);
                    return;
                }
                PaymentStore.resolve(context, payment.getString("id"), outcome == Outcome.DONE);
            }
        } catch (Exception unexpected) {
            // El almacén de claves ha fallado: se vuelve a intentar con el próximo aviso o al abrir la app.
        }
    }

    private static int post(String endpoint, String token, JSONObject payment) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(endpoint).openConnection();
            connection.setRequestMethod("POST");
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setDoOutput(true);
            connection.setRequestProperty("Authorization", "Bearer " + token);
            connection.setRequestProperty("Content-Type", "application/json");
            try (OutputStream body = connection.getOutputStream()) {
                body.write(payment.toString().getBytes(StandardCharsets.UTF_8));
            }
            return connection.getResponseCode();
        } catch (IOException offline) {
            return NO_CONNECTION;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }
}
