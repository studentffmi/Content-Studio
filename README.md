# Content Studio

[Відкрити планер](https://studentffmi.github.io/Content-Studio/) · [Консоль Firebase](https://console.firebase.google.com/project/studio-planer-d17bb/overview)

Публічно доступна сторінка входу. Записи зберігаються у Firestore. Відкрити планер може власниця після входу через Google та перевірки доступу сервером. Сеанс прив’язаний до вкладки, постійний дисковий кеш Firestore вимкнено. Для входу й синхронізації потрібен інтернет.

## Як імпортувати план

1. Увійди через Google дозволеним обліковим записом.
2. У налаштуваннях вибери перший день плану та натисни «Імпортувати JSON».
3. Вибери приватний файл і перевір кількість записів та дати перед підтвердженням. Якщо файлом уже користувалася, повторний імпорт створить дублікати.

Для резервної копії вибери «Резервна копія». Дати з резервної копії зберігаються під час імпорту. Файл містить тексти, зберігай його приватно. У разі одночасної зміни одного запису з двох пристроїв збережеться остання версія.

## Конфігурація

- Вебзастосунок `content studio` зареєстровано в проєкті `studio-planer-d17bb`. Публічна вебконфігурація міститься в [config.js](./config.js). Не додавай до репозиторію ключі сервісних акаунтів, адресу власниці або JSON із планом.
- У Firebase Authentication увімкнено Google. Для GitHub Pages дозволено домен `studentffmi.github.io`.
- База Cloud Firestore Standard `(default)` розташована в регіоні `europe-central2` (Варшава). Записи лежать за шляхом `studios/{uid}/items/{itemId}`.
- [Правила Firestore](./firestore.rules) перевіряють провайдера Google, підтверджену адресу, UID у шляху, дозволені поля і час запису. Інший акаунт може пройти автентифікацію в Google, але отримає відмову у доступі до планера.
- Приватний документ `settings/owner` має рядкове поле `email` із точною дозволеною адресою. Лише адміністратор може налаштувати його у Firebase. Без цього документа доступ закрито. Для додаткової прив’язки до одного UID можна додати рядкове поле `uid` зі значенням з Authentication → Users після перевірки першого входу.
- GitHub Pages використовує гілку `main`, каталог `/ (root)`. Правила Firestore розгортаються окремо від сайту.

## Тести

Для тестів потрібні Node.js 24, npm, Java 21 і Google Chrome. Тести використовують локальні емулятори Auth і Firestore та вигадані записи.

```sh
node --test tests/planner.test.mjs
npm install --ignore-scripts --no-save --no-package-lock @firebase/rules-unit-testing@latest playwright-core@latest
npx -y firebase-tools@latest emulators:exec --only firestore,auth --project demo-content-studio "node --test --test-concurrency=1 tests/firestore.test.mjs tests/browser.test.mjs"
```

GitHub Actions також запускає тести під час зміни коду або правил. Щоб після перевірки змін оновити правила в робочій базі, використовуй авторизований Firebase CLI.

```sh
npx -y firebase-tools@latest deploy --project studio-planer-d17bb --only firestore:rules --dry-run
npx -y firebase-tools@latest deploy --project studio-planer-d17bb --only firestore:rules
```
