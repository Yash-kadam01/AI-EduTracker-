# AI EduTracker

**An AI-powered personal learning companion.**
A student sets a learning goal and gets a week-by-week roadmap for that exact skill, then checks their understanding with quizzes, confidence ratings and mood check-ins.

**Live demo:** https://ai-edutracker.web.app
_(The backend runs on a free server, so the first request after a quiet period can take up to 30 seconds.)_

## Screenshots

![Login page](screenshots/login.png)
![Dashboard](screenshots/dashboard.png)
![AI roadmap](screenshots/roadmap.png)

## Features

- Secure sign up, login and password reset (Firebase Authentication)
- Goal tracker: topic, hours per day, weeks and level, with delete
- AI roadmap: a week-by-week plan specific to the skill
- Mini quizzes: 5 multiple-choice questions with explanations
- Follow-up questions to help the learner reflect
- Confidence ratings and daily mood check-ins
- Curated learning resources for each goal
- Rule-based study chatbot that answers from the learner's own goals
- Fallback templates, so the app still works if the AI is unavailable

## Tech stack

| Layer             | Tools                                                                                |
| ----------------- | ------------------------------------------------------------------------------------ |
| Frontend          | React (Vite), react-router-dom, CSS                                                  |
| Backend           | Python, Flask, flask-cors, gunicorn                                                  |
| Database and auth | Firebase Authentication, Cloud Firestore, firebase-admin                             |
| AI                | Groq API (primary), Google Gemini API (optional backup)                              |
| Hosting           | Firebase Hosting (frontend), Render (backend), UptimeRobot (keeps the backend awake) |

## How it works

```
Browser (React)  --REST API (JSON)-->  Flask backend  -->  Groq / Gemini
       |
       +-- Firebase Auth + Firestore (users, goals, roadmaps, quiz results)
```

1. The student sets a goal in the React app, and it is saved to Firestore.
2. Clicking **Generate roadmap** sends a `POST /api/roadmap` request to the Flask backend.
3. The backend validates the input (0.5 to 12 hours a day, 1 to 24 weeks), asks the AI for JSON, checks the result, and returns it.
4. If every AI call fails, a built-in template is returned, so the app never crashes.

### API endpoints

| Method | Endpoint         | Purpose                        |
| ------ | ---------------- | ------------------------------ |
| GET    | `/`              | Health check                   |
| POST   | `/api/roadmap`   | Generate a roadmap for a goal  |
| POST   | `/api/quiz`      | Generate a 5-question quiz     |
| POST   | `/api/followups` | Generate 3 follow-up questions |
| POST   | `/api/chat`      | Rule-based chatbot reply       |

## Project structure

```
AI-EduTracker/
├── ai-edutracker-backend/    Flask API (app.py)
└── ai-edutracker-frontend/   React app (src/)
```

## Run it locally

You need Node.js, Python 3, a Firebase project (Authentication and Firestore enabled), and a free Groq API key.

### 1. Backend

```bash
cd ai-edutracker-backend
python -m venv venv
venv\Scripts\activate          # Windows (use: source venv/bin/activate on Mac/Linux)
pip install -r requirements.txt
```

Create a file named `.env` in this folder:

```
GROQ_API_KEY=your_groq_key
```

Download a service account key from Firebase (Project settings, then Service accounts), save it as `firebase-key.json` in this folder, then run:

```bash
python app.py
```

The backend runs at http://127.0.0.1:5000 and shows "AI EduTracker backend is running".

### 2. Frontend

```bash
cd ai-edutracker-frontend
npm install
npm run dev
```

Add your own Firebase web app settings in `src/firebase.js`. Then open http://localhost:5173.

### Environment variables

| Variable            | Where             | Purpose                                     |
| ------------------- | ----------------- | ------------------------------------------- |
| `GROQ_API_KEY`      | Backend           | Groq API key (primary AI)                   |
| `GEMINI_API_KEY`    | Backend, optional | Gemini key (backup AI)                      |
| `AI_ENABLED`        | Backend, optional | Set to `false` to use templates only        |
| `FIREBASE_KEY_JSON` | Backend (hosting) | Firebase service account JSON as text       |
| `FRONTEND_URL`      | Backend (hosting) | The website address allowed to call the API |
| `VITE_API_URL`      | Frontend build    | The backend address                         |

**Never commit `.env`, `firebase-key.json` or any API key.** They are listed in `.gitignore`.

## Security

- Passwords are handled by Firebase Authentication.
- Firestore rules let each user read and write only their own data.
- Secrets live in environment variables, not in the code.
- The backend only accepts requests from the configured website address (CORS).

## What we learned

- Building REST APIs and validating AI output
- Handling API rate limits and outages with fallbacks
- Full-stack deployment on free hosting
- Working as a team with Git and GitHub

## Team

Mini project, School of Engineering, Ajeenkya DY Patil University, Pune (2026-27).

- Yash Kadam
- Shreya Mhatre
- Lalit Naidu

## Future scope

Progress charts and analytics, a mobile app, an AI-based chatbot, study reminders, and roadmaps that adapt to quiz results.
