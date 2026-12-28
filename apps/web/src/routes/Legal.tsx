import { Link } from "react-router-dom";
import { aiOn } from "../lib/assistant";
import { EntryFrame } from "../ui/EntryFrame";
import { Icon, type IconName } from "../ui/Icon";

type Part = [title: string, text: string, means?: string];
interface Doc { kicker: string; title: string; short: [IconName, string, string][]; parts: Part[] }

// Say only what the app does today. When a feature changes one of these, change the text with it.
const TERMS: Doc = {
  kicker: "Terms of use", title: "The deal, in plain words",
  short: [["user", "It's your account", "You can export your entries whenever you want."], ["money", "We never move money", "FinanceTask only records what you tell it."], ["warn", "Not financial advice", "Numbers help you decide. The decision is yours."], ["report", "Changes are dated", "The date above says when this text last changed."]],
  parts: [
    ["Using FinanceTask", "FinanceTask is a free tool for keeping track of your own money and tasks. Please don't use it to break the law, to get into other people's accounts, or to overload the service.", "You can use it for your own money and tasks."],
    ["Your account", "You need an email address you can open, and a password. You are responsible for what happens in your account, so choose a password you use nowhere else.", "Keep your password to yourself. If someone knows it, change it in Settings, Security."],
    ["Your data stays yours", "What you enter belongs to you. We store it to show it back to you and to do the sums. You can download them as CSV files from Settings, Data."],
    ["What we don't do", "We don't connect to your bank, move money, or give financial, tax or legal advice. The daily number is a calculation from what you entered. If an entry is missing or wrong, the number is wrong too.", "Check important amounts with your bank before you act on them."],
    ["Demo account", "Everyone who tries the demo shares one account with made-up data. It is reset every night.", "Don't put anything personal in the demo. Other visitors can see it."],
    ["No guarantee", "We try to keep the service running and your data safe, but we can't promise that it is always available or free of mistakes. Export your entries now and then if you depend on them."],
    ["Changes to these terms", "When the app changes, this text may change too. The date at the top always shows the latest version."],
  ],
};
const PRIVACY: Doc = {
  kicker: "Privacy", title: "What happens to your data",
  short: [["eye", "We see only what you add", "No bank logins, no card numbers."], ["sms", "SMS is read on your device", "Only the entry you approve is saved."], ["close", "No selling, no ads", "And no tracking tools on this site."], ["lock", "Only you can open it", "Each account can read only its own rows."]],
  parts: [
    ["What we collect", "Your email address, your name if you add one, and what you enter: transactions, categories, budget, tasks, notes, notes on your reports, pictures of receipts you attach, and a profile photo if you add one. If you approve an SMS paid to a UPI ID, we keep that UPI ID with the name and category you gave it, to fill them in next time. We also store your currency and time zone, and your reminder settings. If you allow notifications, we store the address your browser gives us for sending them.", "Only what you type, paste or attach."],
    ["What we never collect", "We don't ask for bank passwords or card numbers, and we don't read your contacts, your location or your messages.", "If a bank message contains an account number, it isn't saved."],
    ["How bank SMS is read", "You paste a message yourself. Your browser picks out the amount, the date and the shop. You check them, and only then is the entry saved.", "The text of the message stays on your device."],
    ...(aiOn() ? [
      ["AI features", "They are used only when you ask for them. The assistant sends your question and this month's summary: totals, category names, open tasks and your latest transactions. A receipt you scan or a note you use AI on is sent as it is. It goes through our server to Google Gemini; we don't add your name or email. Google handles it under its terms for the Gemini API, which on some plans let it use what it receives to improve its products.", "Don't scan or ask about anything you wouldn't want Google to have. Nothing is saved until you confirm it."],
    ] as Part[] : [["AI features", "There are none in the website at the moment, so nothing you enter goes to an AI model. If that changes, this page changes first."]] as Part[]),
    ["Where it is kept", "Your data is stored with Supabase, the company that runs our database and sign-in. It travels encrypted. Your password is stored only in a scrambled form that we can't read back. Supabase also keeps technical logs, such as the network address of a request. Notifications for a closed page are delivered by your browser's own service: Google, Mozilla, Microsoft or Apple."],
    ["What stays in your browser", "Your sign-in, your display choices, and this month's entries, so that the app can show them without internet. Also notes that couldn't be saved yet, answers of a budget setup you haven't finished, and which reminders you have seen. Signing out removes the sign-in and the entries.", "On a shared computer, untick “Keep me signed in”, or sign out when you're done."],
    ["Deleting your data", "Entries you delete are removed from the database soon after, normally within two days. Settings, Data has a button that deletes the whole account with everything in it, at once. Our database provider's own backups can hold a copy for a while longer.", "You can do both yourself, at any time."],
  ],
};

const slug = (t: string) => t.toLowerCase().replace(/[^a-z]+/g, "-");

function Legal({ doc }: { doc: Doc }) {
  return (
    <EntryFrame wide="max-w-[1064px]" action={<Link to="/" className="btn btn-text">Back to FinanceTask</Link>}>
      <main className="flex flex-col gap-6">
        <div className="flex flex-col items-start gap-2">
          <p className="font-mono text-[11px] font-semibold uppercase tracking-[.06em] text-text2">{doc.kicker}</p>
          <h1 className="font-display text-[32px] font-bold leading-tight tracking-tight lg:text-[40px]">{doc.title}</h1>
          <p className="text-[13px] text-text2">Last updated 28 December 2026</p>
          <span className="tag" style={{ "--tone": "var(--color-warning)" } as React.CSSProperties}>Draft · not legal advice</span>
        </div>
        <section aria-labelledby="short" className="glass p-5">
          <h2 id="short" className="mb-3 font-display text-h3 font-semibold">In short</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{doc.short.map(([icon, t, d]) => <li key={t} className="flex flex-col gap-1 rounded-[18px] border border-border p-3.5 text-[13px]"><span className="text-primary"><Icon name={icon} /></span><b className="font-semibold">{t}</b><span className="text-text2">{d}</span></li>)}</ul>
        </section>
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
          <nav aria-label="On this page" className="glass flex flex-col p-3 text-[13px] lg:sticky lg:top-6">
            <p className="px-2 py-1.5 font-mono text-[11px] font-semibold uppercase tracking-[.06em] text-text2">On this page</p>
            {doc.parts.map(([t], i) => <a key={t} href={`#${slug(t)}`} className="flex min-h-11 items-center rounded-xl px-2 hover:bg-(--pill)">{i + 1}. {t}</a>)}
          </nav>
          <div className="glass flex flex-col gap-8 p-5 lg:p-8">
            {doc.parts.map(([t, text, means], i) => (
              <section key={t} id={slug(t)} className="flex max-w-[660px] scroll-mt-6 flex-col gap-2.5">
                <h2 className="font-display text-h3 font-semibold">{i + 1}. {t}</h2>
                <p className="leading-relaxed">{text}</p>
                {means && <p className="rounded-xl bg-(--pill) px-3.5 py-3 text-small"><b>What this means for you:</b> {means}</p>}
              </section>
            ))}
          </div>
        </div>
      </main>
    </EntryFrame>
  );
}
export const Terms = () => <Legal doc={TERMS} />;
export const Privacy = () => <Legal doc={PRIVACY} />;
