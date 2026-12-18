<h1 align="center">MpeiApp</h1>

<p align="center">
  <strong>БАРС, почта, расписание, карта и виджеты — в кармане студента МЭИ.</strong><br />
  Неофициальное бесплатное приложение для Android и iOS.<br />
  Среди мобильных приложений для студентов МЭИ у MpeiApp самый широкий набор возможностей и охват устройств.
  Это единственное приложение в этой категории, которое уже несколько лет стабильно поддерживается и развивается.
</p>

<p align="center">
  <a href="https://play.google.com/store/apps/details?id=com.mpeiapp"><img src="./assets/images/releases/google-play-ru.svg" alt="Доступно в Google Play" width="135" /></a>
  <a href="https://apps.apple.com/ru/app/mpeiapp/id1618910681"><img src="./assets/images/releases/app-store-ru.svg" alt="Загрузите в App Store" width="120" /></a>
</p>

<p align="center">
  <a href="https://play.google.com/store/apps/details?id=com.mpeiapp"><img src="./assets/images/README/badges/android.svg" alt="Android 7.0 и новее · Google Play" /></a>
  <a href="https://apps.apple.com/ru/app/mpeiapp/id1618910681"><img src="./assets/images/README/badges/ios.svg" alt="iOS 15.6 и новее · App Store" /></a>
  <a href="LICENSE"><img src="./assets/images/README/badges/license.svg" alt="Лицензия MIT" /></a>
</p>

<p align="center">
  <a href="package.json"><img src="./assets/images/README/badges/react-native.svg" alt="React Native 0.88.1" /></a>
  <a href="package.json"><img src="./assets/images/README/badges/react.svg" alt="React 19.3.1" /></a>
  <a href="package.json"><img src="./assets/images/README/badges/typescript.svg" alt="TypeScript 6.0.3" /></a>
  <a href=".nvmrc"><img src="./assets/images/README/badges/node.svg" alt="Node.js 24" /></a>
</p>

<p align="center">
  <a href="https://github.com/TheKeeroll/MpeiApp-Public/actions/workflows/ci.yml"><img src="./assets/images/README/badges/ci.svg" alt="GitHub Actions · ветка dev" /></a>
  <a href="#проверки-и-доставка"><img src="./assets/images/README/badges/jest.svg" alt="819 тестов Jest" /></a>
  <a href="#проверки-и-доставка"><img src="./assets/images/README/badges/proxy-tests.svg" alt="93 теста proxy в релизе 2.6.0" /></a>
  <a href="#проверки-и-доставка"><img src="./assets/images/README/badges/swift-tests.svg" alt="13 Swift-тестов виджета в релизе 2.6.0" /></a>
</p>

<p align="center">
  <img src="./assets/images/README/cyber-fantasy-mpei-app-adventure.png" alt="Студентка с MpeiApp у главного корпуса МЭИ, снежный барс и кибердракон" width="640" /><br />
  <sub>Промо-арт</sub>
</p>

<p align="center">
  <img src="./assets/icons/dragons/playstore.png" alt="Иконка с драконом" width="46" />
  <img src="./assets/icons/cool/playstore.png" alt="Холодная иконка" width="46" />
  <img src="./assets/images/bars.webp" alt="Иконка со снежным барсом" width="46" />
  <img src="./assets/icons/gold/playstore.png" alt="Золотая иконка" width="46" />
  <img src="./assets/icons/matterial/playstore.png" alt="Материальная иконка" width="46" />
  <img src="./assets/icons/simple/playstore.png" alt="Минималистичная иконка" width="46" />
  <img src="./assets/images/crymat.webp" alt="Иконка корпуса МЭИ" width="46" />
  <img src="./assets/images/crysign.webp" alt="Иконка с логотипом МЭИ" width="46" />
</p>

<p align="center">
  <a href="#ключевые-особенности">Возможности</a> ·
  <a href="#скриншоты">Скриншоты</a> ·
  <a href="#технологический-стек">Стек</a> ·
  <a href="#архитектура">Архитектура</a> ·
  <a href="#проверки-и-доставка">Проверки</a> ·
  <a href="https://github.com/TheKeeroll/MpeiApp-Public/releases">Releases</a>
</p>

## Ключевые особенности

| Возможность | Что умеет приложение |
| --- | --- |
| **БАРС** | Оценки с деталями КМ и анализом дисциплин, пропуски с автоматическим подсчётом, зачётная книжка, стипендии, задания, книги, приказы и анкеты. |
| **Почта МЭИ (ОСЭП)** | Чтение и отправка писем с вложениями, ответы, черновики и работа с папками. Из списка писем можно перейти в Прометей и увидеть сумму расчётного листка. |
| **Вход в БАРС** | Двухфакторная аутентификация с выбором другого провайдера и заменой устаревшего временного кода. Восстановление сессии и отдельный экран, когда БАРС требует заполнить обязательные анкеты. |
| **Расписание** | Личное расписание и поиск по группе, преподавателю или аудитории, доступный и без входа. До пяти последних и пяти избранных расписаний для быстрого повторного просмотра. |
| **Виджеты** | Две недели расписания, выбор даты и возврат на сегодня без запуска приложения. Интерактивный iOS-виджет требует iOS 17+. |
| **3D-карта** | Места МЭИ и окрестностей, фильтры категорий, маршруты к выбранному месту или пользовательской точке. На Android — с 8.0. |
| **QR-сканер** | Авторегистрация на занятиях и других мероприятиях, где МЭИ использует QR-коды присутствия. |
| **Офлайн-доступ** | Данные БАРС и личное расписание сохраняются автоматически. Избранные расписания доступны офлайн после просмотра с сетью. Экспериментально — три последних входящих письма, открытых в MpeiApp, и их вложения размером менее 12 МБ каждое. |
| **Оформление** | Светлая, тёмная и системная темы, выбор цвета интерфейса, рамки QR-сканера и восемь иконок приложения, включая бесплатную с барсом. На Android доступны AMOLED, «Цвета системы» с Android 12 и тематические иконки с Android 13. |
| **Сезонные эффекты** | Сезонные и праздничные анимации можно выбрать вручную или автоматически по календарю. Для эффектов требуется от 4 ГБ оперативной памяти. |
| **Обновления** | Проверка Google Play / App Store после загрузки основного интерфейса, актуальный список изменений и переход в магазин. |

## Скриншоты

Оценки | Почта МЭИ и Прометей | Разделы БАРС | Вход с 2ФА
--- | --- | --- | ---
<img src="./assets/images/README/store-screenshots/marks.jpg" alt="Оценки, текущие баллы и формы аттестации в БАРС" width="220" /> | <img src="./assets/images/README/store-screenshots/mail-prometheus.jpg" alt="Входящие письма ОСЭП с кнопкой перехода в Прометей" width="220" /> | <img src="./assets/images/README/store-screenshots/bars-sections.jpg" alt="Данные студента и меню разделов БАРС" width="220" /> | <img src="./assets/images/README/store-screenshots/second-factor.jpg" alt="Ввод кода второго фактора и выбор другого провайдера" width="220" />

Расписание | Виджет расписания | Карта и категории | Маршруты
--- | --- | --- | ---
<img src="./assets/images/README/store-screenshots/schedule.jpg" alt="Занятия на выбранный день и поиск другого расписания" width="220" /> | <img src="./assets/images/README/store-screenshots/schedule-widget.jpg" alt="Интерактивный виджет расписания на экране «Домой» iPhone" width="220" /> | <img src="./assets/images/README/store-screenshots/map-overview.jpg" alt="Карта МЭИ с фильтрами мест по категориям" width="220" /> | <img src="./assets/images/README/store-screenshots/route-selection.jpg" alt="Варианты маршрута на карте" width="220" />

Зачётная книжка | Пропуски занятий | QR-сканер и авторегистрация | Стипендии
--- | --- | --- | ---
<img src="./assets/images/README/record-book.png" alt="Итоговые оценки в зачётной книжке" width="220" /> | <img src="./assets/images/README/store-screenshots/absences.jpg" alt="Пропуски по дисциплинам и сводка пропущенных часов" width="220" /> | <img src="./assets/images/README/qr-autoregistration.png" alt="Авторегистрация по QR-коду" width="220" /> | <img src="./assets/images/README/stipends.png" alt="Сведения о стипендиях" width="220" />

## Реклама и DragoNet

MpeiApp остаётся бесплатным. Реклама и интеграция с DragoNet помогают покрывать расходы на разработку и инфраструктуру, чтобы приложение можно было и дальше поддерживать, выпуская обновления и сохраняя доступным в магазинах. Активная подписка DragoNet отключает рекламу в приложении и открывает связанные с ней преимущества.

Согласия на персонализацию и передачу геолокации разделены, доступны для изменения в «Прочее» и учитываются рекламными запросами. Подтверждение совершеннолетия обязательно для включения персонализации; доступ к геолокации дополнительно зависит от разрешения ОС. Токены лояльности используются для оформления, дополнительных возможностей и локального отключения рекламы.

## Технологический стек

<!-- project:stack:start -->
| Область | Технологии и назначение |
| --- | --- |
| **Клиент** | TypeScript 6.0.3, React 19.3.1, React Native 0.88.1; общий код Android и iOS. |
| **Интерфейс** | React Native Paper, React Navigation 7, Reanimated 4.7.1, Worklets 0.13.1, Gesture Handler, Safe Area Context, Lottie и Vector Icons. |
| **Состояние и хранение** | Redux Toolkit для учебных данных и статусов разделов; MMKV для локального кеша, настроек, последних и избранных расписаний. |
| **Разбор данных** | Отдельные HTML/JSON-парсеры; самостоятельный HTTPS-клиент расписаний с отменой и ограничением времени поиска. |
| **Нативные возможности** | Яндекс Карты через react-native-yamap, Vision Camera для QR, геолокация и смена иконок. |
| **Виджеты** | Android: Java, AppWidgetProvider и RemoteViews. iOS: Swift, WidgetKit, App Intents и общий App Group. |
| **Реклама** | React Native-плагин Yandex Mobile Ads 8.8.0; медиация BIGO Ads и VK Реклама; inline, sticky и rewarded. |
| **DragoNet proxy** | Node.js 24, TypeScript, Fastify, Zod, SQLite / better-sqlite3; HTTPS и systemd на VPS. |
| **Инструменты** | Yarn Classic и lockfiles, Metro, patch-package; Gradle для Android, SwiftPM, CocoaPods и Xcode для iOS. |
<!-- project:stack:end -->

Версии зависимостей и команды: [клиент](package.json), [proxy](vpn-subscription-proxy/package.json).

Версии в чипах и этой таблице генерируются из package.json, .nvmrc, Gradle и Podfile.
`yarn docs:sync` обновляет их; `yarn test:ci` также автоматически записывает число
пройденных тестов из полного результата Jest. В CI проверяется актуальность
сгенерированных файлов. Частичный или неуспешный прогон счётчик не меняет.
Исторические результаты proxy и Swift относятся к 2.6.0.
[Устройство генератора README](docs/readme-metadata.md).

## Архитектура

```mermaid
flowchart TB
    App["MpeiApp · React Native"] <-->|"HTTPS · HTML / JSON"| MPEI["БАРС и расписания МЭИ"]
    App <-->|"HTTPS · OWA"| Mail["Почта МЭИ · ОСЭП"]
    App <-->|"Кеш и настройки"| Storage["MMKV и файловый кеш · устройство"]
    App -->|"Снимок расписания"| Widgets["WidgetKit / RemoteViews"]
    App <-->|"verify / demo"| Proxy["DragoNet HTTPS proxy · VPS"]
    Proxy <-->|"API панели"| Panel["S-UI"]
```

**БАРС и загрузка данных.** [Слой API](src/API) управляет авторизацией и сессией, разбирает ответы систем МЭИ [отдельными парсерами](src/API/Parsers) и передаёт результат в Redux. Минимально необходимые данные загружаются прежде второстепенных разделов; [сервис прогресса](src/Loading) показывает этапы, а разделы поддерживают собственный повтор загрузки. Отмена запросов и проверка поколения сессии защищают состояние от запоздалых ответов после выхода или смены аккаунта. Блокировка обязательными анкетами обрабатывается отдельно от неверного пароля, без потери успешной авторизации.

**Почта МЭИ.** Приложение обращается к ОСЭП напрямую по HTTPS. Можно использовать данные аккаунта БАРС или войти с отдельным почтовым аккаунтом. Для ящиков старого образца доступны счётчик непрочитанных писем и переход в веб-почту. [Почтовый клиент](src/Mail).

**Состояние и офлайн.** Экраны БАРС используют Redux-состояния загрузки, ошибки и офлайн-данных. MMKV хранит кеш, настройки, согласия и данные лояльности. Сохранённые вложения хранятся в файловом кеше. Кеширование избранных расписаний и почты настраивается в «Прочее» → «Настройки» → «Кэширование для офлайн-доступа».

**Поиск расписаний.** [Правила и хранение](docs/schedule-search.md), [HTTPS-клиент](src/API/ScheduleClient.ts) использует выбранный профиль браузера без cookies и токенов БАРС. Полный справочник кандидатов проверяется и ранжируется; короткий запрос может последовательно проверить несколько расписаний. Запросы ограничены по времени и отменяются при уходе с экрана или смене аккаунта. [Локальная библиотека](src/Schedule/ScheduleSearchLibrary.ts) хранит по пять последних и избранных записей; ФИО сокращаются только при отображении.

**Нативные виджеты.** [Общий слой сериализации и синхронизации](src/Widgets) формирует снимок расписания на две недели. На iOS bridge публикует его в App Group и обновляет WidgetKit timeline; на Android — в нативное хранилище для RemoteViews. Московская полночь, смена недели, возврат из фона и выход из аккаунта учитываются при синхронизации. Нативное представление и интерактивные кнопки реализованы отдельно для каждой платформы.

**Реклама и привилегии.** Модули [Ads](src/Ads), [Loyalty](src/Loyalty) и [Vpn](src/Vpn) разделяют рекламные размещения, локальные покупки и эффективный статус подписки. Загрузка рекламы учитывает видимость экрана, положение баннера и фон приложения; rewarded готовится при видимости блока или явном действии пользователя. Изменение согласий сбрасывает старые рекламные сессии. Временные привилегии DragoNet сохраняют реальный локальный баланс и покупки, а технический сбой проверки не приравнивается к немедленному отзыву подписки.

**Граница DragoNet proxy.** Мобильный клиент получает результат verify/demo от [отдельного сервиса](vpn-subscription-proxy), а тот обращается к S-UI. Token панели, TLS-ключи и HMAC-ключ cooldown остаются на VPS. SQLite хранит HMAC-идентификаторы для ограничения повторной выдачи demo; reservation сохраняется при неопределённом ответе панели, чтобы повтор запроса не создал второй пробный доступ. Запуск проверяет DNS и TLS-материал, а journal помогает разбирать отказы без записи персональных ссылок и серверных секретов.

**Сопровождение интеграций.** [patch-package-патчи](patches) сохраняют необходимые исправления нативных библиотек, включая lifecycle баннеров, взаимодействие карты с React Native и смену Android-иконок. Поведение внешних HTML-страниц проверяется на fixtures, а разбор обновлений магазинов изолирован от университетской сессии и не блокирует запуск приложения.

## Проверки и доставка

<!-- project:tests:start -->
Клиент: **819 тестов Jest в 70 наборах** — результат последнего полного успешного прогона.
<!-- project:tests:end -->

Для proxy и модели iOS-виджета зафиксированная база релиза 2.6.0 — **93 теста** и **13 Swift-тестов** соответственно. Чип CI ведёт к результатам workflow ветки `dev`.

| Уровень | Что проверяется |
| --- | --- |
| **TypeScript / Jest** | Парсеры и обезличенные fixtures, вход с 2ФА, анкеты, почта и офлайн-кеш, состояния загрузки, расписания, интерфейс, видимость рекламы, согласия и проверка обновлений. |
| **Proxy / Node test runner** | HTTP-контракт, валидация, ошибки upstream, rate limit, SQLite / cooldown, TLS discovery и сценарии установщика с изолированными зависимостями. |
| **Нативные модели** | Swift Package для календаря/данных iOS-виджета; отдельный быстрый JVM-тест календаря, размеров и страниц Android-виджета. |
| **GitHub Actions** | Четыре основные jobs: mobile quality, Metro smoke, Android debug APK и proxy quality. Фильтры путей исключают ненужные прогоны; push тега включает все проверки. |
| **Xcode Cloud** | Установка по lockfiles, генерация клиентской конфигурации из Secret variables, Release Archive, общий build number app/widget и доставка в TestFlight / App Store Connect. |
| **GitHub Releases** | Тег вида `vX.Y.Z` на ветке `v2` запускает подготовку черновика с изменениями и ссылками на магазины. К релизу прикладываются APK, подписанные локально. |

Основные команды:

```bash
yarn typecheck
yarn test:ci
npm --prefix vpn-subscription-proxy run typecheck
npm --prefix vpn-subscription-proxy test
node scripts/test-android-widget.cjs
# На macOS:
swift test --package-path ios/ScheduleWidgetCore
```

Тесты с подменёнными нативными SDK и сетевыми ответами дополняются сборками и проверкой на эмуляторах и реальных устройствах.

Подробности сопровождения: [CI](docs/v2.6.0-stage-7-ci.md), [Xcode Cloud](ios/ci_scripts/README.md), [медиация](docs/ads-mediation.md), [установка proxy](vpn-subscription-proxy/README.md) и [обновление VPS](vpn-subscription-proxy/UPDATING.md).

## Disclaimer

**MpeiApp — независимое неофициальное приложение для студентов МЭИ.**

Разработчик ранее обучался в МЭИ, но сейчас никак с вузом не связан. Поэтому он может, но не обязан отвечать на вопросы о МЭИ, которые не относятся к приложению!

Мы не можем гарантировать бесперебойную работу или абсолютную безопасность приложения и не несём ответственности за проблемы, связанные с его использованием. Приложение предоставляется **as is**.

## Обратная связь

Если вы столкнулись с проблемой при использовании MpeiApp, хотите предложить улучшение или помочь проекту:

- [Сообщество ВКонтакте](https://vk.ru/mpeiapp)
- [Личный Telegram разработчика (DragonSavA)](https://t.me/DragonSavA)
