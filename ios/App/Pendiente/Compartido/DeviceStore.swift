import Foundation

// SIN COMPILAR: escrito sin Mac. No está en el proyecto de Xcode; los pasos están en docs/movil.md, «Bloqueo y widgets en iOS».
// Va en los dos destinos: la app y los widgets.

/// Pantallas que abren los botones del widget. Las mismas que QuickAction.java.
enum QuickAction: String, CaseIterable {
    case expense
    case income
    case scan

    private static let scheme = "velora-widget"

    var path: String {
        switch self {
        case .expense: return "/app/movimientos?nuevo=gasto"
        case .income: return "/app/movimientos?nuevo=ingreso"
        case .scan: return "/app/escanear"
        }
    }

    /// Lo que el widget le pasa a la app: solo el nombre del botón, nunca una dirección.
    var link: URL { URL(string: "\(Self.scheme)://\(rawValue)")! }

    init?(link: URL) {
        guard link.scheme == Self.scheme, let name = link.host else { return nil }
        self.init(rawValue: name)
    }
}

/// Lo que sabe el widget de resumen, con las reglas de SummaryData.java: los importes solo se guardan si la persona
/// ha elegido verlos, y con otra cuenta se empieza de cero.
struct SummaryData: Codable, Equatable {
    /// Textos ya escritos por la web: el móvil no calcula nada.
    struct Figures: Codable, Equatable {
        let spentLabel: String
        let spent: String
        let balanceLabel: String
        let balance: String
        let date: String

        /// Todos o ninguno: un importe sin su nombre o sin fecha no dice nada.
        init?(spentLabel: String?, spent: String?, balanceLabel: String?, balance: String?, date: String?) {
            let texts = [spentLabel, spent, balanceLabel, balance, date].compactMap { $0 }
                .filter { !$0.trimmingCharacters(in: .whitespaces).isEmpty }
            guard texts.count == 5 else { return nil }
            self.spentLabel = texts[0]
            self.spent = texts[1]
            self.balanceLabel = texts[2]
            self.balance = texts[3]
            self.date = texts[4]
        }
    }

    static let empty = SummaryData(account: nil, showAmounts: false, figures: nil)

    let account: String?
    let showAmounts: Bool
    let figures: Figures?

    private init(account: String?, showAmounts: Bool, figures: Figures?) {
        self.account = account
        self.showAmounts = showAmounts
        self.figures = figures
    }

    private static func make(_ account: String?, _ showAmounts: Bool, _ figures: Figures?) -> SummaryData {
        guard let account, !account.isEmpty else { return empty }
        return SummaryData(account: account, showAmounts: showAmounts, figures: showAmounts ? figures : nil)
    }

    func forAccount(_ other: String?) -> SummaryData {
        account != nil && account == other ? self : Self.make(other, false, nil)
    }

    func withAmounts(_ show: Bool) -> SummaryData { Self.make(account, show, figures) }

    func withFigures(_ next: Figures?) -> SummaryData { Self.make(account, showAmounts, next) }
}

/// Lo que comparten la app y los widgets, en su App Group. Sin sesión, cookies ni nada con lo que llamar al servidor.
enum DeviceStore {
    private static let shared = UserDefaults(suiteName: "group.com.beneficiodiario.controldiario") ?? .standard

    static var lang: String {
        get {
            if let saved = shared.string(forKey: "lang") { return saved }
            let phone = Locale.preferredLanguages.first?.prefix(2).lowercased() ?? "es"
            return ["es", "ca", "gl", "eu"].contains(phone) ? "es" : "en"
        }
        set { shared.set(newValue == "en" ? "en" : "es", forKey: "lang") }
    }

    static var summary: SummaryData {
        get {
            guard let data = shared.data(forKey: "summary") else { return .empty }
            return (try? JSONDecoder().decode(SummaryData.self, from: data)) ?? .empty
        }
        set {
            if newValue == .empty { shared.removeObject(forKey: "summary") } else { shared.set(try? JSONEncoder().encode(newValue), forKey: "summary") }
        }
    }

    /// El idioma elegido en la app, que puede no ser el del móvil.
    static func text(_ es: String, _ en: String) -> String { lang == "en" ? en : es }
}

/// Identificador del widget de resumen. No se puede cambiar: los que ya estuvieran puestos dejarían de funcionar.
let summaryWidgetKind = "SummaryWidget"
