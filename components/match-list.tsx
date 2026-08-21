import Link from "next/link";
import { matches } from "@/lib/matches";

export function MatchList({ provider, detailPath }: { provider: string; detailPath: string }) {
  return <main className="route-shell destijl-route">
    <Link className="back destijl-back" href="/">← POC home</Link>
    <p className="kicker destijl-kicker">{provider} · MATCH LIST</p>
    <h1>Choose a match.</h1>
    <p className="intro destijl-intro">Open the same detail URL in Browser A and Browser B to compare independent realtime subscriptions.</p>
    <section className="match-grid destijl-match-grid">
      {matches.map((match) => <Link className="match-card destijl-match-card" key={match.id} href={`${detailPath}/${match.id}`}>
        <span>{match.competition}</span>
        <strong>{match.homeName} <em>vs</em> {match.awayName}</strong>
        <small>{match.kickoff} · {match.id}</small>
      </Link>)}
    </section>
  </main>;
}
