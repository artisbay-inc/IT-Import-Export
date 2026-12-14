"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="auth">
      <div className="panel">
        <h1>Something went wrong</h1>
        <p className="note" style={{ margin: "8px 0 16px" }}>Please try again. If it keeps happening, tell Artisbay what you were doing.</p>
        <button className="btn block" type="button" onClick={() => reset()}>Try again</button>
      </div>
    </main>
  );
}
