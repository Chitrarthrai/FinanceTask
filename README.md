# FinanceTask

One number a day: what you can still spend. FinanceTask works it out from your salary, fixed costs, bills and savings, and keeps your tasks and notes beside it. There is a website and an Android app, and both use the same account.

**Try it:** [finance-task-ten.vercel.app](https://finance-task-ten.vercel.app). "Try the demo" needs no account. Its data is made up and resets every night.

![Home: what is left to spend today](.github/screenshots/web-home.png)

| Transactions | Analytics | Tasks |
|---|---|---|
| ![Transactions](.github/screenshots/web-money.png) | ![Analytics](.github/screenshots/web-analytics.png) | ![Tasks](.github/screenshots/web-tasks.png) |

<p><img src=".github/screenshots/phone-home.png" width="230" alt="Android: Home"> <img src=".github/screenshots/phone-money.png" width="230" alt="Android: Transactions"> <img src=".github/screenshots/phone-tasks.png" width="230" alt="Android: Tasks"></p>

## What it does

- **Daily amount.** What you don't spend today is shared over the days left, and so is what you overspend.
- **Transactions.** Add one in a line ("spent 250 on zomato"), attach a receipt, repeat it monthly or yearly.
- **Bank messages.** Paste a bank SMS, or share it to the Android app. It is read on your device and counts only after you approve it.
- **Categories with limits**, analytics, and monthly and yearly reports as PDF and CSV.
- **Tasks** as a list, board and calendar, with reminders and quiet hours. **Notes** that can link to a task.
- **Android extras:** works offline and sends new entries later, fingerprint lock, five home-screen widgets, hidden amounts.
- **AI assistant (off by default).** It answers from this month's totals, reads receipts, and suggests entries. Nothing is saved until you tap Confirm.

## How it is built

| Folder | What is in it |
|---|---|
| `apps/web` | Website: React 19, Vite, Tailwind CSS 4, TanStack Query |
| `apps/mobile` | Android app: Expo 54, React Native, NativeWind. Widgets and SMS sharing are Kotlin, in `modules/phone` |
| `packages/core` | Every rule about money, dates and tasks. Pure TypeScript, used by both apps |
| `packages/api` | Reading and writing data, shared by both apps |
| `supabase` | Postgres tables, access rules, scheduled jobs, and the `ai` server function |
| `legacy` | Version 1, kept for reference only |

Row level security keeps each account's data apart in the database itself. The AI key exists only on the server.

## Run it yourself

You need Node 22 and a [Supabase](https://supabase.com) project.

```bash
npm ci
npx supabase@3.7.0 link --project-ref <your project>
npx supabase@3.7.0 db push --remote
cp apps/web/.env.example apps/web/.env.local        # fill in the project's URL and public key
npm run dev -w @financetask/web
```

**Android app.** You also need Android Studio's SDK and Java 17.

```bash
cp apps/mobile/.env.example apps/mobile/.env.local  # the same two values
npm run apk -w @financetask/mobile                  # one APK for your own phone
```

**AI assistant.** Apply the migrations, then:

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

The browser tests use the demo account and block everything that would be saved.

## License

MIT
