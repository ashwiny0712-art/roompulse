# RoomPulse — Live Campus Room & Lab Finder

A full-stack Progressive Web App (PWA) built for **Thakur Shyamnarayan Engineering College (TSEC)** to help students, faculty, and event committees instantly find empty classrooms and labs.

**Live App:** [roompulseapp.vercel.app](https://roompulseapp.vercel.app)

## Features
- **Live Floor Grid:** Color-coded view showing available, occupied, and booked rooms/labs at a glance.
- **Smart Filtering:** Quickly filter spaces by availability, floor, or room type.
- **Timetable Parsing & Booking:** View schedules and manage room bookings seamlessly.
- **Issue Alerts:** Report and track classroom or lab maintenance issues.
- **Role-Based Access:** Separate Student and Admin login flows powered by Firebase Authentication.

## Tech Stack
- **Frontend:** React, Vite, Tailwind CSS (PWA)
- **Backend & Database:** Firebase Authentication & Cloud Firestore
- **AI & Prototyping:** Google AI Studio
- **Deployment & CI/CD:** GitHub → Vercel

## Local Setup

1. **Clone the repository:**
   ```bash
   git clone [https://github.com/ashwiny0712-art/roompulse.git](https://github.com/ashwiny0712-art/roompulse.git)
   cd roompulse
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your Firebase project values:
   ```env
   VITE_FIREBASE_API_KEY=
   VITE_FIREBASE_AUTH_DOMAIN=
   VITE_FIREBASE_PROJECT_ID=
   VITE_FIREBASE_STORAGE_BUCKET=
   VITE_FIREBASE_MESSAGING_SENDER_ID=
   VITE_FIREBASE_APP_ID=
   VITE_FIREBASE_DATABASE_ID=(default)
   # Optional:
   # VITE_FIREBASE_MEASUREMENT_ID=
   ```

4. **Run the development server:**
   ```bash
   npm run dev
   ```

## Security Notes
- No hardcoded Firebase configuration files are stored in this repository.
- Client-side Firebase values are injected via `VITE_FIREBASE_*` environment variables, while server-side secrets (`GEMINI_API_KEY`, `ADMIN_PASSCODE`, `DISABLE_DEMO_LOGIN`) are kept strictly encrypted in Vercel.
- Data access is governed by Firestore Security Rules and Firebase Authorized Domains.
