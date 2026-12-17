// valvora's token getter for the generated API client. The phone has no sign-in form: its session was handed
// over from the website (lib/session.ts) and is renewed through the refreshSession operation.
export { getAccessToken } from "./session";
