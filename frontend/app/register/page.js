"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AuthLayout from "@/components/AuthLayout";
import { ErrorBanner, Field } from "@/components/ui";
import { useAuth } from "@/context/AuthContext";

export default function RegisterPage() {
  const { register, login } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState({ name: "", email: "", password: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (form.name.trim().length < 2) next.name = "Enter your full name.";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) next.email = "Enter a valid email address.";
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))
      next.password = "Use 8+ characters with at least one letter and one number.";
    if (form.confirm !== form.password) next.confirm = "Passwords don't match.";
    setErrors(next);
    setError("");
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), password: form.password });
      await login(form.email.trim(), form.password);
      router.replace("/dashboard");
    } catch (err) {
      setErrors(err.fieldErrors || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" subtitle="New accounts start as developers. An admin can change your role later."
      footer={<>Already registered? <Link href="/login">Sign in</Link></>}>
      <form onSubmit={submit} noValidate className="form">
        <ErrorBanner message={error} />
        <Field label="Full name" error={errors.name}><input value={form.name} onChange={set("name")} autoComplete="name" autoFocus /></Field>
        <Field label="Email" error={errors.email}><input type="email" value={form.email} onChange={set("email")} autoComplete="email" /></Field>
        <Field label="Password" error={errors.password}><input type="password" value={form.password} onChange={set("password")} autoComplete="new-password" /></Field>
        <Field label="Confirm password" error={errors.confirm}><input type="password" value={form.confirm} onChange={set("confirm")} autoComplete="new-password" /></Field>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? "Creating account..." : "Create account"}</button>
      </form>
    </AuthLayout>
  );
}
