import { useEffect, useRef, useState } from "react";
import { signOut } from "firebase/auth";
import {
  addDoc,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "./firebase";

const API = import.meta.env.VITE_API_URL || "http://localhost:5000";

const SECTIONS = ["Overview", "My goals", "Roadmaps", "Quizzes", "Resources", "Chatbot"];
const ICONS = { Overview: "🏠", "My goals": "🎯", Roadmaps: "🗺️", Quizzes: "📝", Resources: "📚", Chatbot: "💬" };
const LEVEL_ICON = { Beginner: "🌱", Intermediate: "🚀", Advanced: "🏆" };
const CONF_TEXT = ["Not rated", "Lost", "Shaky", "Okay", "Good", "Confident"];

const MOODS = [
  { k: "great", e: "😄", l: "Great" },
  { k: "good", e: "🙂", l: "Good" },
  { k: "okay", e: "😐", l: "Okay" },
  { k: "low", e: "😟", l: "Low" },
  { k: "stressed", e: "😫", l: "Stressed" },
];
const MOOD_TIP = {
  great: "Great energy! Start with your hardest topic today.",
  good: "Nice. Pick a task from your roadmap and finish it.",
  okay: "Steady is fine. One small task today is enough.",
  low: "Go easy today: study 25 minutes, then take a break.",
  stressed: "Take it slow. Do one small task and rest. You are not behind.",
};

const apiMessage = (err) =>
  err instanceof TypeError ? "Cannot reach the backend. Start it with: python app.py" : err.message;

async function post(path, body) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Something went wrong. Try again.");
  return data;
}

export default function Dashboard({ user }) {
  const [section, setSection] = useState("Overview");
  const [goals, setGoals] = useState([]);
  const [moods, setMoods] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [menu, setMenu] = useState(false);
  const [roadmap, setRoadmap] = useState(null);
  const [quizGoal, setQuizGoal] = useState(null);
  const [followGoal, setFollowGoal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [loadingId, setLoadingId] = useState(null);
  const [apiError, setApiError] = useState("");

  const name = user.displayName || user.email;
  const initial = name.charAt(0).toUpperCase();
  const readyCount = goals.filter((g) => g.roadmap).length;
  const quizzesTaken = goals.reduce((n, g) => n + (g.quizResults ? g.quizResults.length : 0), 0);

  useEffect(() => {
    const q = query(collection(db, "users", user.uid, "goals"), orderBy("createdAt", "desc"));
    return onSnapshot(q, (snap) => setGoals(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [user.uid]);

  useEffect(() => {
    const q = query(collection(db, "users", user.uid, "moods"), orderBy("createdAt", "desc"), limit(7));
    return onSnapshot(q, (snap) => setMoods(snap.docs.map((d) => ({ id: d.id, ...d.data() }))));
  }, [user.uid]);

  const goalRef = (id) => doc(db, "users", user.uid, "goals", id);

  async function generate(g) {
    setApiError("");
    setLoadingId(g.id);
    try {
      const data = await post("/api/roadmap", {
        goal: g.name,
        hoursPerDay: g.hoursPerDay,
        weeks: g.weeks,
        level: g.level,
      });
      setRoadmap(data);
      await updateDoc(goalRef(g.id), { roadmap: data, roadmapAt: serverTimestamp() });
    } catch (err) {
      setApiError(apiMessage(err));
    } finally {
      setLoadingId(null);
    }
  }

  async function removeGoal(g) {
    setApiError("");
    try {
      await deleteDoc(goalRef(g.id));
      setDeleteTarget(null);
    } catch (err) {
      setApiError(err.message);
      setDeleteTarget(null);
    }
  }

  async function setConfidence(g, n) {
    setApiError("");
    try {
      await updateDoc(goalRef(g.id), { confidence: n, confidenceLog: arrayUnion({ v: n, at: Date.now() }) });
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function pickMood(m) {
    setApiError("");
    try {
      await addDoc(collection(db, "users", user.uid, "moods"), {
        mood: m.k,
        emoji: m.e,
        label: m.l,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setApiError(err.message);
    }
  }

  const actions = {
    onNew: () => setShowForm(true),
    onGenerate: generate,
    onView: setRoadmap,
    onQuiz: setQuizGoal,
    onFollow: setFollowGoal,
    onConfidence: setConfidence,
    onDelete: setDeleteTarget,
    loadingId,
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon">🎓</span> AI EduTracker</div>
        <nav>
          {SECTIONS.map((s) => (
            <button key={s} className={s === section ? "nav active" : "nav"} onClick={() => setSection(s)}>
              <span className="nav-icon">{ICONS[s]}</span> {s}
            </button>
          ))}
        </nav>
        <div className="side-note">💡 Small steps every day beat big plans.</div>
      </aside>

      <div className="main">
        <header className="topbar">
          <h2 className="page-title">{ICONS[section]} {section}</h2>
          <div className="topbar-right">
            <button className="btn primary" onClick={() => setShowForm(true)}>＋ New goal</button>
            <div className="profile">
              <button className="avatar" onClick={() => setMenu(!menu)} aria-label="Profile menu">{initial}</button>
              {menu && (
                <div className="menu">
                  <strong>{name}</strong>
                  <span>{user.email}</span>
                  <button className="link" onClick={() => signOut(auth)}>🚪 Log out</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content">
          {apiError && <p className="error api-error" role="alert">{apiError}</p>}

          {section === "Overview" && (
            <>
              <div className="banner">
                <div>
                  <h3>Hi {name.split(" ")[0]} 👋</h3>
                  <p>What are you learning next?</p>
                </div>
                <button className="btn banner-btn" onClick={() => setShowForm(true)}>🎯 Set a goal</button>
              </div>

              <MoodCard moods={moods} onPick={pickMood} />

              <div className="stats">
                <div className="stat"><span className="stat-icon blue">🎯</span><div><b>{goals.length}</b><span>Goals set</span></div></div>
                <div className="stat"><span className="stat-icon gold">🗺️</span><div><b>{readyCount}</b><span>Roadmaps ready</span></div></div>
                <div className="stat"><span className="stat-icon green">📝</span><div><b>{quizzesTaken}</b><span>Quizzes taken</span></div></div>
              </div>

              <h3 className="section-title">Your goals</h3>
              <GoalList goals={goals} {...actions} />
            </>
          )}

          {section === "My goals" && <GoalList goals={goals} {...actions} />}

          {section === "Roadmaps" && (
            <RoadmapList goals={goals} onView={setRoadmap} onGoals={() => setSection("My goals")} />
          )}

          {section === "Quizzes" && (
            <QuizList goals={goals} onQuiz={setQuizGoal} onNew={() => setShowForm(true)} />
          )}

          {section === "Resources" && <Resources goals={goals} onNew={() => setShowForm(true)} />}

          {section === "Chatbot" && <Chat goals={goals} />}
        </main>
      </div>

      {showForm && <GoalForm uid={user.uid} onClose={() => setShowForm(false)} />}
      {roadmap && <RoadmapModal roadmap={roadmap} onClose={() => setRoadmap(null)} />}
      {quizGoal && (
        <QuizModal
          goal={quizGoal}
          uid={user.uid}
          onClose={() => setQuizGoal(null)}
          onFollow={(g) => {
            setQuizGoal(null);
            setFollowGoal(g);
          }}
        />
      )}
      {followGoal && <FollowupModal goal={followGoal} uid={user.uid} onClose={() => setFollowGoal(null)} />}
      {deleteTarget && (
        <ConfirmDelete goal={deleteTarget} onCancel={() => setDeleteTarget(null)} onConfirm={() => removeGoal(deleteTarget)} />
      )}
    </div>
  );
}

/* ---------------- Mood ---------------- */
function MoodCard({ moods, onPick }) {
  const todayKey = new Date().toDateString();
  const latest = moods[0];
  const today =
    latest && (!latest.createdAt || latest.createdAt.toDate().toDateString() === todayKey) ? latest : null;

  return (
    <div className="mood-card">
      <h3 className="section-title">How are you feeling today?</h3>
      <div className="mood-row">
        {MOODS.map((m) => (
          <button
            key={m.k}
            className={today && today.mood === m.k ? "mood-btn on" : "mood-btn"}
            onClick={() => onPick(m)}
          >
            <span className="mood-emoji">{m.e}</span>
            <span>{m.l}</span>
          </button>
        ))}
      </div>
      {today && <p className="mood-tip">{MOOD_TIP[today.mood]}</p>}
      {moods.length > 0 && (
        <div className="mood-hist" aria-label="Last check-ins">
          {[...moods].reverse().map((m) => (
            <div key={m.id} className="mood-day">
              <span>{m.emoji}</span>
              <small>
                {m.createdAt ? m.createdAt.toDate().toLocaleDateString(undefined, { weekday: "short" }) : "Now"}
              </small>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------------- Goals ---------------- */
function Confidence({ value, onPick }) {
  return (
    <div className="conf" role="group" aria-label="Confidence rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={n <= (value || 0) ? "dot on" : "dot"}
          onClick={() => onPick(n)}
          aria-label={`Confidence ${n} of 5`}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

function GoalList({ goals, onNew, onGenerate, onView, onQuiz, onFollow, onConfidence, onDelete, loadingId }) {
  if (!goals.length)
    return (
      <div className="empty">
        <div className="empty-icon">🎯</div>
        <h3>No goals yet</h3>
        <p>Set your first goal to get started.</p>
        <button className="btn primary" onClick={onNew}>＋ Set your first goal</button>
      </div>
    );
  return (
    <ul className="goals">
      {goals.map((g) => (
        <li key={g.id} className="goal">
          <div className="goal-top">
            <span className="goal-icon">{LEVEL_ICON[g.level] || "🎯"}</span>
            <div className="goal-info">
              <strong>{g.name}</strong>
              <span className="muted">⏱️ {g.hoursPerDay} hr/day · 📅 {g.weeks} weeks</span>
            </div>
            <span className="tag">{g.level}</span>
            <button
              type="button"
              className="icon-btn"
              onClick={() => onDelete(g)}
              aria-label={`Delete goal ${g.name}`}
              title="Delete goal"
            >
              🗑️
            </button>
          </div>

          <div className="goal-actions">
            {g.roadmap ? (
              <button className="btn small" onClick={() => onView(g.roadmap)}>👁️ View roadmap</button>
            ) : (
              <button className="btn small" onClick={() => onGenerate(g)} disabled={loadingId === g.id}>
                {loadingId === g.id ? "Generating…" : "🗺️ Generate roadmap"}
              </button>
            )}
            <button className="btn small" onClick={() => onQuiz(g)}>📝 Take quiz</button>
            <button className="btn small" onClick={() => onFollow(g)}>❓ Follow-up questions</button>
          </div>

          <div className="goal-conf">
            <span className="muted">Confidence: {CONF_TEXT[g.confidence || 0]}</span>
            <Confidence value={g.confidence} onPick={(n) => onConfidence(g, n)} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function ConfirmDelete({ goal, onCancel, onConfirm }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">🗑️ Delete this goal?</h3>
        <p className="confirm-text">
          <strong>{goal.name}</strong> will be removed together with its roadmap, quiz scores, confidence and follow-up
          answers. This cannot be undone.
        </p>
        <div className="actions">
          <button className="btn" onClick={onCancel} disabled={busy}>Cancel</button>
          <button
            className="btn danger"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              onConfirm();
            }}
          >
            {busy ? "Deleting…" : "Yes, delete"}
          </button>
        </div>
      </div>
    </div>
  );
}

function RoadmapList({ goals, onView, onGoals }) {
  const ready = goals.filter((g) => g.roadmap);
  if (!ready.length)
    return (
      <div className="empty">
        <div className="empty-icon">🗺️</div>
        <h3>No roadmaps yet</h3>
        <p>Open My goals and click Generate roadmap on a goal.</p>
        <button className="btn primary" onClick={onGoals}>Go to My goals</button>
      </div>
    );
  return (
    <ul className="goals">
      {ready.map((g) => (
        <li key={g.id}>
          <span className="goal-icon">🗺️</span>
          <div className="goal-info">
            <strong>{g.name}</strong>
            <span className="muted">📅 {g.roadmap.weeks.length} weeks · ⏱️ {g.roadmap.totalHours} hours</span>
          </div>
          <button className="btn small" onClick={() => onView(g.roadmap)}>👁️ View roadmap</button>
          <span className="tag">{g.level}</span>
        </li>
      ))}
    </ul>
  );
}

function RoadmapModal({ roadmap, onClose }) {
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">🗺️ {roadmap.goal}</h3>
        <p className="muted">{roadmap.level} · {roadmap.totalHours} hours in total</p>
        <div className="weeks">
          {roadmap.weeks.map((w) => (
            <div className="week" key={w.week}>
              <div className="week-head">
                <strong>Week {w.week}: {w.title}</strong>
                <span className="tag">{w.hours} hrs</span>
              </div>
              <ul>
                {w.tasks.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <div className="actions">
          <button className="btn primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

function GoalForm({ uid, onClose }) {
  const [f, setF] = useState({ name: "", hoursPerDay: 2, weeks: 8, level: "Beginner" });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    await addDoc(collection(db, "users", uid, "goals"), {
      name: f.name,
      hoursPerDay: Number(f.hoursPerDay),
      weeks: Number(f.weeks),
      level: f.level,
      createdAt: serverTimestamp(),
    });
    onClose();
  }

  return (
    <div className="overlay" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h3 className="modal-title">🎯 Set a new goal</h3>
        <label>
          What do you want to learn?
          <input required autoFocus value={f.name} onChange={set("name")} placeholder="e.g. Learn React basics" />
        </label>
        <div className="row">
          <label>
            ⏱️ Hours per day
            <input required type="number" min="0.5" max="12" step="0.5" value={f.hoursPerDay} onChange={set("hoursPerDay")} />
          </label>
          <label>
            📅 Weeks to finish (max 24)
            <input required type="number" min="1" max="24" value={f.weeks} onChange={set("weeks")} />
          </label>
        </div>
        <label>
          Your level
          <select value={f.level} onChange={set("level")}>
            <option>Beginner</option>
            <option>Intermediate</option>
            <option>Advanced</option>
          </select>
        </label>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? "Saving…" : "Save goal"}</button>
        </div>
      </form>
    </div>
  );
}

/* ---------------- Quizzes ---------------- */
function QuizList({ goals, onQuiz, onNew }) {
  if (!goals.length)
    return (
      <div className="empty">
        <div className="empty-icon">📝</div>
        <h3>No quizzes yet</h3>
        <p>Set a goal first, then take a quiz on it.</p>
        <button className="btn primary" onClick={onNew}>＋ Set a goal</button>
      </div>
    );
  return (
    <ul className="goals">
      {goals.map((g) => {
        const results = g.quizResults || [];
        const last = results[results.length - 1];
        const best = results.reduce((b, r) => Math.max(b, Math.round((r.score / r.total) * 100)), 0);
        return (
          <li key={g.id}>
            <span className="goal-icon">📝</span>
            <div className="goal-info">
              <strong>{g.name}</strong>
              <span className="muted">
                {results.length
                  ? `${results.length} taken · last ${last.score}/${last.total} · best ${best}%`
                  : "No quiz taken yet"}
              </span>
            </div>
            <button className="btn small" onClick={() => onQuiz(g)}>▶️ Start quiz</button>
          </li>
        );
      })}
    </ul>
  );
}

function QuizModal({ goal, uid, onClose, onFollow }) {
  const [stage, setStage] = useState("loading"); // loading | error | play | done
  const [qs, setQs] = useState([]);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState(null);
  const [score, setScore] = useState(0);
  const [err, setErr] = useState("");
  const [conf, setConf] = useState(goal.confidence || 0);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const topics = goal.roadmap ? goal.roadmap.weeks.map((w) => w.title) : [];
    post("/api/quiz", { goal: goal.name, level: goal.level, topics })
      .then((data) => {
        setQs(data.questions);
        setStage("play");
      })
      .catch((e) => {
        setErr(apiMessage(e));
        setStage("error");
      });
  }, []);

  const gRef = doc(db, "users", uid, "goals", goal.id);

  function choose(idx) {
    if (picked !== null) return;
    setPicked(idx);
    if (idx === qs[i].answer) setScore((s) => s + 1);
  }

  async function next() {
    if (i + 1 < qs.length) {
      setI(i + 1);
      setPicked(null);
      return;
    }
    setStage("done");
    try {
      await updateDoc(gRef, { quizResults: arrayUnion({ score, total: qs.length, at: Date.now() }) });
    } catch (e) {
      setErr(e.message);
    }
  }

  async function rate(n) {
    setConf(n);
    try {
      await updateDoc(gRef, { confidence: n, confidenceLog: arrayUnion({ v: n, at: Date.now() }) });
    } catch (e) {
      setErr(e.message);
    }
  }

  const q = qs[i];
  const pct = qs.length ? Math.round((score / qs.length) * 100) : 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">📝 Quiz: {goal.name}</h3>

        {stage === "loading" && <p className="muted">Writing your quiz… this takes 5 to 20 seconds.</p>}

        {stage === "error" && (
          <>
            <p className="error">{err}</p>
            <div className="actions"><button className="btn primary" onClick={onClose}>Close</button></div>
          </>
        )}

        {stage === "play" && q && (
          <>
            <div className="progress"><div style={{ width: `${((i + 1) / qs.length) * 100}%` }} /></div>
            <p className="muted">Question {i + 1} of {qs.length}</p>
            <p className="quiz-q">{q.q}</p>
            <div className="opts">
              {q.options.map((o, idx) => {
                let cls = "opt";
                if (picked !== null && idx === q.answer) cls += " right";
                else if (picked === idx) cls += " wrong";
                return (
                  <button key={idx} className={cls} disabled={picked !== null} onClick={() => choose(idx)}>
                    <b>{String.fromCharCode(65 + idx)}</b> {o}
                  </button>
                );
              })}
            </div>
            {picked !== null && (
              <>
                <p className="explain">
                  {picked === q.answer ? "✅ Correct. " : "❌ Not quite. "}
                  {q.explanation}
                </p>
                <div className="actions">
                  <button className="btn primary" onClick={next}>{i + 1 < qs.length ? "Next question" : "Finish"}</button>
                </div>
              </>
            )}
          </>
        )}

        {stage === "done" && (
          <>
            <div className="score-box">
              <div className="score-num">{score}/{qs.length}</div>
              <p>
                {pct >= 80
                  ? "Excellent work! 🎉"
                  : pct >= 50
                  ? "Good effort. Revise the weak topics and try again. 💪"
                  : "Keep going. Review your roadmap and retry. 🌱"}
              </p>
            </div>
            <p className="muted">How confident do you feel about this goal now?</p>
            <Confidence value={conf} onPick={rate} />
            <p className="muted conf-label">{CONF_TEXT[conf]}</p>
            {err && <p className="error">{err}</p>}
            <div className="actions">
              <button className="btn" onClick={() => onFollow({ ...goal, confidence: conf, quizResults: [...(goal.quizResults || []), { score, total: qs.length }] })}>
                ❓ Follow-up questions
              </button>
              <button className="btn primary" onClick={onClose}>Close</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------- Follow-up questions ---------------- */
function FollowupModal({ goal, uid, onClose }) {
  const [items, setItems] = useState(goal.followups || null);
  const [loading, setLoading] = useState(!goal.followups);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const started = useRef(false);

  async function fetchQuestions() {
    setLoading(true);
    setErr("");
    setSaved(false);
    try {
      const results = goal.quizResults || [];
      const last = results[results.length - 1];
      const data = await post("/api/followups", {
        goal: goal.name,
        level: goal.level,
        confidence: goal.confidence || 0,
        score: last ? last.score : null,
        total: last ? last.total : null,
      });
      setItems(data.questions.map((q) => ({ q, a: "" })));
    } catch (e) {
      setErr(apiMessage(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!goal.followups && !started.current) {
      started.current = true;
      fetchQuestions();
    }
  }, []);

  async function save() {
    setErr("");
    try {
      await updateDoc(doc(db, "users", uid, "goals", goal.id), { followups: items });
      setSaved(true);
    } catch (e) {
      setErr(e.message);
    }
  }

  const setAnswer = (idx, value) => {
    setSaved(false);
    setItems(items.map((it, n) => (n === idx ? { ...it, a: value } : it)));
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h3 className="modal-title">❓ Follow-up questions: {goal.name}</h3>
        {loading && <p className="muted">Thinking of questions for you…</p>}
        {err && <p className="error">{err}</p>}

        {items && !loading && (
          <>
            {items.map((it, idx) => (
              <label key={idx} className="fu">
                {idx + 1}. {it.q}
                <textarea rows="3" value={it.a} onChange={(e) => setAnswer(idx, e.target.value)} placeholder="Type your answer…" />
              </label>
            ))}
            {saved && <p className="info">Saved ✅</p>}
          </>
        )}

        <div className="actions">
          <button className="btn" onClick={fetchQuestions} disabled={loading}>🔄 New questions</button>
          {items && <button className="btn primary" onClick={save}>Save answers</button>}
          <button className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Resources ---------------- */
const enc = encodeURIComponent;
const yt = (q) => `https://www.youtube.com/results?search_query=${enc(q)}`;
const web = (q) => `https://www.google.com/search?q=${enc(q)}`;

function resourceLinks(goal, level) {
  const lvl = level === "Beginner" ? "for beginners" : level === "Advanced" ? "advanced" : "intermediate";
  return [
    { icon: "▶️", title: "Video tutorials", text: "Short videos at your level", url: yt(`${goal} tutorial ${lvl}`) },
    { icon: "🎓", title: "Full free course", text: "Long course on YouTube", url: yt(`${goal} full course`) },
    { icon: "🏫", title: "Online courses", text: "Browse Coursera", url: `https://www.coursera.org/search?query=${enc(goal)}` },
    { icon: "📘", title: "Articles and guides", text: "Read and take notes", url: web(`${goal} ${lvl} guide`) },
    { icon: "🧩", title: "Practice exercises", text: "Learn by doing", url: web(`${goal} practice exercises`) },
    { icon: "📖", title: "Official docs", text: "The source of truth", url: web(`${goal} official documentation`) },
  ];
}

function Resources({ goals, onNew }) {
  if (!goals.length)
    return (
      <div className="empty">
        <div className="empty-icon">📚</div>
        <h3>No resources yet</h3>
        <p>Set a goal and its learning links will appear here.</p>
        <button className="btn primary" onClick={onNew}>＋ Set a goal</button>
      </div>
    );
  return (
    <div className="res-list">
      {goals.map((g) => (
        <div className="res-block" key={g.id}>
          <h3 className="section-title">{LEVEL_ICON[g.level] || "🎯"} {g.name}</h3>
          <div className="res-grid">
            {resourceLinks(g.name, g.level).map((r) => (
              <a key={r.title} className="res-card" href={r.url} target="_blank" rel="noopener noreferrer">
                <span className="res-icon">{r.icon}</span>
                <strong>{r.title}</strong>
                <span className="muted">{r.text}</span>
              </a>
            ))}
          </div>
          {g.roadmap && (
            <>
              <p className="muted week-links-title">Videos for each roadmap week</p>
              <ul className="week-links">
                {g.roadmap.weeks.map((w) => (
                  <li key={w.week}>
                    <a href={yt(`${g.name} ${w.title}`)} target="_blank" rel="noopener noreferrer">
                      Week {w.week}: {w.title} ▶️
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Chatbot ---------------- */
const CHIPS = ["My goals", "Plan my day", "I feel stuck", "Resources", "How do quizzes work?"];

function Chat({ goals }) {
  const [msgs, setMsgs] = useState([
    { from: "bot", text: "Hi! I am your study helper. Ask me about your goals, roadmaps, quizzes, or how to stay motivated." },
  ]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    if (boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight;
  }, [msgs]);

  async function send(message) {
    const clean = message.trim();
    if (!clean || busy) return;
    setMsgs((m) => [...m, { from: "me", text: clean }]);
    setText("");
    setBusy(true);
    try {
      const data = await post("/api/chat", {
        message: clean,
        goals: goals.map((g) => ({
          name: g.name,
          hoursPerDay: g.hoursPerDay,
          level: g.level,
          hasRoadmap: !!g.roadmap,
          confidence: g.confidence || 0,
        })),
      });
      setMsgs((m) => [...m, { from: "bot", text: data.reply }]);
    } catch (e) {
      setMsgs((m) => [...m, { from: "bot", text: apiMessage(e) }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chat">
      <div className="chat-box" ref={boxRef}>
        {msgs.map((m, i) => (
          <div key={i} className={m.from === "me" ? "bubble me" : "bubble bot"}>{m.text}</div>
        ))}
        {busy && <div className="bubble bot">…</div>}
      </div>
      <div className="chips">
        {CHIPS.map((c) => (
          <button key={c} className="chip" onClick={() => send(c)}>{c}</button>
        ))}
      </div>
      <form
        className="chat-form"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your question…" maxLength={500} />
        <button className="btn primary" disabled={busy}>Send</button>
      </form>
    </div>
  );
}