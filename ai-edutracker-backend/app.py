import json
import os
import re
import time

import requests
from dotenv import load_dotenv
from flask import Flask, jsonify, request
from flask_cors import CORS
import firebase_admin
from firebase_admin import credentials, firestore
from google import genai
from google.genai import types

load_dotenv()  # reads GEMINI_API_KEY from .env

app = Flask(__name__)
# FRONTEND_URL (set on the host) limits which website may call this backend.
# Several addresses can be separated by commas. Without it, all are allowed (local testing).
_origins = [o.strip() for o in os.getenv("FRONTEND_URL", "").split(",") if o.strip()]
CORS(app, origins=_origins or "*")

# Connect to Firebase. On a host, paste the key file's text into FIREBASE_KEY_JSON.
# On your laptop it reads firebase-key.json.
_key = os.getenv("FIREBASE_KEY_JSON")
cred = credentials.Certificate(json.loads(_key) if _key else "firebase-key.json")
firebase_admin.initialize_app(cred)
db = firestore.client()

# --- AI providers. Tried in this order: Groq (if GROQ_API_KEY is set), then Gemini (if GEMINI_API_KEY is set).
GROQ_KEY = os.getenv("GROQ_API_KEY", "").strip()
GROQ_MODELS = [m for m in [os.getenv("GROQ_MODEL"), "openai/gpt-oss-120b", "openai/gpt-oss-20b"] if m]
GEMINI_KEY = os.getenv("GEMINI_API_KEY", "").strip()
client = genai.Client(api_key=GEMINI_KEY) if GEMINI_KEY else None
# Gemini models, tried in order. Add GEMINI_MODEL=... in .env to try one first.
MODELS = [m for m in [os.getenv("GEMINI_MODEL"), "gemini-3.8-flash", "gemini-3.5-flash"] if m]
LEVELS = ("Beginner", "Intermediate", "Advanced")
# Demo switch: set AI_ENABLED=false (Render / .env) to skip the AI and use instant templates
AI_ENABLED = os.getenv("AI_ENABLED", "true").strip().lower() not in ("false", "0", "no", "off")


def txt(value, limit=300):
    return str(value).strip()[:limit]


def parse_json(text):
    """Turn the AI's reply into a Python object, even if it wrapped the JSON in ``` fences."""
    text = (text or "").strip()
    text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text)
    try:
        return json.loads(text)
    except ValueError:
        start, end = text.find("{"), text.rfind("}")
        return json.loads(text[start:end + 1])


def call_groq(model, prompt, system):
    body = {
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": prompt}],
        "response_format": {"type": "json_object"},
        "temperature": 0.6,
        "max_completion_tokens": 4096,
    }
    if "gpt-oss" in model:
        body["reasoning_effort"] = "low"  # faster, uses fewer free tokens
    r = requests.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers={"Authorization": f"Bearer {GROQ_KEY}"},
        json=body,
        timeout=45,
    )
    if r.status_code != 200:
        raise RuntimeError(f"Groq {r.status_code}: {r.text[:300]}")
    return r.json()["choices"][0]["message"]["content"]


def call_gemini(model, prompt, system):
    resp = client.models.generate_content(
        model=model,
        contents=prompt,
        config=types.GenerateContentConfig(system_instruction=system, response_mime_type="application/json"),
    )
    return resp.text


def ask_json(prompt, check, system="You are an expert teacher. Reply with valid JSON only."):
    """Ask the AI for JSON. `check` validates and cleans it. Tries Groq models, then Gemini models."""
    if not AI_ENABLED:
        raise RuntimeError("AI is switched off (AI_ENABLED=false)")
    attempts = []
    if GROQ_KEY:
        attempts += [("Groq", m, call_groq) for m in dict.fromkeys(GROQ_MODELS)]
    if client:
        attempts += [("Gemini", m, call_gemini) for m in dict.fromkeys(MODELS)]
    if not attempts:
        raise RuntimeError("No AI key set (GROQ_API_KEY or GEMINI_API_KEY)")

    last_error = None
    for provider, model, call in attempts:
        for attempt in range(2):  # one quick retry for temporary "busy" errors
            try:
                return check(parse_json(call(model, prompt, system)))
            except Exception as e:
                print(f"AI call failed with {provider} {model} (try {attempt + 1}):", repr(e))
                last_error = e
                if attempt == 0 and any(c in str(e) for c in ("503", "502", "500")):
                    time.sleep(1.5)
                    continue
                break  # not a temporary error: go to the next model
    raise last_error


@app.route('/')
def home():
    return "AI EduTracker backend is running"


@app.route('/api/test')
def test():
    return jsonify({"message": "Backend is working!"})


@app.route('/api/firebase-test')
def firebase_test():
    db.collection('test').document('hello').set({'status': 'connected'})
    return jsonify({"message": "Firebase connected successfully!"})


# ====================== 1. ROADMAP ======================
def ai_roadmap(goal, level, hours, weeks):
    prompt = f"""Create a {weeks}-week study roadmap.

Goal: {goal}
Learner level: {level}
Study time: {hours} hours per day, 6 days per week

Rules:
- Make every week specific to this goal: name the real topics, concepts, tools or techniques, in a sensible order for this level.
- Give each week 4 to 5 concrete tasks that fit in {hours * 6} hours.
- Include a small hands-on exercise or project at least every 2 weeks, and a final project or revision in the last week.
- Week titles must be short (max 6 words) and different from each other.
- Do not mention these rules.

Reply with JSON only, in exactly this shape:
{{"weeks": [{{"week": 1, "title": "...", "tasks": ["...", "..."]}}]}}
There must be exactly {weeks} items in "weeks"."""

    def check(data):
        items = data["weeks"]
        if len(items) != weeks:
            raise ValueError("AI returned the wrong number of weeks")
        return [
            {
                "week": i + 1,
                "title": txt(w["title"], 80),
                "tasks": [txt(t, 200) for t in w["tasks"]][:6],
                "hours": hours * 6,
            }
            for i, w in enumerate(items)
        ]

    return ask_json(prompt, check, "You are an expert study planner. Reply with valid JSON only.")


# Backup plan, used only if every AI call fails
PHASES = [
    ("Foundations", ["Find out what '{goal}' covers", "Learn the key terms", "Set up the tools you need"]),
    ("Core concepts", ["Study the main topics one by one", "Make short notes", "Solve easy practice questions"]),
    ("Practice", ["Do hands-on exercises", "Fix mistakes", "Take a mini quiz"]),
    ("Project", ["Plan a small project", "Build it step by step", "Get feedback"]),
    ("Revision", ["Revise weak topics", "Retake the quiz", "Write what to learn next"]),
]


def template_roadmap(goal, hours, weeks):
    plan = []
    for i in range(weeks):
        idx = round(i * (len(PHASES) - 1) / (weeks - 1)) if weeks > 1 else 0
        title, tasks = PHASES[idx]
        plan.append({
            "week": i + 1,
            "title": title,
            "tasks": [t.format(goal=goal) for t in tasks],
            "hours": hours * 6,
        })
    return plan


@app.route('/api/roadmap', methods=['POST'])
def roadmap():
    data = request.get_json(silent=True) or {}
    goal = txt(data.get("goal", ""), 100)
    level = data.get("level", "Beginner")
    if level not in LEVELS:
        level = "Beginner"

    try:
        hours = float(data.get("hoursPerDay", 0))
        weeks = int(data.get("weeks", 0))
    except (TypeError, ValueError):
        return jsonify({"error": "hoursPerDay and weeks must be numbers"}), 400

    if not goal or not 0.5 <= hours <= 12 or not 1 <= weeks <= 24:
        return jsonify({"error": "Send goal, hoursPerDay (0.5 to 12) and weeks (1 to 24)"}), 400

    try:
        plan = ai_roadmap(goal, level, hours, weeks)
        source = "ai"
    except Exception as e:
        print("All AI models failed for roadmap:", repr(e))
        plan = template_roadmap(goal, hours, weeks)
        source = "template"

    return jsonify({
        "goal": goal,
        "level": level,
        "totalHours": hours * 6 * weeks,
        "source": source,
        "weeks": plan,
    })


# ====================== 2. MINI QUIZ ======================
def ai_quiz(goal, level, topics):
    focus = ", ".join(topics) if topics else "the most important basics"
    prompt = f"""Write a 5-question multiple-choice quiz.

Goal being learned: {goal}
Learner level: {level}
Focus on these topics: {focus}

Rules:
- Test real knowledge of "{goal}", not study habits.
- Exactly 4 options per question and exactly one correct option.
- Put the correct answer at different positions across questions.
- Add a one-sentence explanation for each answer.

Reply with JSON only, in exactly this shape:
{{"questions": [{{"q": "...", "options": ["...", "...", "...", "..."], "answer": 0, "explanation": "..."}}]}}
"answer" is the index (0 to 3) of the correct option."""

    def check(data):
        out = []
        for item in data["questions"]:
            options = [txt(o, 200) for o in item["options"]]
            answer = int(item["answer"])
            if len(options) != 4 or not 0 <= answer <= 3:
                raise ValueError("bad question shape")
            out.append({
                "q": txt(item["q"], 400),
                "options": options,
                "answer": answer,
                "explanation": txt(item.get("explanation", ""), 300),
            })
        if len(out) < 3:
            raise ValueError("too few questions")
        return out[:5]

    return ask_json(prompt, check, "You are an expert quiz writer. Reply with valid JSON only.")


# Backup quiz, used only if every AI call fails (general learning questions)
def template_quiz(goal):
    return [
        {
            "q": f"What is the best first step when starting to learn {goal}?",
            "options": [
                "Skip the basics and start with advanced topics",
                "Learn the key terms and basics first",
                "Memorise everything before practising",
                "Wait until you feel completely ready",
            ],
            "answer": 1,
            "explanation": "A strong foundation makes every later topic easier.",
        },
        {
            "q": f"Which habit helps most when learning {goal}?",
            "options": [
                "Studying for 8 hours once a week",
                "Only watching videos",
                "Short, regular practice every day",
                "Studying only before exams",
            ],
            "answer": 2,
            "explanation": "Regular practice beats occasional long sessions.",
        },
        {
            "q": f"How should you check that you really understand {goal}?",
            "options": [
                "Re-read your notes many times",
                "Build or solve something without looking",
                "Ask a friend to do it for you",
                "Skip to the next topic",
            ],
            "answer": 1,
            "explanation": "Applying knowledge shows what you really know.",
        },
        {
            "q": "What should you do when a topic feels too hard?",
            "options": [
                "Break it into smaller parts",
                "Give up on it",
                "Ignore it completely",
                "Copy the answer without reading it",
            ],
            "answer": 0,
            "explanation": "Small parts are easier to understand one at a time.",
        },
        {
            "q": "Why is revision important?",
            "options": [
                "It is not important",
                "It makes you forget less",
                "It replaces practice",
                "It is only for exams",
            ],
            "answer": 1,
            "explanation": "Revising regularly moves knowledge into long-term memory.",
        },
    ]


@app.route('/api/quiz', methods=['POST'])
def quiz():
    data = request.get_json(silent=True) or {}
    goal = txt(data.get("goal", ""), 100)
    level = data.get("level", "Beginner")
    if level not in LEVELS:
        level = "Beginner"
    topics = [txt(t, 80) for t in (data.get("topics") or [])[:8] if str(t).strip()]

    if not goal:
        return jsonify({"error": "Send a goal"}), 400

    try:
        return jsonify({"goal": goal, "questions": ai_quiz(goal, level, topics), "source": "ai"})
    except Exception as e:
        print("Quiz failed, using template quiz:", repr(e))
        return jsonify({"goal": goal, "questions": template_quiz(goal), "source": "template"})


# ====================== 3. FOLLOW-UP QUESTIONS ======================
FALLBACK_FOLLOWUPS = [
    "Which part of '{goal}' feels hardest right now, and why?",
    "What is one small thing you can build or practise this week?",
    "How will you know you have reached this goal?",
]


def ai_followups(goal, level, confidence, score, total):
    context = f"Learner level: {level}."
    if confidence:
        context += f" Self-rated confidence: {confidence} out of 5."
    if score is not None and total:
        context += f" Last quiz score: {score} out of {total}."

    prompt = f"""A learner is working on this goal: {goal}.
{context}

Write exactly 3 short follow-up questions that make the learner reflect on what they know, find their weak spots, and refine their plan. Make them specific to "{goal}" and match the context above.

Reply with JSON only, in exactly this shape:
{{"questions": ["...", "...", "..."]}}"""

    def check(data):
        qs = [txt(q, 250) for q in data["questions"] if str(q).strip()]
        if len(qs) < 2:
            raise ValueError("too few questions")
        return qs[:3]

    return ask_json(prompt, check, "You are a supportive mentor. Reply with valid JSON only.")


@app.route('/api/followups', methods=['POST'])
def followups():
    data = request.get_json(silent=True) or {}
    goal = txt(data.get("goal", ""), 100)
    level = data.get("level", "Beginner")
    if level not in LEVELS:
        level = "Beginner"
    if not goal:
        return jsonify({"error": "Send a goal"}), 400

    try:
        confidence = int(data.get("confidence") or 0)
        score = data.get("score")
        score = int(score) if score is not None else None
        total = data.get("total")
        total = int(total) if total is not None else None
    except (TypeError, ValueError):
        return jsonify({"error": "confidence, score and total must be numbers"}), 400

    try:
        questions = ai_followups(goal, level, confidence, score, total)
        source = "ai"
    except Exception as e:
        print("Follow-ups failed:", repr(e))
        questions = [q.format(goal=goal) for q in FALLBACK_FOLLOWUPS]
        source = "template"

    return jsonify({"questions": questions, "source": source})


# ====================== 4. RULE-BASED CHATBOT ======================
def clean_goals(raw):
    out = []
    for g in (raw or [])[:10]:
        if not isinstance(g, dict):
            continue
        try:
            hours = float(g.get("hoursPerDay", 0))
        except (TypeError, ValueError):
            hours = 0
        conf = g.get("confidence")
        out.append({
            "name": txt(g.get("name", ""), 100),
            "hoursPerDay": hours,
            "level": txt(g.get("level", ""), 20),
            "hasRoadmap": bool(g.get("hasRoadmap")),
            "confidence": conf if isinstance(conf, int) and 0 <= conf <= 5 else 0,
        })
    return out


def chat_reply(message, goals):
    m = message.lower()

    def has(*words):
        # a word counts if the message has a word that starts with it
        return any(re.search(r"\b" + re.escape(w), m) for w in words)

    no_roadmap = [g["name"] for g in goals if not g["hasRoadmap"]]

    if has("thank", "thx"):
        return "You're welcome! Keep going, one small step at a time. 🙂"

    if has("stress", "tired", "anxi", "sad", "bored", "overwhelm", "burnout", "burnt",
           "demotivat", "unmotivat", "lazy", "stuck", "distract", "can't focus", "cant focus"):
        return ("That is normal, and it does not mean you are failing. Try this: "
                "study for just 25 minutes, take a 5-minute break away from your phone, "
                "then pick the smallest task from your roadmap. "
                "You can also log how you feel in the mood check-in on the Overview page.")

    if has("motivat", "inspire", "encourage"):
        return ("Progress beats perfection. Even 30 focused minutes today moves you closer "
                "to your goal. Pick one task, finish it, and tick it off. 💪")

    if has("my goal", "goals", "progress", "status", "how am i"):
        if not goals:
            return "You have no goals yet. Click + New goal at the top to set your first one."
        lines = []
        for g in goals:
            road = "roadmap ready" if g["hasRoadmap"] else "no roadmap yet"
            conf = f"confidence {g['confidence']}/5" if g["confidence"] else "confidence not rated"
            lines.append(f"• {g['name']} ({g['level']}): {road}, {conf}")
        return "Here are your goals:\n" + "\n".join(lines)

    if has("roadmap"):
        if not goals:
            return "Set a goal first with + New goal, then click Generate roadmap on it."
        if no_roadmap:
            return "Open My goals and click Generate roadmap on: " + ", ".join(no_roadmap) + "."
        return "All your goals already have roadmaps. Open the Roadmaps section to view them."

    if has("quiz", "test", "exam", "mcq", "practice question"):
        return ("Open the Quizzes section and press Start quiz on a goal. You get 5 questions, "
                "and after the quiz you can rate your confidence.")

    if has("confiden", "rating", "rate"):
        return ("Confidence is a 1 to 5 rating of how well you feel you know a goal. "
                "Set it on a goal card or right after a quiz, and update it as you improve.")

    if has("resource", "video", "course", "book", "tutorial", "material", "link"):
        return ("Open the Resources section. For each goal you get video, course, article and "
                "practice links, plus a link for every week of your roadmap.")

    if has("follow-up", "follow up", "followup", "reflect"):
        return ("Click Follow-up questions on a goal card. You get 3 questions about that goal, "
                "and you can type and save your answers.")

    if has("schedule", "timetable", "today", "plan", "day", "daily", "routine", "how long", "hours", "time"):
        if not goals:
            return "Set a goal first, then I can suggest a daily study routine for it."
        g = goals[0]
        blocks = max(1, int(g["hoursPerDay"]))
        return (f"For {g['name']} you planned {g['hoursPerDay']:g} hours a day. Split it into about "
                f"{blocks} blocks of 50 minutes study and 10 minutes break. Spend about 60% on new "
                "topics, 30% on practice, and 10% revising yesterday's notes.")

    if has("mood", "feeling", "check-in", "check in"):
        return ("Use the mood check-in on the Overview page. Tap the emoji that matches how you feel "
                "today, and I will keep your last 7 check-ins there.")

    if has("help", "what can you", "commands", "features"):
        return ("I can help with: your goals and progress, roadmaps, quizzes, confidence ratings, "
                "resources, follow-up questions, a daily study routine, and motivation. Just ask!")

    if re.match(r"^\s*(hi+|hello|hey|namaste|good (morning|afternoon|evening))\b", m):
        if goals:
            return f"Hi! You have {len(goals)} goal(s). Ask me about your goals, quizzes, or a study routine."
        return "Hi! I am your study helper. Set a goal with + New goal and I can help you from there."

    return ("I did not understand that. Try asking about: my goals, roadmap, quiz, resources, "
            "confidence, a study routine, or say 'I feel stuck'.")


@app.route('/api/chat', methods=['POST'])
def chat():
    data = request.get_json(silent=True) or {}
    message = txt(data.get("message", ""), 500)
    if not message:
        return jsonify({"error": "Send a message"}), 400
    return jsonify({"reply": chat_reply(message, clean_goals(data.get("goals")))})


if __name__ == '__main__':
    app.run(debug=True, port=int(os.getenv("PORT", 5000)))