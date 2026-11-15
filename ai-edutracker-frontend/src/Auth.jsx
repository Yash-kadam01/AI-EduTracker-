import { useState } from "react";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";

const friendly = (code) =>
  ({
    "auth/email-already-in-use": "This email already has an account. Log in instead.",
    "auth/invalid-credential": "Email or password is wrong.",
    "auth/weak-password": "Use a password with at least 6 characters.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/too-many-requests": "Too many tries. Wait a few minutes and try again.",
  }[code] || "Something went wrong. Try again.");

const STEPS = [
  { icon: "🎯", title: "Set a goal", text: "Tell us what to learn and how much time you have." },
  { icon: "🗺️", title: "Get a roadmap", text: "AI builds a step-by-step plan for your goal." },
  { icon: "📝", title: "Take quizzes", text: "Test yourself and see your confidence grow." },
];

const FLOATERS = ["📚", "💡", "🚀", "🧠", "✨", "🏆", "📈", "🎧"];

export default function Auth() {
  const [mode, setMode] = useState("login"); // "login" | "signup" | "reset"
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);

  const isSignup = mode === "signup";
  const isReset = mode === "reset";
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  function switchTo(m) {
    setMode(m);
    setError("");
    setInfo("");
  }

  async function submit(e) {
    e.preventDefault();
    setError("");
    setInfo("");
    setBusy(true);
    try {
      if (isReset) {
        await sendPasswordResetEmail(auth, form.email);
        setInfo("If an account exists for this email, a reset link is on its way. Check your inbox and your spam folder.");
        setBusy(false);
        return;
      }
      if (isSignup) {
        const { user } = await createUserWithEmailAndPassword(auth, form.email, form.password);
        await updateProfile(user, { displayName: form.name });
        await setDoc(doc(db, "users", user.uid), {
          name: form.name,
          email: form.email,
          createdAt: serverTimestamp(),
        });
      } else {
        await signInWithEmailAndPassword(auth, form.email, form.password);
      }
    } catch (err) {
      setError(friendly(err.code));
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      {FLOATERS.map((f, i) => (
        <span key={i} className={`floater f${i + 1}`} aria-hidden="true">{f}</span>
      ))}

      <header className="auth-hero">
        <div className="logo">🎓</div>
        <h1>AI EduTracker</h1>
        <p className="tagline">Your AI-powered personal learning companion</p>

        <div className="steps">
          {STEPS.map((s, i) => (
            <div className="step" key={s.title}>
              <div className="step-icon">{s.icon}</div>
              <div>
                <strong>{i + 1}. {s.title}</strong>
                <p>{s.text}</p>
              </div>
            </div>
          ))}
        </div>
      </header>

      <section className="auth-card">
        {!isReset && (
          <div className="tabs">
            <button type="button" className={!isSignup ? "tab active" : "tab"} onClick={() => switchTo("login")}>
              Log in
            </button>
            <button type="button" className={isSignup ? "tab active" : "tab"} onClick={() => switchTo("signup")}>
              Sign up
            </button>
          </div>
        )}

        {isReset && <h2 className="reset-title">Reset your password</h2>}
        <p className="sub">
          {isReset
            ? "Enter your email and we will send you a reset link."
            : isSignup
            ? "Create an account to get started."
            : "Log in to continue."}
        </p>

        <form onSubmit={submit}>
          {isSignup && (
            <label>
              Full name
              <input required value={form.name} onChange={set("name")} placeholder="Your name" />
            </label>
          )}
          <label>
            Email
            <input
              required
              type="email"
              value={form.email}
              onChange={set("email")}
              placeholder={isSignup || isReset ? "you@example.com" : ""}
            />
          </label>
          {!isReset && (
            <label>
              Password
              <input
                required
                type="password"
                minLength={isSignup ? 6 : undefined}
                value={form.password}
                onChange={set("password")}
                placeholder={isSignup ? "At least 6 characters" : ""}
              />
            </label>
          )}

          {mode === "login" && (
            <div className="forgot">
              <button type="button" className="link" onClick={() => switchTo("reset")}>
                Forgot password?
              </button>
            </div>
          )}

          {error && <p className="error" role="alert">{error}</p>}
          {info && <p className="info" role="status">{info}</p>}

          <button className="btn primary" disabled={busy}>
            {busy ? "Please wait…" : isReset ? "Send reset link" : isSignup ? "Sign up" : "Log in"}
          </button>
        </form>

        {isReset && (
          <p className="back">
            <button type="button" className="link" onClick={() => switchTo("login")}>
              ← Back to log in
            </button>
          </p>
        )}
      </section>

      <footer className="auth-footer">Made for students who want to learn smarter 🎓</footer>
    </main>
  );
}