# SmartTravel
## 🚀 Overview
SmartTravel is an AI-powered travel recommendation platform that adapts to user behaviour and context in real time.
It integrates machine learning, uncertainty reasoning, and multi-source data such as weather and local events.

---

## 🧩 System Architecture
- **Frontend:** React Native (cross-platform, behavioural tracking)
- **Backend API Gateway:** Node.js + Express
- **Machine Learning Service:** FastAPI (Python)
- **Databases:**
  - MongoDB → behavioural logs
  - PostgreSQL → structured user data
  - Redis → caching
- **Containerisation:** Docker + Docker Compose

---

## 🧠 Branching Model
- `main`: Stable, submission-ready branch
- `dev`: Integration branch
- `feature-*`: Development branches (UI, backend, ML, etc.)

---

## 🧰 Installation & Setup Guide

### 1️⃣ Clone the Repository

```bash
git clone https://projects.cs.nott.ac.uk/comp2002/2025-2026/team12_project.git
cd team12_project
```

---

### 2️⃣ Backend, ML, and Database Setup (Docker)

Make sure you have **Docker** and **Docker Compose** installed.

Start all backend-related services:
```bash
docker compose up --build
```

**This will start:**

| Service | Port | Description |
|----------|------|-------------|
| Backend (Node.js) | 5000 | REST API Gateway |
| ML Service (FastAPI) | 8000 | AI Recommendation microservice |
| MongoDB | 27017 | Behavioural log database |
| PostgreSQL | 5432 | Structured data store |
| Redis | 6379 | Caching layer |

To stop all containers:
```bash
docker compose down
```

---

### 3️⃣ Frontend Setup (React Native)

#### 📦 Prerequisites
- **Node.js ≥ 18**
- **npm** or **yarn**
- **React Native CLI** (`@react-native-community/cli`)
- **Android Studio** and/or **Xcode** (for emulators/simulators)

---

### 4️⃣ Install Dependencies
From the project root:
```bash
cd frontend
npm install
```

---

### 5️⃣ CocoaPods Setup (iOS only)
If running on iOS, install CocoaPods (macOS only):
```bash
brew install cocoapods
```
Then install iOS native dependencies:
```bash
cd ios
pod install
cd ..
```

---

### 6️⃣ Run Metro Bundler
Metro is the JavaScript bundler used by React Native.

```bash
npm start
# or
yarn start
```
This starts Metro on **http://localhost:8081**

---

### 7️⃣ Launch the App

In a new terminal, with Metro still running:

#### ▶️ Android
```bash
npm run android
# or
yarn android
```

#### 🍎 iOS
```bash
npm run ios
# or
yarn ios
```
If simulators are not detected, open **Xcode → Settings → Platforms (or Components)**  
and download an iOS Simulator (e.g., *iPhone 15 Pro*), then retry `npm run ios`.

---

### 8️⃣ Connect the App to Backend Services

Create `frontend/src/utils/config.js` (if not already existing):

```js
import { Platform } from "react-native";

let baseIP;
if (Platform.OS === "android") baseIP = "10.0.2.2"; // Android emulator
else if (Platform.OS === "ios") baseIP = "localhost"; // iOS simulator
else baseIP = "192.168.1.100"; // Replace with your local IP for physical device testing

export const API_URL = `http://${baseIP}:5000`; // Backend API
export const ML_URL  = `http://${baseIP}:8000`; // ML service
```

Your React Native app will now connect automatically to the Dockerized backend and ML services.

---

### 9️⃣ Verify the Setup

Run the backend and ML service via Docker:
```bash
docker compose up
```

Start the React Native app (Android/iOS) and check that API calls succeed:

| URL | Expected Result |
|------|------------------|
| `http://localhost:5000/` | Backend responds ✅ |
| `http://localhost:8000/docs` | FastAPI docs open ✅ |

---

## 🧱 Tech Stack

| Layer | Technology | Purpose |
|--------|-------------|----------|
| **Frontend** | React Native | Cross-platform mobile UI & behavioural tracking |
| **Backend** | Node.js / Express | REST API Gateway |
| **ML Service** | FastAPI (Python) | Machine learning & uncertainty reasoning |
| **Databases** | MongoDB, PostgreSQL, Redis | Storage, structure & caching |
| **Containerisation** | Docker Compose | Unified deployment environment |

---

## ⚙️ Common Commands

| Action | Command |
|--------|----------|
| Rebuild containers | `docker compose build --no-cache` |
| Stop containers | `docker compose down` |
| View logs | `docker compose logs -f` |
| Reinstall pods | `cd ios && pod install` |
| Reload app | Press `r` in Metro terminal |
| Open Dev Menu | `Cmd + M` (macOS) or `Ctrl + M` (Windows/Linux) |

---

## 🧑‍💻 Contributors
**Team 12 — University of Nottingham**  
*SmartTravel Project (COMP2002 2025–2026)*

---

## 🧭 Additional Resources
- [React Native Documentation](https://reactnative.dev/docs/getting-started)  
- [FastAPI Documentation](https://fastapi.tiangolo.com/)  
- [Node.js Docs](https://nodejs.org/en/docs)  
- [Docker Compose Guide](https://docs.docker.com/compose/)  
- [CocoaPods Guide](https://guides.cocoapods.org/)  

---
