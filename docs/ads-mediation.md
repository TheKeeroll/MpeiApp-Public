# Рекламная медиация

MpeiApp 2.7.0 использует React Native-плагин **8.7.0**, Yandex Mobile Ads, BIGO Ads и VK Рекламу.
[Релиз плагина](https://github.com/yandexmobile/yandex-ads-react-native-plugin/releases/tag/8.7.0).

## Версии и установка

| Компонент | Android | iOS |
| --- | --- | --- |
| RN-плагин `yandex-mobile-ads` | 8.7.0 | 8.7.0 |
| Нативный Yandex SDK | 8.7.0, `strictly` | 8.8.0, SwiftPM |
| Адаптер BIGO | `mobileads-bigoads:6.2.0.0` | `BigoADSYandexMobileAdsAdapters` 6.1.0.2 |
| Адаптер VK | `mobileads-mytarget:5.51.2.3` | `MyTargetYandexMobileAdsAdapters` 5.46.0.2 |

Android получает SDK и адаптеры из Maven-репозитория Яндекса в `allprojects.repositories`.
Указанные версии адаптеров собраны для SDK 8.7.0 из RN-плагина.
[Интеграция Android](https://ads.yandex.com/helpcenter/ru/dev/android/quick-start#app-setup),
[POM BIGO](https://ads.maven.yandex.net/com/yandex/ads/mediation/mobileads-bigoads/6.2.0.0/mobileads-bigoads-6.2.0.0.pom),
[POM VK](https://ads.maven.yandex.net/com/yandex/ads/mediation/mobileads-mytarget/5.51.2.3/mobileads-mytarget-5.51.2.3.pom).

После `yarn install --frozen-lockfile` цель MpeiApp компилирует iOS-мост из установленного
npm-пакета и связывает его с тремя продуктами SwiftPM. Медиация 8.8.0 включает оба нужных
адаптера. CocoaPods устанавливает остальные нативные модули из `Podfile.lock`.
[Манифест медиации](https://github.com/yandexmobile/yandex-ads-sdk-mediation-ios/blob/8.8.0/Package.swift),
[переход на SwiftPM](https://ads.yandex.com/helpcenter/ru/dev/ios/quick-start-mm#cocoa-to-spm),
[сборка Xcode Cloud](../ios/ci_scripts/README.md).

## Патч и данные пользователя

[Патч 8.7.0](../patches/yandex-mobile-ads+8.7.0.patch) сохраняет Android-защиты
баннера при Fabric mount/unmount, clipping/reattach, отложенной загрузке и событиях
после уничтожения view. Исходный `YandexBannerView.kt` в npm-пакетах 8.6.0 и 8.7.0
совпадает; upstream-обработка жестов сохранена.

На iOS upstream перенёс `LocationFactory` в `ios/Sources/Swift/Utils/Factory/`
и уже использует `RCTConvert.double`, поэтому прежний обход `clLocationDegrees`
удалён из патча. Перед созданием `Location` приложение проверяет конечность обеих
координат и диапазоны широты/долготы в [AdTargeting](../src/Ads/AdTargeting.ts)
и [MapRegion](../src/Common/MapRegion.ts).

Список сетей в окне персонализации — Yandex, BIGO и VK. Прежние ограничения
согласия, совершеннолетия, ATT и отдельного разрешения передачи геолокации
сохранены; см. [реализацию настроек](v2.6.0-stage-12-ad-privacy.md).
Удаление SDK из приложения и конфигурация медиации в рекламном кабинете —
отдельные действия: состояние кабинета проверяет владелец.

## SKAdNetwork

Сверка 10.12.2026 дала **257 уникальных ID**, на 26 больше прежнего списка. В него входят
оба ID VK и весь опубликованный список BIGO. [Список Яндекса](https://ads.yandex.com/helpcenter/ru/dev/ios/skadnetwork),
[список BIGO](https://d2id3bjxkfvtsj.cloudfront.net/bigo-ads-doc-external/ios/docs_integration.md).

## Проверки 2.7.0

На Pixel 8 Pro в Android release x86_64 с R8 отобразился inline-баннер Яндекса
на экране входа в почту. После просмотра демо-ролика счётчик просмотров вырос на один,
а баланс лояльности на 10 токенов. Панель SDK 8.7.0 подтвердила интеграцию BIGO и VK.
Для воспроизведения подходят [официальные демо-блоки](https://ads.yandex.com/helpcenter/en/dev/android/demo-blocks).

## Проверки 2.6.1

На Windows прошли typecheck, полный Jest-прогон, production JS-бандл iOS
и применение нового патча к установленному npm-пакету 8.6.0. В Android
`releaseRuntimeClasspath` разрешены целевые SDK/адаптеры; Chartboost и legacy
`exoplayer-core` отсутствуют. Полный Android Release/R8 собран для всех четырёх ABI;
APK имеет версию 2.6.1 (83), Chartboost отсутствует и в R8 mapping.
Владелец подтвердил успешный Xcode Cloud Build/Archive **17** и восстановил
реальный Podfile.lock из лога; результат сохранён в `900e219`. Итоговая сборка
**18** с этими зависимостями принята тестировщиками. Версия **2.6.1 опубликована
15.11.2026** в App Store и Google Play; см. [итоги выпуска](v2.6.1-release.md).
Актуальные клиентские показатели генерируются в README.

При последующих изменениях проверять на обеих платформах: integration debugger и тестовые блоки BIGO/VK,
inline/sticky/rewarded, закрытие, фон/foreground, unmount и повторные показы;
отказ/согласие, ATT и запрет координат без полного набора разрешений.
Тестовые unit ID не должны попадать в production-конфигурацию.
