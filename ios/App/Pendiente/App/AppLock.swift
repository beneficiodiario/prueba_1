import LocalAuthentication
import SwiftUI
import UIKit

// SIN COMPILAR: escrito sin Mac. No está en el proyecto de Xcode; los pasos están en docs/movil.md, «Bloqueo y widgets en iOS».

/// Pide la cara, la huella o el código del iPhone al abrir Velora y tapa la app hasta entonces. Como AppLock.java:
/// protege lo que se ve en la pantalla, no cifra nada.
final class AppLock {
    /// Los códigos que espera la web.
    enum Problem: String {
        case cancelled
        case failed
        case noScreenLock = "no-screen-lock"
    }

    /// Ajuste de este móvil: no va al App Group porque los widgets no lo necesitan.
    private enum Settings {
        static var enabled: Bool {
            get { UserDefaults.standard.bool(forKey: "lockEnabled") }
            set { UserDefaults.standard.set(newValue, forKey: "lockEnabled") }
        }
        static var delay: Int {
            get { UserDefaults.standard.integer(forKey: "lockDelay") }
            set { UserDefaults.standard.set(newValue, forKey: "lockDelay") }
        }
    }

    private weak var content: UIView?
    private var state = LockState()
    private var cover: UIWindow?
    private var authenticating = false
    /// Se pide sola una vez por cada entrada; si se cancela, queda el botón.
    private var autoPrompt = true

    init(content: UIView?) {
        self.content = content
        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(didBecomeActive), name: UIApplication.didBecomeActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(willResignActive), name: UIApplication.willResignActiveNotification, object: nil)
        center.addObserver(self, selector: #selector(didEnterBackground), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(willEnterForeground), name: UIApplication.willEnterForegroundNotification, object: nil)
        refresh()
    }

    /// Sin código, iOS tampoco deja usar Face ID ni Touch ID.
    static var hasScreenLock: Bool { LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil) }

    var enabled: Bool { Settings.enabled }

    var delay: Int {
        get { Settings.delay }
        set { Settings.delay = newValue }
    }

    /// Activar y desactivar pide confirmar quién es. `nil` si la persona lo ha confirmado.
    func setEnabled(_ enabled: Bool, answer: @escaping (Problem?) -> Void) {
        guard enabled != Settings.enabled else { return answer(nil) }
        guard Self.hasScreenLock else { return answer(.noScreenLock) }
        guard !authenticating else { return answer(.cancelled) }
        authenticate(reason: DeviceStore.text("Confirma que eres tú", "Confirm it’s you")) { [weak self] problem in
            if problem == nil { Settings.enabled = enabled }
            answer(problem)
            self?.refresh()
        }
    }

    // MARK: - Entrar y salir

    @objc private func didBecomeActive() {
        refresh()
        if isLocked && autoPrompt && !authenticating { unlock() }
    }

    /// Se tapa ya, antes de que iOS guarde la imagen que enseña al cambiar de app.
    @objc private func willResignActive() {
        if isActive { showCover() }
    }

    @objc private func didEnterBackground() {
        state.leave(now: Self.now)
        autoPrompt = true
    }

    @objc private func willEnterForeground() {
        state.comeBack(now: Self.now, delay: Double(Settings.delay))
        refresh()
    }

    /// Sigue contando con el móvil dormido y no se puede atrasar cambiando la hora.
    private static var now: Double { Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000_000 }

    // MARK: - Pedir quién es

    /// Si el móvil se queda sin código, el ajuste queda en pausa: no habría forma de entrar.
    private var isActive: Bool { Settings.enabled && Self.hasScreenLock }

    private var isLocked: Bool { isActive && state.isLocked }

    private func unlock() {
        guard !authenticating else { return }
        autoPrompt = false
        authenticate(reason: DeviceStore.text("Desbloquea Velora", "Unlock Velora")) { [weak self] _ in self?.refresh() }
    }

    private func authenticate(reason: String, answer: @escaping (Problem?) -> Void) {
        authenticating = true
        // Cara o huella y, si no van, el código del móvil: nadie se queda fuera.
        LAContext().evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, error in
            DispatchQueue.main.async {
                self.authenticating = false
                if success { self.state.unlock() }
                answer(success ? nil : Self.problem(for: error))
            }
        }
    }

    private static func problem(for error: Error?) -> Problem {
        switch (error as? LAError)?.code {
        case .userCancel, .appCancel, .systemCancel: return .cancelled
        case .passcodeNotSet: return .noScreenLock
        default: return .failed
        }
    }

    // MARK: - Tapar

    private func refresh() {
        // Oculta tampoco la lee VoiceOver; la página sigue cargando debajo.
        content?.isHidden = isLocked
        if isLocked { showCover() } else { hideCover() }
    }

    private func showCover() {
        let view = LockCover(isLocked: isLocked) { [weak self] in self?.unlock() }
        if let host = cover?.rootViewController as? UIHostingController<LockCover> {
            host.rootView = view
            return
        }
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first else { return }
        content?.window?.endEditing(true)
        let window = UIWindow(windowScene: scene)
        // Por encima también de lo que la app tenga abierto (cámara, selector de fotos, avisos).
        window.windowLevel = .alert + 1
        window.accessibilityViewIsModal = true
        window.rootViewController = UIHostingController(rootView: view)
        window.isHidden = false
        cover = window
    }

    private func hideCover() {
        cover?.isHidden = true
        cover = nil
    }
}

private struct LockCover: View {
    let isLocked: Bool
    let unlock: () -> Void

    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()
            VStack(spacing: 12) {
                Text("Velora").font(.largeTitle.bold())
                if isLocked {
                    Text(DeviceStore.text("Velora está bloqueada", "Velora is locked")).font(.headline)
                    Text(DeviceStore.text("Usa tu cara, tu huella o el código del móvil.", "Use your face, your fingerprint or your phone’s code."))
                        .font(.subheadline)
                        .foregroundColor(.secondary)
                        .multilineTextAlignment(.center)
                    Button(DeviceStore.text("Desbloquear", "Unlock"), action: unlock)
                        .buttonStyle(.borderedProminent)
                        .controlSize(.large)
                        .padding(.top, 12)
                }
            }
            .padding(32)
        }
    }
}
