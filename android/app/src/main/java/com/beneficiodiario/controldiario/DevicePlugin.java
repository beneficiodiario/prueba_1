package com.beneficiodiario.controldiario;

import android.content.Context;
import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Puente con la web (src/features/device) para el bloqueo y los widgets. La web nunca manda la sesión: solo el
 * ajuste, el idioma y, si la persona ha elegido verlos, los textos del resumen.
 */
@CapacitorPlugin(name = "VeloraDevice")
public class DevicePlugin extends Plugin {

    private DeviceStore store;
    private AppLock lock;

    @Override
    public void load() {
        store = new DeviceStore(getContext().getApplicationContext());
        lock = new AppLock(getActivity(), getBridge().getWebView(), store);
    }

    @PluginMethod
    public void getState(PluginCall call) {
        Context context = getContext();
        SummaryData summary = store.summary();
        JSObject lockState = new JSObject();
        lockState.put("enabled", store.lockEnabled());
        lockState.put("delaySeconds", store.lockDelaySeconds());
        lockState.put("hasScreenLock", AppLock.hasScreenLock(context));
        JSObject widget = new JSObject();
        widget.put("installed", SummaryWidget.isInstalled(context));
        widget.put("showAmounts", summary.showAmounts);
        widget.put("account", summary.account == null ? "" : summary.account);
        JSObject state = new JSObject();
        state.put("lang", store.lang());
        state.put("lock", lockState);
        state.put("widget", widget);
        call.resolve(state);
    }

    @PluginMethod
    public void setLanguage(PluginCall call) {
        store.setLang(call.getString("lang"));
        QuickWidget.refresh(getContext());
        SummaryWidget.refresh(getContext());
        call.resolve();
    }

    /** Se rechaza con el código `cancelled`, `failed` o `no-screen-lock`. */
    @PluginMethod
    public void setLock(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled"));
        getActivity()
            .runOnUiThread(() ->
                lock.setEnabled(enabled, (error) -> {
                    if (error == null) call.resolve();
                    else call.reject("No se ha cambiado el bloqueo", error);
                })
            );
    }

    @PluginMethod
    public void setLockDelay(PluginCall call) {
        Integer seconds = call.getInt("seconds");
        if (seconds == null || !LockState.isValidDelay(seconds)) {
            call.reject("Tiempo no admitido");
            return;
        }
        store.setLockDelaySeconds(seconds);
        call.resolve();
    }

    /** Al ocultar los importes se borran del móvil en el momento, sin esperar a la web. */
    @PluginMethod
    public void setWidgetAmounts(PluginCall call) {
        boolean show = Boolean.TRUE.equals(call.getBoolean("show"));
        save(store.summary().forAccount(call.getString("account")).withAmounts(show));
        call.resolve();
    }

    /** Sin importes solo dice qué cuenta ha entrado. Los de una cuenta que los tiene ocultos se descartan. */
    @PluginMethod
    public void saveSummary(PluginCall call) {
        SummaryData.Figures figures = SummaryData.Figures.of(
            call.getString("spentLabel"),
            call.getString("spent"),
            call.getString("balanceLabel"),
            call.getString("balance"),
            call.getString("date")
        );
        SummaryData data = store.summary().forAccount(call.getString("account"));
        save(figures == null ? data : data.withFigures(figures));
        call.resolve();
    }

    /** Al cerrar sesión, darse de baja o entrar con otra cuenta. */
    @PluginMethod
    public void clearSummary(PluginCall call) {
        save(SummaryData.NONE);
        call.resolve();
    }

    private void save(SummaryData data) {
        store.setSummary(data);
        SummaryWidget.refresh(getContext());
    }

    /** Botones del widget de accesos rápidos. Capacitor también pasa por aquí al arrancar. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        if (intent == null) return;
        String url = QuickAction.resolve(getBridge().getServerUrl(), intent.getStringExtra(QuickAction.EXTRA));
        if (url != null) getBridge().getWebView().loadUrl(url);
    }

    @Override
    protected void handleOnStart() {
        lock.onStart();
    }

    @Override
    protected void handleOnResume() {
        lock.onResume();
    }

    @Override
    protected void handleOnPause() {
        lock.onPause();
    }

    @Override
    protected void handleOnStop() {
        lock.onStop();
    }

    @Override
    protected void handleOnDestroy() {
        lock.onDestroy();
    }
}
