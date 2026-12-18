# TaskMaster: Modern Project Management Dashboard 🚀

Welcome to **TaskMaster** — a next-generation productivity board and project management tool inspired by modern platforms like Notion, Trello, and Asana. TaskMaster combines a visually appealing interface with powerful features for solo users and teams, making productivity organized, interactive, and fun.

**Live demo:** https://task-master-final-six.vercel.app

---

## ⚡ Features

- **Kanban Workflow**: Drag-and-drop columns (Backlog, In Progress, Review, Done) with seamless updates and instant feedback.
- **Pinned Tasks**: Highlight important tasks for quick access.
- **Recent Activity Feed**: Instantly view your latest actions, task additions, and completions.
- **Analytics Dashboard**: Visual KPIs, colorful charts, and stats about productivity and assignees.
- **Scratchpad**: Jot down quick notes or tasks for your session.
- **Project Roadmap**: Customizable initiatives, filters, and detailed cards for high-level planning.
- **Profile & Theme Switcher**: Toggle between modern light and dark mode; see your avatar and user info in the sidebar.
- **Notification Toasts**: Real-time popups for actions and feedback.
- **Responsive Design**: Made for desktop and mobile.

---

## 🛠️ Tech Stack

- **Frontend**: Vanilla JavaScript, HTML5, Custom CSS (with CSS variables and SVG icons)
- **Backend**: Node.js, Express
- **Database**: MongoDB
- **Authentication**: session tokens stored in MongoDB, passwords hashed with scrypt
- **Other Libraries**: dotenv, localStorage

---

## 🚀 Quick Start

You need Node.js 20.10 or later and a MongoDB database (a local `mongod` or a MongoDB Atlas cluster).

### 1. **Clone The Repo**

```bash
git clone https://github.com/thenamakop/TaskMaster_Final.git
cd TaskMaster_Final/v2_withbackend
```

### 2. **Configure Environment**

Copy `.env.example` to `.env` and fill it in. `.env` is ignored by git, so your connection string stays on your machine.

| Variable | What it is | Default |
|---|---|---|
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017` |
| `DB_NAME` | Database name | `taskmaster` |
| `PORT` | Port for the local server | `3000` |

### 3. **Install & Run**

```bash
npm install
npm start
```

### 4. **Open The Dashboard**

Go to http://localhost:3000, create an account on the sign-up page, and you land on the dashboard.

### Project Layout

- `server.js`: the Express app (API, sessions, and the signed-in pages)
- `public/`: the stylesheet, the scripts, and the login and sign-up pages, the only files served as they are
- `views/`: the dashboard, tasks, inbox and analytics pages, sent only to a signed-in user
- `data/app-data.json`: demo notifications, projects and roadmap, served to signed-in users at `/api/app-data`

### Deploying On Vercel

Import the repo with **Root Directory** `v2_withbackend`; Vercel detects Express from `server.js`. Add `MONGODB_URI` and `DB_NAME` as environment variables. Vercel serves `public/` itself and runs `server.js` for everything else.

---

## 👩‍💻 Usage Guide

| Action              | How                                     |
|---------------------|-----------------------------------------|
| Move tasks          | Drag & drop Kanban cards                |
| Pin/unpin           | Click the star icon on a task           |
| Quick Add           | Type in scratchpad, hit Enter           |
| Toggle theme        | Use the sidebar switcher                |
| View analytics      | Go to Analytics page                    |
| Project Roadmap     | Filter and view details on Roadmap      |

- **Notifications**: Get real-time popups for task actions.
- **Scratchpad**: Use for notes, todos, or quick reminders.

---

## 🧩 Core Concepts

- **AppCore (JavaScript Class)**  
  Initializes the app, user data, theme preferences, sidebar, notifications, and renders Kanban boards.
- **Analytics**  
  Fetches tasks, calculates metrics, and visualizes with customizable charts.
- **Roadmap**  
  Initiative cards, modal dialogs with descriptions, filters by status/quarter/owner.

---

## 🔒 API Endpoints

```sh
POST   /api/auth/login      # Log in
POST   /api/auth/signup     # Sign up
GET    /api/auth/me         # Fetch user profile
POST   /api/auth/logout     # Log out
DELETE /api/auth/account    # Delete your account, your tasks and your sessions
GET    /api/app-data        # Demo notifications, projects and roadmap
GET    /api/tasks           # List tasks
POST   /api/tasks           # Create task
PATCH  /api/tasks/:id       # Edit/move/pin/unpin
DELETE /api/tasks/:id       # Delete task
```

Protected routes need the session token from login or sign-up, sent as `Authorization: Bearer <token>`. The browser keeps it in localStorage, and in a cookie for the page requests.

---

## 🎨 Customization & Extensibility

- Add or edit board columns/statuses (in `js/app.js`)
- Extend analytics charts with new metrics (in `js/analytics.js`)
- Modify theme styles in `styles.css` (easy with CSS variables)
- Add or rearrange sidebar navigation links

---

## 🦺 Security

- Passwords are hashed with scrypt; sessions expire after 7 days, and expired ones are removed from the database
- Sign-up and task input is checked (lengths, email format, allowed priorities and statuses); request bodies are capped at 100kb
- The session cookie is SameSite=Lax, and Secure over HTTPS
- Rate limiting on login and sign-up isn't implemented yet
- Every API route and every signed-in page checks the session
- Only `public/` is downloadable; the server code, `.env`, `data/` and the signed-in pages are not
- The frontend and the API share one origin, so there is no CORS

---

## Screenshots

> _Add screenshots/gifs of the Kanban board, analytics dashboard, roadmap, and different theme modes for visual reference._

---

## ✨ Contributing

Pull requests for features, themes, improvements, or fixes are welcome!

---

## 🪪 License

MIT License. Free to use, modify, and share.

---

## About

Created and maintained by [@thenamakop](https://github.com/thenamakop)
Co-Authors : Nishchay Sethi - [@nishchay1606](https://github.com/nischay1606) & Nitish Kalkal

---
