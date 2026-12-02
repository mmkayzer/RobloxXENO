import Foundation

/// Расписание: уроки по 40 минут, перемены по 5 минут, начало в 08:00 (Ташкент).
enum Schedule {
    static let lessonMin = 40
    static let breakMin = 5
    static let startMin = 8 * 60

    /// 1 = Вс, 2 = Пн ... 7 = Сб (Calendar.weekday)
    static let days: [Int: [String]] = [
        2: ["Час будущего", "Физика", "Биология", "Геометрия", "Литература", "Алгебра"],
        3: ["Англ. яз", "Физ-ра", "Биология", "Узб. яз", "Химия", "Tarbiya"],
        4: ["Геометрия", "Литература", "Информатика", "Рус. яз", "Ист. Узб.", "География"],
        5: ["Англ. яз", "Химия", "Узб. яз", "Алгебра", "Мир. история", "Узб. яз"],
        6: ["Техн.", "Информатика", "Черчение", "Физика", "География", "Алгебра"],
        7: ["Ист. Узб.", "Физ-ра", "Англ. яз", "Гос. права", "Рус. яз"],
    ]
    static let dayNames = ["", "Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"]

    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = TimeZone(identifier: "Asia/Tashkent")!
        c.locale = Locale(identifier: "ru_RU")
        return c
    }()

    enum Phase {
        case off
        case before(first: String, start: Date)
        case lesson(n: Int, name: String, next: String?, start: Date, end: Date)
        case rest(next: String, start: Date, end: Date)
        case finished
    }

    struct Slot { let n: Int; let name: String; let start: Date; let end: Date }

    static func slots(on date: Date) -> [Slot] {
        let day = calendar.startOfDay(for: date)
        let wd = calendar.component(.weekday, from: day)
        return (days[wd] ?? []).enumerated().map { i, name in
            let s = day.addingTimeInterval(Double(startMin + i * (lessonMin + breakMin)) * 60)
            return Slot(n: i + 1, name: name, start: s, end: s.addingTimeInterval(Double(lessonMin) * 60))
        }
    }

    static func phase(at date: Date) -> Phase {
        let list = slots(on: date)
        guard let first = list.first, let last = list.last else { return .off }
        if date < first.start { return .before(first: first.name, start: first.start) }
        for (i, s) in list.enumerated() {
            if date >= s.start && date < s.end {
                return .lesson(n: s.n, name: s.name, next: i + 1 < list.count ? list[i + 1].name : nil,
                               start: s.start, end: s.end)
            }
            if i + 1 < list.count, date >= s.end, date < list[i + 1].start {
                return .rest(next: list[i + 1].name, start: s.end, end: list[i + 1].start)
            }
        }
        return date >= last.end ? .finished : .off
    }

    /// Моменты, когда состояние меняется (для таймлайна виджета).
    static func changeDates(from date: Date, days count: Int = 3) -> [Date] {
        var out: [Date] = []
        let day0 = calendar.startOfDay(for: date)
        for d in 0..<count {
            let day = calendar.date(byAdding: .day, value: d, to: day0)!
            out.append(day)
            for s in slots(on: day) { out += [s.start, s.end] }
        }
        return out.filter { $0 > date }.sorted()
    }
}
