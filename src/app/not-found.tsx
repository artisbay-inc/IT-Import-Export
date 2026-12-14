import Link from "next/link";

export default function NotFound() {
  return (
    <main className="auth">
      <div className="panel">
        <h1>Page not found</h1>
        <p className="note" style={{ margin: "8px 0 16px" }}>The lot may have been removed, or the address is wrong.</p>
        <Link className="btn block" href="/">Go to the start page</Link>
      </div>
    </main>
  );
}
