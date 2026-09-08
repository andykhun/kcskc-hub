# Staff Archive & Attendance Portal

A full-stack enterprise web application engineered for the Khmer Community of King County to manage staff records, track event attendance, and handle youth permission slips. Designed for high resilience in field environments, the system features offline-capable QR scanning, server-side pagination, and an on-premise Docker deployment architecture.

## 🚀 Technical Highlights
* **Offline-First QR Scanning:** Engineered a `localStorage` caching queue with a background sync manager to guarantee zero data loss during network outages in the field.
* **Resilient Data Architecture:** Implemented a soft-delete data model to safeguard complex relational records.
* **Optimized Performance:** Built strict server-side pagination and dynamic SQL filtering to handle thousands of community records without UI degradation.
* **Self-Hosted Infrastructure:** Fully containerized the frontend, backend, and PostgreSQL database via Docker for secure, on-premise deployment to a Synology NAS.

## ⚙️ Local Development Setup

### 1. Database Initialization
Ensure PostgreSQL is running locally, then initialize your tables using the provided schema:
```bash
psql -U postgres -d staffarchive -f schema.sql
```

### 2. Environment Variables
Create a `.env` file in both the `/backend` and `/frontend` directories.

**Backend (`/backend/.env`):**
```env
PORT=5000
DATABASE_URL=postgres://postgres:yourpassword@localhost:5432/staffarchive
```

**Frontend (`/frontend/.env`):**
```env
VITE_API_URL=http://localhost:5000/api
```

### 3. Running the Application
You will need two terminal windows to run the frontend and backend concurrently.

**Start the Backend:**
```bash
cd backend
npm install
npm run dev
```

**Start the Frontend:**
```bash
cd frontend
npm install
npm run dev
```