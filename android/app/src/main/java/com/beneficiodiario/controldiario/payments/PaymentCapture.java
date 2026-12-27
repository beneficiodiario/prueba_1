package com.beneficiodiario.controldiario.payments;

import android.content.ComponentName;
import android.content.Context;
import android.content.pm.PackageManager;
import androidx.core.app.NotificationManagerCompat;
import org.json.JSONObject;

/**
 * Enciende y apaga la captura. Apagada (como viene de fábrica), el servicio ni existe para Android: no puede
 * leer nada y Velora no sale en la lista de aplicaciones con acceso a las notificaciones.
 */
final class PaymentCapture {

    private PaymentCapture() {}

    static ComponentName service(Context context) {
        return new ComponentName(context, PaymentListener.class);
    }

    static boolean hasAccess(Context context) {
        return NotificationManagerCompat.getEnabledListenerPackages(context).contains(context.getPackageName());
    }

    static synchronized void enable(Context context, String endpoint, String token, String deviceId, String account) throws Exception {
        PaymentStore.enable(context, endpoint, token, deviceId, account);
        setService(context, PackageManager.COMPONENT_ENABLED_STATE_ENABLED);
    }

    static synchronized void disable(Context context) {
        PaymentStore.clear(context);
        setService(context, PackageManager.COMPONENT_ENABLED_STATE_DISABLED);
    }

    /** El servidor ya no conoce ese código. Si entretanto se ha activado con otro, no se toca. */
    static synchronized void revoked(Context context, String token) throws Exception {
        JSONObject state = PaymentStore.read(context);
        if (state != null && state.getString("token").equals(token)) disable(context);
    }

    private static void setService(Context context, int state) {
        context.getPackageManager().setComponentEnabledSetting(service(context), state, PackageManager.DONT_KILL_APP);
    }
}
