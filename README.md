# SmartTravel

## 🚀 Overview

**SmartTravel** is an AI-powered travel recommendation platform that adapts to user behaviour and context in real time.  
It integrates machine learning, uncertainty reasoning, and multi-source data such as weather and local events.

---

## 🧩 System Architecture

- **Frontend:** Expo React Native (cross-platform, behavioural tracking)
- **Backend API Gateway:** Node.js + Express
- **Machine Learning Service:** FastAPI (Python)
- **Databases:**
  - MongoDB → behavioural logs
  - PostgreSQL → structured user data
  - Redis → caching
- **Containerisation:** Docker + Docker Compose

---

## 🧠 Branching Model

- `main` — Stable, submission-ready branch  
- `dev` — Integration branch  
- `feature-*` — Individual development branches (UI, backend, ML, etc.)

---

## 🧰 Installation & Setup Guide

### 1️⃣ Clone the Repository

```bash
git clone https://projects.cs.nott.ac.uk/comp2002/2025-2026/team12_project.git
cd team12_project
```

---

### 2️⃣ Backend, ML, and Database Setup (Docker)

Make sure to add a `.env` file to the project source directory filled with

```OPENWEATHER_API_KEY=${OPENWEATHER_API_KEY}
GEOPIFY_API_KEY=${GEOPIFY_API_KEY}
GOOGLE_PLACES_API_KEY=${GOOGLE_PLACES_API_KEY}
TICKETMASER_API_KEY=${TICKETMASER_API_KEY}
PREDICTHQ_API_KEY=${PREDICTHQ_API_KEY}```

Make sure you have **Docker** and **Docker Compose** installed.

Start all backend-related services:

```bash
docker compose up --build
```

**This will start:**

| Service              | Port  | Description                    |
| -------------------- | ----- | ------------------------------ |
| Backend (Node.js)    | 5000  | REST API Gateway               |
| ML Service (FastAPI) | 8000  | AI Recommendation microservice |
| MongoDB              | 27017 | Behavioural log database       |
| PostgreSQL           | 5432  | Structured data store          |
| Redis                | 6379  | Caching layer                  |

To stop all containers:

```bash
docker compose down
```

---

### 3️⃣ Frontend Setup (Expo React Native)

#### 📦 Prerequisites

- **Node.js ≥ 18**
- **npm** or **yarn**
- **Expo CLI** (`npx expo` — installed automatically with Expo SDK)
- **Expo Go app** (for testing on mobile)
  - [iOS App Store](https://apps.apple.com/app/expo-go/id982107779)
  - [Google Play Store](https://play.google.com/store/apps/details?id=host.exp.exponent)

---

### 4️⃣ Install Dependencies

From the project root:

```bash
cd frontend
npm install
# or
yarn install
```

---

### 5️⃣ Start the Expo Development Server

Run:

```bash
npx expo start
# or
npm start
```

This opens the **Expo Developer Tools** in your browser and shows a QR code in the terminal.

---

### 6️⃣ Launch the App

#### ▶️ On a Physical Device

1. Open the **Expo Go** app on your phone.  
2. Scan the QR code from your terminal or browser.  
3. The app will load instantly (no native build required).

#### 🖥️ On an Emulator or Simulator

- **Android:**  
  Make sure Android Studio is installed and a virtual device is running, then press:

  ```
  a
  ```

- **iOS (macOS only):**  
  With Xcode and simulators installed, press:

  ```
  i
  ```

---

### 7️⃣ Connect the Expo App to Backend Services

Create a config file if it doesn’t exist:  
`frontend/src/utils/config.js`

```js
import { Platform } from "react-native";

let baseIP;
if (Platform.OS === "android") baseIP = "10.0.2.2"; // Android emulator
else if (Platform.OS === "ios") baseIP = "localhost"; // iOS simulator
else baseIP = "192.168.1.100"; // Replace with your local IP for physical devices

export const API_URL = `http://${baseIP}:5000`; // Backend API
export const ML_URL  = `http://${baseIP}:8000`; // ML service
```

✅ Expo automatically reloads changes, so no rebuild is needed.

---

### 8️⃣ Verify the Setup

1. Start backend and ML services via Docker:

   ```bash
   docker compose up
   ```
2. Start the Expo app:

   ```bash
   npx expo start
   ```
3. Verify API connectivity:

| URL                          | Expected Result     |
| ---------------------------- | ------------------- |
| `http://localhost:5000/`     | Backend responds ✅  |
| `http://localhost:8000/docs` | FastAPI docs open ✅ |

---

## 🧱 Tech Stack

| Layer                | Technology                 | Purpose                                  |
| -------------------- | -------------------------- | ---------------------------------------- |
| **Frontend**         | Expo React Native          | Cross-platform UI & behavioural tracking |
| **Backend**          | Node.js / Express          | REST API Gateway                         |
| **ML Service**       | FastAPI (Python)           | Machine learning & uncertainty reasoning |
| **Databases**        | MongoDB, PostgreSQL, Redis | Storage, structure & caching             |
| **Containerisation** | Docker Compose             | Unified deployment environment           |

---

## ⚙️ Common Commands

| Action             | Command                           |
| ------------------ | --------------------------------- |
| Start Expo         | `npx expo start`                  |
| Run on Android     | `a`                               |
| Run on iOS         | `i`                               |
| Clear cache        | `npx expo start -c`               |
| Stop containers    | `docker compose down`             |
| Rebuild containers | `docker compose build --no-cache` |
| View Docker logs   | `docker compose logs -f`          |

---

## 🧑‍💻 Contributors

**Team 12 — University of Nottingham**  
*SmartTravel Project (COMP2002 2025–2026)*

---

## 🧭 Additional Resources

- [Expo Documentation](https://docs.expo.dev/)  
- [React Native Docs](https://reactnative.dev/docs/getting-started)  
- [FastAPI Docs](https://fastapi.tiangolo.com/)  
- [Node.js Docs](https://nodejs.org/en/docs)  
- [Docker Compose Guide](https://docs.docker.com/compose/)  

---
