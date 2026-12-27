import SwiftUI
import WidgetKit

// SIN COMPILAR: escrito sin Mac. No está en el proyecto de Xcode; los pasos están en docs/movil.md, «Bloqueo y widgets en iOS».

@main
struct VeloraWidgets: WidgetBundle {
    var body: some Widget {
        QuickWidget()
        SummaryWidget()
    }
}

private let brand = Color(red: 0, green: 119 / 255, blue: 182 / 255)

private extension View {
    /// Obligatorio desde iOS 17; antes, el fondo lo pone el propio widget.
    @ViewBuilder
    func widgetBackground() -> some View {
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { Color(.systemBackground) }
        } else {
            padding().frame(maxWidth: .infinity, maxHeight: .infinity).background(Color(.systemBackground))
        }
    }
}

// MARK: - Accesos rápidos

private struct QuickEntry: TimelineEntry {
    let date: Date
}

private struct QuickProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuickEntry { QuickEntry(date: Date()) }
    func getSnapshot(in context: Context, completion: @escaping (QuickEntry) -> Void) { completion(QuickEntry(date: Date())) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<QuickEntry>) -> Void) {
        completion(Timeline(entries: [QuickEntry(date: Date())], policy: .never))
    }
}

struct QuickWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "QuickWidget", provider: QuickProvider()) { _ in QuickView().widgetBackground() }
            .configurationDisplayName(DeviceStore.text("Accesos rápidos", "Quick actions"))
            .description(DeviceStore.text("Apunta un gasto o un ingreso, o escanea un ticket.", "Add an expense or income, or scan a receipt."))
            // El tamaño pequeño solo admite un botón.
            .supportedFamilies([.systemMedium])
    }
}

private struct QuickView: View {
    var body: some View {
        HStack(spacing: 8) {
            ForEach(QuickAction.allCases, id: \.self) { action in
                Link(destination: action.link) {
                    VStack(spacing: 8) {
                        Image(systemName: action.icon).font(.title2).foregroundColor(brand)
                        Text(action.label).font(.subheadline.weight(.medium)).foregroundColor(.primary).lineLimit(1).minimumScaleFactor(0.8)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color(.secondarySystemBackground))
                    .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
                }
                .accessibilityLabel(action.spokenLabel)
            }
        }
    }
}

private extension QuickAction {
    var icon: String {
        switch self {
        case .expense: return "minus.circle.fill"
        case .income: return "plus.circle.fill"
        case .scan: return "doc.text.viewfinder"
        }
    }

    var label: String {
        switch self {
        case .expense: return DeviceStore.text("Gasto", "Expense")
        case .income: return DeviceStore.text("Ingreso", "Income")
        case .scan: return DeviceStore.text("Escanear", "Scan")
        }
    }

    var spokenLabel: String {
        switch self {
        case .expense: return DeviceStore.text("Apuntar un gasto", "Add an expense")
        case .income: return DeviceStore.text("Apuntar un ingreso", "Add income")
        case .scan: return DeviceStore.text("Escanear un ticket", "Scan a receipt")
        }
    }
}

// MARK: - Resumen del mes

private struct SummaryEntry: TimelineEntry {
    let date: Date
    let summary: SummaryData
}

/// No pide nada a nadie: enseña lo que la web dejó al abrir la app, que es quien avisa cuando cambia.
private struct SummaryProvider: TimelineProvider {
    func placeholder(in context: Context) -> SummaryEntry { SummaryEntry(date: Date(), summary: .empty) }
    func getSnapshot(in context: Context, completion: @escaping (SummaryEntry) -> Void) {
        completion(SummaryEntry(date: Date(), summary: DeviceStore.summary))
    }
    func getTimeline(in context: Context, completion: @escaping (Timeline<SummaryEntry>) -> Void) {
        completion(Timeline(entries: [SummaryEntry(date: Date(), summary: DeviceStore.summary)], policy: .never))
    }
}

struct SummaryWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: summaryWidgetKind, provider: SummaryProvider()) { entry in
            SummaryView(summary: entry.summary).widgetBackground()
        }
        .configurationDisplayName(DeviceStore.text("Resumen del mes", "Month summary"))
        .description(DeviceStore.text(
            "Lo que has gastado este mes y el dinero que tienes. Los importes van ocultos hasta que elijas verlos.",
            "What you’ve spent this month and the money you have. Amounts are hidden until you choose to show them."
        ))
        // Sin los tamaños de la pantalla de bloqueo, a propósito.
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

private struct SummaryView: View {
    let summary: SummaryData

    var body: some View {
        if summary.account == nil || (summary.showAmounts && summary.figures == nil) {
            Text(DeviceStore.text("Abre Velora para ver aquí tu resumen", "Open Velora to see your summary here"))
                .font(.subheadline)
                .foregroundColor(.secondary)
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        } else {
            VStack(alignment: .leading, spacing: 6) {
                row(summary.figures?.spentLabel ?? DeviceStore.text("Gastos de este mes", "This month’s expenses"), summary.figures?.spent)
                row(summary.figures?.balanceLabel ?? DeviceStore.text("Todo tu dinero", "All your money"), summary.figures?.balance)
                Spacer(minLength: 0)
                Text(note).font(.caption2).foregroundColor(.secondary).lineLimit(2).minimumScaleFactor(0.8)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .accessibilityElement(children: .combine)
        }
    }

    private var note: String {
        guard let date = summary.figures?.date else { return DeviceStore.text("Ocultos: se activan en Ajustes", "Hidden: turn on in Settings") }
        return DeviceStore.text("Datos del \(date)", "As of \(date)")
    }

    private func row(_ label: String, _ amount: String?) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(label).font(.caption).foregroundColor(.secondary).lineLimit(1).minimumScaleFactor(0.8)
            Text(amount ?? "••••")
                .font(.headline.monospacedDigit())
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                // Con el móvil bloqueado, iOS lo tapa.
                .privacySensitive()
                .accessibilityLabel(amount ?? DeviceStore.text("Importe oculto", "Hidden amount"))
        }
    }
}
