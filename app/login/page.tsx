import { signIn, sendLink } from "./actions";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; sent?: string }> }) {
  const { error, sent } = await searchParams;
  return (
    <div style={{ maxWidth: 460 }}>
      <h1>Sign in</h1>
      {error && <div className="alert error">{error}</div>}
      {sent && <div className="alert ok">Check your email for a sign-in link.</div>}
      <div className="card">
        <form action={signIn} className="stack">
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required autoComplete="current-password" /></label>
          <button>Sign in</button>
        </form>
      </div>
      <div className="card">
        <form action={sendLink} className="stack">
          <label>
            Dealer? Get a sign-in link instead
            <small>No password to remember: we email you a link.</small>
            <input name="email" type="email" required />
          </label>
          <button className="secondary">Email me a link</button>
        </form>
      </div>
    </div>
  );
}
