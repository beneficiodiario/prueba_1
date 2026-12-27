package com.beneficiodiario.controldiario.payments;

import android.app.Notification;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Base64;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.Collections;
import java.util.Set;
import org.json.JSONObject;

/**
 * Lee los avisos de pago de Google Wallet. Android le entrega todas las notificaciones, pero las de otras
 * aplicaciones se descartan sin mirar su contenido. De un pago solo se guardan y se envían el importe con su
 * moneda, el comercio y la fecha. Nada se escribe en los registros.
 */
public final class PaymentListener extends NotificationListenerService {

    /** Lista cerrada. Google pasó los avisos de pago de los servicios de Google Play a esta aplicación en 2024. */
    static final Set<String> WALLETS = Collections.singleton("com.google.android.apps.walletnfcrel");

    @Override
    public void onListenerConnected() {
        PaymentSender.flush(this);
        // Los que llegaron con el servicio parado (al actualizar la app). Los de antes de activarlo no cuentan.
        StatusBarNotification[] active = getActiveNotifications();
        if (active != null) for (StatusBarNotification notification : active) onNotificationPosted(notification);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification posted) {
        if (posted == null || !WALLETS.contains(posted.getPackageName())) return;
        Notification notification = posted.getNotification();
        // El resumen de un grupo repite lo que ya dicen sus avisos.
        if ((notification.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
        Bundle extras = notification.extras;
        PaymentNotice notice = PaymentNotice.read(extras.getCharSequence(Notification.EXTRA_TITLE), extras.getCharSequence(Notification.EXTRA_TEXT));
        if (notice.kind == PaymentNotice.Kind.IGNORED) return;
        String key = posted.getKey();
        long postedAt = posted.getPostTime();
        PaymentSender.WORKER.execute(() -> keep(key, postedAt, notice));
    }

    private void keep(String key, long postedAt, PaymentNotice notice) {
        try {
            String fingerprint = hash(key + "\n" + notice.amount + "\n" + notice.merchant);
            JSONObject payment = null;
            if (notice.kind == PaymentNotice.Kind.PAYMENT) {
                payment = new JSONObject().put("id", hash(fingerprint + postedAt)).put("amount", notice.amount).put("at", timestamp(postedAt, ZoneId.systemDefault()));
                if (notice.merchant != null) payment.put("merchant", notice.merchant);
            }
            if (PaymentStore.add(this, fingerprint, postedAt, payment)) PaymentSender.flush(this);
        } catch (Exception unexpected) {
            // Sin almacén de claves no se puede guardar cifrado, y sin cifrar no se guarda.
        }
    }

    /** «2026-12-27T10:22:05+01:00»: el día y la hora son los del reloj del móvil. */
    static String timestamp(long millis, ZoneId zone) {
        return DateTimeFormatter.ISO_OFFSET_DATE_TIME.format(Instant.ofEpochMilli(millis).truncatedTo(ChronoUnit.SECONDS).atZone(zone));
    }

    /** Huella corta: no se puede volver de ella al aviso. */
    private static String hash(String text) throws java.security.NoSuchAlgorithmException {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
        return Base64.encodeToString(digest, 0, 16, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP);
    }
}
