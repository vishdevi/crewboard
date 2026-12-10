import { StatusBar } from "@/components/ui";

const SAMPLE = [
  { status: "completed", count: 14 }, { status: "in_review", count: 4 },
  { status: "in_progress", count: 7 }, { status: "pending", count: 5 },
];

export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="auth">
      <section className="auth-panel">
        <div className="brand"><span className="brand-mark" />Crewboard</div>
        <div>
          <h2>Know where every task stands.</h2>
          <p>Projects, assignments and review in one place, with a clear view for admins, managers and developers.</p>
          <div className="auth-bar"><StatusBar data={SAMPLE} /></div>
        </div>
      </section>
      <section className="auth-form">
        <div className="auth-box">
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
          <p className="auth-foot">{footer}</p>
        </div>
      </section>
    </div>
  );
}
