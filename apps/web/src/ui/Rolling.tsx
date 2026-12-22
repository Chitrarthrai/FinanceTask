/** Digits roll in when they change; assistive tech reads the plain text. */
export function Rolling({ text, testId }: { text: string; testId?: string }) {
  return (
    <>
      <span className="sr-only" data-testid={testId}>{text}</span>
      <span aria-hidden="true" className="inline-flex">
        {[...text].map((c, i) => (
          <span className="digit" key={i}>
            <span key={c} style={{ animationDelay: `${i * 60}ms` }}>{c}</span>
          </span>
        ))}
      </span>
    </>
  );
}
