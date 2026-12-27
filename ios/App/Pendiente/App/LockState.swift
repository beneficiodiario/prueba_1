// SIN COMPILAR: escrito sin Mac. No está en el proyecto de Xcode; los pasos están en docs/movil.md, «Bloqueo y widgets en iOS».

/// Cuándo hay que volver a pedir la cara o la huella. Las mismas reglas que LockState.java.
struct LockState {
    /// Segundos fuera de la app que se pueden elegir en Ajustes.
    static let delays = [0, 60, 300]

    private(set) var isLocked = true
    private var leftAt: Double?

    mutating func unlock() { isLocked = false }

    mutating func leave(now: Double) {
        if leftAt == nil { leftAt = now }
    }

    mutating func comeBack(now: Double, delay: Double) {
        if let leftAt, now - leftAt >= delay { isLocked = true }
        leftAt = nil
    }
}
