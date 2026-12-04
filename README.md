# ReserveArena

**ReserveArena** is a multi-sport turf & court reservation platform paired with a live MongoDB-connected **Role-Based Access Control (RBAC) AI Assistant** and Owner Admin financial operations portal.

---

## Project Overview

ReserveArena enables sports club members to browse arenas, inspect base and peak hourly tariffs, reserve time slots with optional equipment add-ons, and manage personal bookings—while giving the facility Owner Admin a dedicated revenue, expense, and reservation ledger.

An embedded floating **Arena Assistant** (`ChatWidget`) connects directly to the Express + MongoDB Atlas backend (`POST /api/chat`), executing database queries scoped strictly to the authenticated user's role.

### Core Capabilities
- **Club Booking Flow:** Browse *Green Football Turf*, *Bright Blue Pickleball Court*, and *Indoor Box Cricket Net*, pick 5-day time slots with conflict prevention, add match gear, and view personal bookings.
- **Owner Admin Operations Portal:** Live **Gross Revenue**, **Total Expenses**, and **Net Profit** KPIs, an operational expense entry form backed by MongoDB (`GET`/`POST /api/admin/expenses`), and a complete club reservations table.
- **RBAC Database Assistant:** Role-aware prompt chips, live MongoDB query/aggregation inspection (`[MONGO / QUERY]`), and explicit `ACCESS DENIED — RBAC GUARDRAIL` enforcement when restricted queries are attempted by standard players.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Axios, Lucide React |
| **Backend** | Node.js, Express.js 5, Mongoose 9, CORS, dotenv, `@google/genai` (optional Gemini 2.5 Flash formatting) |
| **Database** | MongoDB Atlas cloud cluster (`User`, `Arena`, `Equipment`, `Booking`, `Expense` collections) |

---

## Role-Based Access Control (RBAC) Architecture

ReserveArena enforces a **single Owner Admin** and **multi-player** security model across both UI routes, REST API headers, and chatbot queries:

1. **Identity & Session Persistence:**
   - The frontend persists the active user in `localStorage` (`reservearena_user`) and attaches `user-id` automatically via the Axios request interceptor in `frontend/src/api/client.js`.
   - Public sign-ups (`POST /api/auth/signup`) always assign `role: 'user'` and block registration of `admin@reservearena.com`.
2. **REST Endpoint Guardrails (`backend/server.js`):**
   - `GET /api/admin/expenses` and `POST /api/admin/expenses` invoke `verifyAdminHeader` to verify the `user-id` header maps to `role === 'admin'` in MongoDB, returning HTTP `403` otherwise.
3. **Chatbot RBAC Guardrails (`backend/rbacChatbot.js`):**
   - **Standard Players (`role: 'user'`):** Scoped strictly to public arena rates (`Arena`), equipment rentals (`Equipment`), anonymized booked time slots (`Booking` without user IDs or amounts), and their own bookings (`{ user_id: user.id }`).
   - **Blocked Queries (`BLOCKED_BY_RBAC_POLICY`):** Any non-admin query referencing `revenue`, `profit`, `expenses`, `earnings`, `income`, `salaries`, `all users`, `passwords`, `other bookings`, `who booked`, `financials`, or `ledger` is immediately intercepted before query execution and returns `{ blocked: true, sql_query: 'BLOCKED_BY_RBAC_POLICY' }`, rendering the **`ACCESS DENIED — RBAC GUARDRAIL`** badge in the UI.
   - **Owner Admin (`admin@reservearena.com`):** Authorized to execute live MongoDB aggregations for gross revenue, revenue breakdown by arena, net profit, operational expenses, registered accounts, and all club bookings.

---

## Local Setup Instructions

### 1. Configure Backend Environment Variables
Copy the example environment file and add your MongoDB Atlas connection string:

```bash
cp backend/.env.example backend/.env
```

Edit `backend/.env`:

```env
PORT=8000
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/reservearena?retryWrites=true&w=majority
# Optional: enable Gemini natural-language formatting for query results
# GEMINI_API_KEY=your_gemini_api_key
```

> `backend/.env` is ignored by `.gitignore` and will never be committed to version control.

### 2. Install Dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### 3. Run Both Servers

Start the Express + MongoDB Atlas API on port `8000` (auto-seeds initial users, arenas, equipment, sample bookings, and sample expenses if the collections are empty):

```bash
cd backend
node server.js
```

In a separate terminal, start the React + Vite frontend on port `5173`:

```bash
cd frontend
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Demo Credentials

| Role | Name | Email | Password |
| :--- | :--- | :--- | :--- |
| **Owner Admin** (`admin`) | Arena Owner | `admin@reservearena.com` | `admin123` |
| **Sample Player** (`user`) | Kavy | `kavy@reservearena.com` | `user123` |
| **Sample Player** (`user`) | Rohan Mehta | `rohan@reservearena.com` | `user123` |
