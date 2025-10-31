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

## 🧰 Setup Instructions

### 1️⃣ Clone the repo
```bash
git clone <https://projects.cs.nott.ac.uk/comp2002/2025-2026/team12_project.git>
cd team12_project
```
### 2️⃣ Install dependencies
#### Frontend
```bash
cd frontend
npm install
```
#### Backend (Node.js)
```bash

cd backend
npm install
```
#### ML Service (FastAPI)
```bash

cd ml_service
pip install -r requirements.txt
```
#### 3️⃣ Run with Docker
```bash
docker-compose up --build
```

### 🧱 Tech Stack
| Layer          | Technology              | Purpose                          |
|----------------|------------------------|----------------------------------|
| Frontend       | React Native           | User interface, behavioural tracking |
| Backend        | Node.js / Express      | REST API gateway                 |
| ML Service     | FastAPI (Python)       | Recommendation & uncertainty analysis |
| Databases      | MongoDB, PostgreSQL, Redis | Storage, structure, caching      |
| Containerisation | Docker Compose       | Unified deployment               |

### 🧑‍💻 Contributors
Team 12 — University of Nottingham SmartTravel Project

---