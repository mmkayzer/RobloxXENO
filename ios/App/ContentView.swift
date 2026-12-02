import SwiftUI

struct ContentView: View {
    @State private var day = {
        let wd = Schedule.calendar.component(.weekday, from: Date())
        return wd == 1 ? 2 : wd
    }()

    private func time(_ d: Date) -> String {
        let f = DateFormatter()
        f.dateFormat = "HH:mm"
        f.timeZone = Schedule.calendar.timeZone
        return f.string(from: d)
    }

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Picker("День", selection: $day) {
                        ForEach(2...7, id: \.self) { Text(Schedule.dayNames[$0]).tag($0) }
                    }
                    .pickerStyle(.segmented)
                }
                Section("Уроки 40 мин, перемены 5 мин") {
                    let names = Schedule.days[day] ?? []
                    ForEach(Array(names.enumerated()), id: \.offset) { i, name in
                        let s = Schedule.startMin + i * (Schedule.lessonMin + Schedule.breakMin)
                        HStack {
                            Text("\(i + 1)").foregroundStyle(.secondary).frame(width: 24)
                            Text(name).fontWeight(.semibold)
                            Spacer()
                            Text(String(format: "%02d:%02d – %02d:%02d", s / 60, s % 60,
                                        (s + 40) / 60, (s + 40) % 60))
                                .monospacedDigit().foregroundStyle(.secondary)
                        }
                    }
                }
                Section("Виджеты") {
                    Text("Удерживайте экран «Домой» → «+» → «Расписание». Есть виджеты для экрана «Домой» и для экрана блокировки.")
                        .font(.footnote).foregroundStyle(.secondary)
                }
            }
            .navigationTitle("Моё расписание")
        }
    }
}
