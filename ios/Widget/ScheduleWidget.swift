import SwiftUI
import WidgetKit

struct Entry: TimelineEntry {
    let date: Date
    let phase: Schedule.Phase
}

struct Provider: TimelineProvider {
    func placeholder(in context: Context) -> Entry { Entry(date: .now, phase: Schedule.phase(at: .now)) }
    func getSnapshot(in context: Context, completion: @escaping (Entry) -> Void) { completion(placeholder(in: context)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<Entry>) -> Void) {
        let now = Date()
        let dates = [now] + Schedule.changeDates(from: now)
        let entries = dates.map { Entry(date: $0, phase: Schedule.phase(at: $0)) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

struct WidgetView: View {
    @Environment(\.widgetFamily) var family
    let entry: Entry

    var title: String {
        switch entry.phase {
        case .off: return "Выходной"
        case .before: return "До школы"
        case .lesson(let n, _, _, _, _): return "Урок \(n)"
        case .rest: return "Перемена"
        case .finished: return "Уроки закончились"
        }
    }
    var main: String {
        switch entry.phase {
        case .off, .finished: return ""
        case .before(let f, _): return f
        case .lesson(_, let name, _, _, _): return name
        case .rest(let next, _, _): return "Дальше: \(next)"
        }
    }
    var sub: String? {
        if case .lesson(_, _, let next, _, _) = entry.phase { return next.map { "Потом: \($0)" } ?? "Последний урок!" }
        return nil
    }
    var range: ClosedRange<Date>? {
        switch entry.phase {
        case .before(_, let s): return entry.date...s
        case .lesson(_, _, _, _, let e): return entry.date...e
        case .rest(_, _, let e): return entry.date...e
        default: return nil
        }
    }
    var tint: Color { if case .rest = entry.phase { return .orange }; return .blue }

    var body: some View {
        switch family {
        case .accessoryInline:
            Text(range == nil ? title : "\(title): \(main)")
        case .accessoryRectangular:
            VStack(alignment: .leading) {
                Text(title).font(.caption2).foregroundStyle(.secondary)
                Text(main).font(.headline).lineLimit(1)
                if let r = range { Text(timerInterval: r, countsDown: true).monospacedDigit() }
            }.frame(maxWidth: .infinity, alignment: .leading)
        default:
            VStack(alignment: .leading, spacing: 4) {
                Text(title.uppercased()).font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                if !main.isEmpty {
                    Text(main).font(family == .systemSmall ? .headline : .title2.bold()).lineLimit(2).minimumScaleFactor(0.7)
                }
                if let r = range {
                    Text(timerInterval: r, countsDown: true).font(.title.bold()).monospacedDigit().foregroundStyle(tint)
                }
                if let s = sub { Text(s).font(.footnote).foregroundStyle(.secondary).lineLimit(1) }
                Spacer(minLength: 0)
            }.frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        }
    }
}

struct ScheduleWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ScheduleWidget", provider: Provider()) { entry in
            WidgetView(entry: entry).containerBackground(.background, for: .widget)
        }
        .configurationDisplayName("Расписание")
        .description("Текущий урок, перемена и таймер до конца.")
        .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryInline])
    }
}

@main
struct ScheduleWidgetBundle: WidgetBundle {
    var body: some Widget { ScheduleWidget() }
}
