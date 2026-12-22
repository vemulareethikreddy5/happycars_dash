export const metadata = { title: "Sign in · Happy Cars Hyderabad" };
export default function Locked() {
  return (
    <main className="access-screen">
      <img src="/pwa/icon-192.png" alt="Happy Cars" width="56" height="56" />
      <h1>Fleet desk locked</h1>
      <p>Sign in to open your staff workspace.</p>
      <a
        className="btn primary"
        href="/signin-with-chatgpt?return_to=%2F"
        target="_top"
      >
        Sign in with ChatGPT
      </a>
    </main>
  );
}
