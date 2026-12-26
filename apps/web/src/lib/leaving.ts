/**
 * "Create free account" signs the demo out, and the page that asked is gone before the server answers. So where to go
 * next is decided first: supabase-js forgets the sign-in on this device at once, whatever the answer is.
 */
let account = false;
export const leaveForAccount = (on: boolean) => { account = on; };
export const loginPath = () => (account ? "/login?signup=1" : "/login");
