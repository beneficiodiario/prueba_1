import Capacitor
import UIKit
import WidgetKit

// SIN COMPILAR: escrito sin Mac. No está en el proyecto de Xcode; los pasos están en docs/movil.md, «Bloqueo y widgets en iOS».

/// Puente con la web (src/features/device) para el bloqueo y los widgets, con los mismos métodos que DevicePlugin.java.
/// Mientras no esté en la app, la web no enseña estos ajustes en el iPhone.
@objc(DevicePlugin)
public class DevicePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "DevicePlugin"
    public let jsName = "VeloraDevice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getState", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLanguage", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLock", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setLockDelay", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setWidgetAmounts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveSummary", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearSummary", returnType: CAPPluginReturnPromise)
    ]

    private var lock: AppLock?

    @objc override public func load() {
        lock = AppLock(content: bridge?.webView)
        NotificationCenter.default.addObserver(self, selector: #selector(openLink), name: .capacitorOpenURL, object: nil)
    }

    @objc func getState(_ call: CAPPluginCall) {
        WidgetCenter.shared.getCurrentConfigurations { result in
            DispatchQueue.main.async {
                let widgets = try? result.get()
                let installed = widgets?.contains { $0.kind == summaryWidgetKind } ?? false
                // iOS no avisa al quitar un widget: si ya no hay ninguno, aquí se borra lo que enseñaba.
                if widgets != nil, !installed, DeviceStore.summary != .empty { DeviceStore.summary = .empty }
                let summary = DeviceStore.summary
                call.resolve([
                    "lang": DeviceStore.lang,
                    "lock": [
                        "enabled": self.lock?.enabled ?? false,
                        "delaySeconds": self.lock?.delay ?? 0,
                        "hasScreenLock": AppLock.hasScreenLock
                    ] as [String: Any],
                    "widget": [
                        "installed": installed,
                        "showAmounts": summary.showAmounts,
                        "account": summary.account ?? ""
                    ] as [String: Any]
                ])
            }
        }
    }

    @objc func setLanguage(_ call: CAPPluginCall) {
        DeviceStore.lang = call.getString("lang") ?? "es"
        WidgetCenter.shared.reloadAllTimelines()
        call.resolve()
    }

    /// Se rechaza con el código `cancelled`, `failed` o `no-screen-lock`.
    @objc func setLock(_ call: CAPPluginCall) {
        let enabled = call.getBool("enabled") ?? false
        DispatchQueue.main.async {
            guard let lock = self.lock else { return call.reject("No se ha cambiado el bloqueo", AppLock.Problem.failed.rawValue) }
            lock.setEnabled(enabled) { problem in
                if let problem { call.reject("No se ha cambiado el bloqueo", problem.rawValue) } else { call.resolve() }
            }
        }
    }

    @objc func setLockDelay(_ call: CAPPluginCall) {
        guard let seconds = call.getInt("seconds"), LockState.delays.contains(seconds) else {
            call.reject("Tiempo no admitido")
            return
        }
        DispatchQueue.main.async {
            self.lock?.delay = seconds
            call.resolve()
        }
    }

    /// Al ocultar los importes se borran del móvil en el momento, sin esperar a la web.
    @objc func setWidgetAmounts(_ call: CAPPluginCall) {
        save(DeviceStore.summary.forAccount(call.getString("account")).withAmounts(call.getBool("show") ?? false))
        call.resolve()
    }

    /// Sin importes solo dice qué cuenta ha entrado. Los de una cuenta que los tiene ocultos se descartan.
    @objc func saveSummary(_ call: CAPPluginCall) {
        let data = DeviceStore.summary.forAccount(call.getString("account"))
        let figures = SummaryData.Figures(
            spentLabel: call.getString("spentLabel"),
            spent: call.getString("spent"),
            balanceLabel: call.getString("balanceLabel"),
            balance: call.getString("balance"),
            date: call.getString("date")
        )
        save(figures == nil ? data : data.withFigures(figures))
        call.resolve()
    }

    /// Al cerrar sesión, darse de baja o entrar con otra cuenta.
    @objc func clearSummary(_ call: CAPPluginCall) {
        save(.empty)
        call.resolve()
    }

    private func save(_ data: SummaryData) {
        DeviceStore.summary = data
        WidgetCenter.shared.reloadTimelines(ofKind: summaryWidgetKind)
    }

    /// Botones del widget de accesos rápidos. App.swift ya pasa por Capacitor todo lo que abre la app.
    @objc private func openLink(_ notification: Notification) {
        guard let link = (notification.object as? [String: Any])?["url"] as? URL,
              let action = QuickAction(link: link),
              let server = bridge?.config.serverURL,
              let url = URL(string: action.path, relativeTo: server)
        else { return }
        DispatchQueue.main.async { self.bridge?.webView?.load(URLRequest(url: url)) }
    }
}

/// La pantalla de Capacitor con el puente de arriba. CapacitorView.swift tiene que crear esta y no CAPBridgeViewController.
final class VeloraViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(DevicePlugin())
    }
}
