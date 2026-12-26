let gone: { clean: boolean } | null = null;
/** Set once this page has deleted the account; `clean` is false when some pictures couldn't be removed. */
export const accountGone = () => gone;
export const markAccountGone = (clean: boolean) => { gone = { clean }; };
