# Расписание для iPhone (приложение + виджеты)

Уроки по 40 минут, перемены по 5 минут, начало в 08:00. Виджеты: экран «Домой» (малый и средний) и экран блокировки.

Нужен Mac с Xcode 15+ (собрать iOS-приложение иначе нельзя).

```bash
brew install xcodegen
cd ios && xcodegen        # создаст Raspisanie.xcodeproj
open Raspisanie.xcodeproj
```

В Xcode: для обоих таргетов выберите свою Team (Signing & Capabilities), подключите iPhone, нажмите Run.
Затем на экране «Домой»: удерживать → «+» → «Расписание».

Предметы и время меняются в `Shared/Schedule.swift`.
