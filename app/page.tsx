import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Compare Live Score Realtime Methods",
  description: "Compare Firebase RTDB, Cloud Firestore, and Custom DB plus SSE for the same live match experience."
};

const Arrow = () => <svg aria-hidden="true" viewBox="0 0 24 24" className="icon"><path d="M5 12h13M13 6l6 6-6 6" /></svg>;

const methods = [
  { number: "01", name: "Firebase RTDB", description: "Current database -> Firebase Realtime Database listener", accent: "method-red", href: "/rtdb" },
  { number: "02", name: "Cloud Firestore", description: "Current database -> Cloud Firestore listener", accent: "method-yellow", href: "/firestore" },
  { number: "03", name: "Custom DB + SSE", description: "Custom database -> webhook -> Server-Sent Events", accent: "method-blue", href: "/sse" },
];

export default function Home() {
  return <main className="method-shell">
    <header className="method-header">
      <Link className="brand" href="/"><span className="brand-mark"><i /><i /><i /></span><span>REALTIME<br />COMPARISON</span></Link>
      <p className="kicker"><span className="red-dot" /> Choose method</p>
      <h1>Choose<br /><em>method.</em></h1>
      <p className="method-intro">Compare three realtime paths for the same live match experience.</p>
    </header>
    <section className="method-options" aria-label="Choose realtime method">
      {methods.map((method) => <Link className={`method-option ${method.accent}`} href={method.href} key={method.name}>
        <div className="method-topline"><span>{method.number}</span><span>Realtime path</span></div>
        <h2>{method.name}</h2>
        <p>{method.description}</p>
        <div className="method-card-cta">Open {method.name} matches <Arrow /></div>
      </Link>)}
    </section>
    <footer className="method-footer"><span>© 2026 Realtime Comparison</span><span>Three paths. One match.</span></footer>
  </main>;
}