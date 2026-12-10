"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatDate, ROLE } from "@/lib/format";
import { Avatar, Card, ErrorBanner, Field, PageHeader, RoleBadge } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const save = async (body, reset) => {
    setBusy(true); setMsg({ type: "", text: "" });
    try {
      setUser(await api.put("/api/auth/me", body));
      reset?.();
      setMsg({ type: "ok", text: "Your profile has been saved." });
    } catch (e) {
      setErrors(e.fieldErrors || {});
      setMsg({ type: "error", text: e.message });
    } finally { setBusy(false); }
  };

  const saveName = (e) => {
    e.preventDefault();
    if (name.trim().length < 2) return setErrors({ name: "Enter at least 2 characters." });
    setErrors({}); save({ name: name.trim() });
  };
  const savePassword = (e) => {
    e.preventDefault();
    const next = {};
    if (!pw.current) next.current = "Enter your current password.";
    if (pw.next.length < 8 || !/[A-Za-z]/.test(pw.next) || !/\d/.test(pw.next)) next.next = "Use 8+ characters with at least one letter and one number.";
    if (pw.confirm !== pw.next) next.confirm = "Passwords don't match.";
    setErrors(next);
    if (Object.keys(next).length) return;
    save({ current_password: pw.current, new_password: pw.next }, () => setPw({ current: "", next: "", confirm: "" }));
  };

  return (
    <>
      <PageHeader title="Profile" subtitle="Your account details." />
      {msg.type === "error" && <ErrorBanner message={msg.text} />}
      {msg.type === "ok" && <div className="banner banner-ok" role="status">{msg.text}</div>}
      <div className="grid-detail">
        <Card title="Account">
          <div className="person big"><Avatar name={user.name} /><div><strong>{user.name}</strong><div className="muted">{user.email}</div></div></div>
          <dl className="facts">
            <dt>Role</dt><dd><RoleBadge role={user.role} /></dd>
            <dt>Member since</dt><dd>{formatDate(user.created_at.slice(0, 10))}</dd>
          </dl>
          <form onSubmit={saveName} className="form" noValidate>
            <Field label="Full name" error={errors.name}><input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <div className="form-actions"><button className="btn btn-primary" disabled={busy}>Save name</button></div>
          </form>
        </Card>
        <Card title="Change password">
          <form onSubmit={savePassword} className="form" noValidate>
            <Field label="Current password" error={errors.current}><input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="New password" error={errors.next || errors.new_password}><input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <Field label="Confirm new password" error={errors.confirm}><input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            <div className="form-actions"><button className="btn btn-primary" disabled={busy}>Update password</button></div>
          </form>
        </Card>
      </div>
    </>
  );
}
