# FinanceTask

One number a day: what you can still spend. FinanceTask works it out from your salary, fixed costs, bills and savings, and keeps your tasks and notes beside it. There is a website and an Android app, and both use the same account.

**[Try it in the browser](https://finance-task-ten.vercel.app)** · **[Get the Android app](https://github.com/Chitrarthrai/FinanceTask/releases/latest)**

"Try the demo" needs no account. Its data is made up and resets every night.

![Home: what is left to spend today](.github/screenshots/web-home.png)

## How the number works

Salary − fixed costs − changing bills − savings = **pocket money** for the month. What is left of it, divided by the days that are left, is today's allowance.

Say ₹9,200 is left on 21 December, with 11 days to go: ₹9,200 ÷ 11 = **₹836.36** for today. Spend less and the coming days get more. Spend more and they get less, by themselves.

![The first page, with an example budget](.github/screenshots/web-landing.png)

## What it does

**Money**

- **Add in one line:** "spent 250 on zomato". The category is guessed, and you can attach a receipt or repeat it monthly or yearly.
- **Bank messages.** Paste a bank SMS, or share it to the Android app. It is read on your device and counts only after you approve it.
- **Categories with limits**, and an alert at 80% and at 100%.
- **Analytics and reports**, by month and by year, as PDF and CSV.

| Transactions | Categories |
|---|---|
| ![Transactions, with the line to add one](.github/screenshots/web-money.png) | ![Categories and their limits](.github/screenshots/web-categories.png) |
| **Analytics** | **Reports** |
| ![Spending per day and by category](.github/screenshots/web-analytics.png) | ![Monthly report with PDF preview](.github/screenshots/web-reports.png) |

**Tasks and notes**

- **Tasks** as a list, board and calendar, with repeats, reminders and quiet hours. Reminders can also reach a browser in which FinanceTask is closed.
- **Notes** that can link to a task.

| Board | Calendar | Notes |
|---|---|---|
| ![Task board](.github/screenshots/web-tasks.png) | ![Task calendar](.github/screenshots/web-calendar.png) | ![Notes](.github/screenshots/web-notes.png) |

**Light, dark, or your system's choice**

![Home in the dark theme](.github/screenshots/web-home-dark.png)

**AI assistant (optional).** It answers from this month's totals, reads receipts, and suggests entries. Nothing is saved until you tap Confirm. It uses Google Gemini, and is off unless you turn it on when you host FinanceTask yourself.

## Android app

It has everything above, and it also works offline and sends new entries later, locks with your fingerprint, hides amounts, and has five home-screen widgets.

<p><img src=".github/screenshots/phone-home.png" width="230" alt="Android: Home"> <img src=".github/screenshots/phone-money.png" width="230" alt="Android: Transactions"> <img src=".github/screenshots/phone-tasks.png" width="230" alt="Android: Tasks"></p>

1. Open the [latest release](https://github.com/Chitrarthrai/FinanceTask/releases/latest) on your phone.
2. Download the file ending in `arm64-v8a.apk`. It fits nearly every phone of the last years; `universal.apk` fits the others.
3. Open it, and allow your browser to install apps when Android asks.

It isn't on Google Play. If Android refuses to install it over an older test version, send what is waiting, uninstall that version, and try again.

## Your data

- Row level security keeps each account's data apart in the database itself, not only in the apps.
- A pasted bank SMS is read on your device. Only the fields you approve are saved.
- You can export everything as CSV, and delete your account with all its data, in Settings.
- The AI key exists only on the server.

> This branch holds older code. Everything described here is on [`v2-orbit-ink`](https://github.com/Chitrarthrai/FinanceTask/tree/v2-orbit-ink): switch to it with `git checkout v2-orbit-ink` before you follow the steps below.

## How it is built

| Folder | What is in it |
|---|---|
| `apps/web` | Website: React 19, Vite, Tailwind CSS 4, TanStack Query |
| `apps/mobile` | Android app: Expo 54, React Native, NativeWind. Widgets and SMS sharing are Kotlin, in `modules/phone` |
| `packages/core` | Every rule about money, dates and tasks. Pure TypeScript, used by both apps |
| `packages/api` | Reading and writing data, shared by both apps |
| `packages/ui-tokens` | Colours and sizes, shared by both apps |
| `supabase` | Postgres tables, access rules, scheduled jobs, and the `ai` and `push` server functions |
| `legacy` | Version 1, kept for reference only |

## Run it yourself

You need Node 22 and a [Supabase](https://supabase.com) project.

**Before `db push`:** in `supabase/migrations/20261227000003_push_cron.sql`, replace `evgxhjxftmpadnnvcvjt` with your own project's reference. Otherwise your database calls this project's server for reminders.

```bash
npm ci
npx supabase@3.7.0 link --project-ref <your project>
npx supabase@3.7.0 db push --remote
cp apps/web/.env.example apps/web/.env.local        # fill in the project's URL and public key
npm run dev -w @financetask/web                     # http://localhost:5173
```

**Android app.** You also need Android Studio's SDK and Java 17.

```bash
cp apps/mobile/.env.example apps/mobile/.env.local  # the same two values
npm run apk -w @financetask/mobile                  # one APK for your own phone
```

**Reminders for a closed browser.** Make a pair of keys with `npx web-push generate-vapid-keys`. Put the public one in `apps/web/src/lib/push.ts` as `KEY`, then:

```bash
npx supabase@3.7.0 secrets set PUSH_PUBLIC_KEY=<public key> PUSH_PRIVATE_KEY=<private key>
npx supabase@3.7.0 functions deploy push --use-api
```

**AI assistant.**

```bash
npx supabase@3.7.0 secrets set GEMINI_API_KEY=<your key>
npx supabase@3.7.0 functions deploy ai --use-api
```

Then set `VITE_AI=1` for the website and `EXPO_PUBLIC_AI=1` for the app, and build again. On Gemini's free plan Google may use what it receives to improve its products; a paid plan excludes that.

## Checks

```bash
npm run lint && npm run typecheck && npm test
npm run e2e -w @financetask/web
```

The browser tests use the demo account and block everything that would be saved. GitHub runs all of this on every push. A tag like `v2.0.0` runs it again, then builds, signs and publishes the Android app.

## License

MIT
