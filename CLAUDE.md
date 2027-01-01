# Lyshka Hub: заметки для Claude

Telegram Mini App «Lyshka Hub» с ботом. Владелец работает один: коммить и пушить **сразу в `main`**, коммиты пиши на русском. Весь интерфейс на русском.

## Стек и структура
- `backend/`: NestJS 11, Prisma 5 + PostgreSQL, бот на telegraf, cron через `@nestjs/schedule`.
- `frontend/`: React 19, Vite, Tailwind v4 (через `@tailwindcss/vite`, конфиг в `src/index.css`), `@twa-dev/sdk`. Роутера нет: экран выбирается в `App.tsx` по `activeApp.slug`.
- `connector/`: локальный Node-скрипт (порт 18734), который фоном присылает рейтинг CS2 через Steam GC. Запускается на домашнем ПК (`start-cs2-connector.cmd`, автозапуск включается на его странице). Тесты: `npm --prefix connector test`.
- `docker-compose.yml`: db, backend, frontend (nginx :8080), tunnel (cloudflared, URL пишет в `/shared/webapp_url`). Backend при старте выполняет `prisma migrate deploy` (`backend/docker/entrypoint.sh`).
- Корневой `.env`: `TELEGRAM_BOT_TOKEN`, `ADMIN_IDS`, `STEAM_API_KEY`, `WEBAPP_URL`/`CLOUDFLARE_TUNNEL_TOKEN`.

## Как устроены «приложения»
- Каталог приложений сидится в `backend/src/apps/apps.service.ts`: `meds`, `cats`, `games`, `rates`, `gifts`, `debts`, `shopping`, `admin` (admin системное). Доступ выдаётся через `UserAppGrant`. Админам из `ADMIN_IDS` доступно всё.
- Авторизация: каждый запрос — это `POST` с `initData` в теле. Контроллер вызывает `authService.authenticateApp(initData, slug)`. GET-запросов к API нет.
- Модули бэкенда по приложениям: `src/meds`, `src/cats`, `src/games` (Steam API + инвентарь + CS2), `src/rates` (курс вывода: Visa USD → EUR × покупка EUR в Приорбанке по карте; другие курсы нигде не показывать; планка на покупку EUR; «лучше/хуже» — только по итогу в BYN; история по дням в `PayoutDay`, лучшие дни месяцев — `rates.history.ts` и `RatesHistory.tsx`), `src/gifts` (люди и идеи подарков; список личный, админ может смотреть чужие через `ownerId` только на чтение), `src/debts` (долги: операции `lent/repaid/borrowed/returned` в копейках, остаток считается по истории для каждой валюты отдельно; плюс — должны мне, минус — должен я; список виден только владельцу), `src/shopping` (покупки: важность `urgent/soon/normal/someday` задаёт срок и частоту напоминаний, всё в `shopping.priority.ts`; cron каждые 15 минут шлёт одно сообщение по `nextRemindAt`; список у каждого свой; slug `buy` занят удалённым старым приложением), `src/admin`. Напоминания о таблетках находятся в `src/reminders` (cron каждые 15 минут).
- Фронт: все запросы и типы лежат в `frontend/src/api/client.ts` (`api.*`). Экраны в `frontend/src/screens/*App.tsx`. Таблетки разбиты на `MedsApp` (общее состояние `useMedsData`), `HomeScreen`, `HistoryScreen` и `SettingsScreen` (вкладка «Препараты»).

## Таблетки (meds): важные детали
- `Medication.active=false` означает паузу. Удаление (`POST /meds/:id/delete`) **сохраняет историю**: у `MedicationIntake` поля `medicationId` nullable (`onDelete: SetNull`) и `medicationName` (снимок названия).
- Удаление или восстановление записи истории пересчитывает `lastTakenAt`/`nextDueAt` (`recomputeSchedules`).
- Даты в `common/calendar.ts` считаются в часовом поясе пользователя (`UserSettings.timezone`, по умолчанию Europe/Moscow). Время напоминания не раньше 12:00.

## Дизайн-система фронта («стекло + iOS»)
- Токены и классы в `src/index.css`:
  - поверхности: `.glass`, `.glass-strong`;
  - кнопки: `.btn .btn-{sm,md,lg} .btn-{primary,secondary,tinted,danger,danger-solid,ghost,glass}`;
  - прочее: `.pressable`, `.field-input`/`.app-input`, `.skeleton`, `.animate-in/.animate-pop/.stagger`, `.tabular`.
- CSS-переменные: `--accent`, `--accent-contrast`, `--app-text/hint/danger/success/warning`, `--fill-soft/medium`, `--glass-*`. Старые `--tg-button`/`--tg-hint` тоже работают, но лучше использовать новые.
- Тема ставится через `html[data-theme]` (`telegram/applyTheme.ts`). Акцент приложения задаётся через `body[data-app=slug]` (ставится в `App.tsx`), поэтому порталы тоже получают акцент.
- Компоненты:
  - `components/ui.tsx`: Button, Card, PageHeader, SectionHeader, Spinner, Skeleton, LoadingCards, EmptyState, Notice, Badge, TextField, TextArea, Stepper, Switch, Segmented, ListRow, IconTile;
  - `components/Icon.tsx`: SVG-иконки по имени;
  - `components/feedback.tsx`: `useFeedback()`, который даёт `toast` и `confirm`, плюс `Sheet` (нижний лист);
  - `components/Shell.tsx`: плавающий таб-бар, `tabs` с `icon` и `badge`;
  - `components/AppIcon.tsx`: `AppIcon`, `appAccent`, `AppIconTile`. Глифы белые, детали вырезаются через `<mask>` (`Glyph`), чтобы сквозь них просвечивал градиент плитки. Новое приложение: глиф + акцент в `ACCENTS`, `[data-app=slug]` и `.app-bg-slug` в `index.css`, вариант в `AppBackground`.
- `telegram/TelegramProvider.tsx`: `useTelegram()` даёт `initData`, `user`, `apps`, `isAdmin` и `haptic(type)` (light/medium/heavy/success/warning/error/selection). `useBackButton(fn)` управляет нативной кнопкой «Назад».
- Хелперы: `lib/format.ts` (дозы, интервалы), `lib/plural.ts` (`pluralRu`).
- Правило: у входных анимаций fill-mode `backwards`, иначе ломается `:active` и `position: fixed`. Модалки делай через `Sheet` (портал).

## Подводные камни
- Файлы в репозитории с CRLF (`core.autocrlf=true`). Python не установлен: для скриптовых правок используй `node`. В `String.replace` передавай функцию, если в замене есть `$`.
- Новая миграция: папка `backend/prisma/migrations/<timestamp>_<name>/migration.sql` пишется вручную, потом `npx prisma generate`.
- Премьер CS2: входить в Steam с сервера нельзя (он во Франции, Steam Guard блокирует вход как фишинг). Основной источник — Leetify (`games.leetify.service.ts`, cron раз в час, ключ `LEETIFY_API_KEY`); аккаунт должен быть зарегистрирован на leetify.com, а их логотип и ссылка «View on Leetify» обязательны по правилам API. Запасной путь: `connector/` на домашнем ПК хранит токены аккаунтов (`%LOCALAPPDATA%\LyshkaHub`, DPAPI), раз в 30 минут заходит в CS2 через GC и шлёт цифры в `games/cs2-agent/*` по ключу из `Cs2Agent` (`games.cs2agent.service.ts`). Аккаунт, на котором играют, пропускается. Свежие данные с ПК важнее Leetify; карточка подключения ПК видна, только если ключа Leetify нет.
- `GamesApp.tsx` большой (около 2000 строк): читай его по частям.

## Проверка
- Фронт: `cd frontend && npx tsc -b && npx oxlint src && npm run build`.
- Бэк: `cd backend && npx tsc --noEmit -p tsconfig.json && npx jest`.
- Предупреждения `only-export-components` от oxlint ожидаемые.
