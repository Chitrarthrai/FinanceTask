interface Past { title: string; type: "expense" | "income"; categoryId: string | null }
interface Option { id: string; name: string; kind: string }

/** Words seen in titles, and the kind of category name they belong to. */
const WORDS: [title: RegExp, category: RegExp][] = [
  [/\b(zomato|swiggy|chai|tea|coffee|cafe|lunch|dinner|breakfast|snacks?|samosa|pizza|burger|biryani|restaurant|food|dominos|mcdonalds|kfc)\b/, /food|dining|eat/],
  [/\b(bigbasket|blinkit|zepto|instamart|dmart|groceries|grocery|vegetables|sabzi|milk)\b/, /grocer|food/],
  [/\b(uber|ola|rapido|auto|cab|taxi|metro|bus|train|irctc|petrol|diesel|fuel|parking|toll|fastag)\b/, /transport|travel|commute/],
  [/\b(airtel|jio|bsnl|recharge|electricity|power|wifi|internet|broadband|fiber|gas|water|dth)\b/, /bill|utilit/],
  [/\b(netflix|hotstar|spotify|youtube|prime|movies?|pvr|inox|concert|bookmyshow|game|games)\b/, /entertain|fun|movie|leisure/],
  [/\b(amazon|flipkart|myntra|ajio|meesho|shoes|clothes|shirt|jeans|jacket)\b/, /shop/],
  [/\b(pharmacy|medicines?|doctor|hospital|clinic|apollo|gym|cult|dentist)\b/, /health|medic|fitness/],
  [/\brent\b/, /rent|hous/],
  [/\b(salary|payroll|payslip)\b/, /salary|income/],
];

const clean = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Category for a title: the user's own history first (newest first), then common words. Null when unsure. */
export function guessCategory(title: string, type: "expense" | "income", past: Past[], categories: Option[]): string | null {
  const text = clean(title);
  if (text.length < 3) return null;
  const options = categories.filter((c) => (c.kind === "income") === (type === "income"));
  const usable = past.filter((p) => p.type === type && options.some((c) => c.id === p.categoryId)).map((p) => ({ id: p.categoryId, text: clean(p.title) }));

  const same = usable.find((p) => p.text === text);
  if (same) return same.id;
  if (/^(?:atm|cash withdrawal)\b/.test(text)) return null; // the rest is only where the machine stands
  const words = text.split(" ").filter((w) => w.length > 3 && !/^(with|from|this|that|paid|last|month|monthly)$/.test(w));
  const similar = usable.find((p) => p.text.split(" ").some((w) => words.includes(w)));
  if (similar) return similar.id;
  for (const [inTitle, inName] of WORDS) {
    const hit = inTitle.test(text) && options.find((c) => inName.test(c.name.toLowerCase()));
    if (hit) return hit.id;
  }
  return null;
}
