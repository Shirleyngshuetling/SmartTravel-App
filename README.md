# SmartTravel
Smart Travel is an intelligent travel recommendation platform that adapts to user behavior in real time. It learns from the user's recommendations and preferences to suggest attractions, restaurants and hotels tailored to budget, context and mood. 

## Demo
 
SmartTravel provides an intuitive mobile interface for discovering, saving, and planning travel experiences:

- **Explore and Browsse Recommendations**:

<img src="admin_documents/Images/readme_images/explore_page.png" width="200" height ="300" alt="Explore Page" />
<img src="admin_documents/Images/readme_images/search_page.png" width="200" height ="300" alt="Search Page" />


- **Explore information about places**:

<img src="admin_documents/Images/readme_images/poi_info.png" width="200" height ="300" alt="Info1" />
<img src="admin_documents/Images/readme_images/poi_info2.png" width="200" height ="300" alt="Info2" />

- **Move items from trip bag into your schedule**:

<img src="admin_documents/Images/readme_images/schedule_overview_page.png" width="200" height ="300" alt="Schedule Overview" /> 

- **Plan Your Trip**:

<img src="admin_documents/Images/readme_images/schedule_day_plan.png" width="200" height ="300" alt="Schedule Day" />
<img src="admin_documents/Images/readme_images/schedule_day_poi_plan.png" width="200" height ="300" alt="Schedule Day POI" />

---

## Key Features 
- **Personalised Recommendations**: Dynamic preference tracking adapts suggestions based on real-time interaction patterns and behavioral signals.
- **Personalised Itineraries**: Create and manage customised travel plans with AI-assisted scheduling and optimisation.
- **Smart Tripbag**: Save favourite locations and receive contextually relevant suggestions for related places.
- **Real-Time Context**: Recommendations adjust based on weather, local events, time of day, and travel dates.
- **Multi-Language Support**: Available in 7 languages

---


## Tech Stack 

| Layer | Technology | Purpose |
|-------|-----------|---------|
| **Frontend** | Expo React Native | Cross-platform mobile app (iOS/Android) with behavioral tracking |
| **Backend API** | Node.js + Express | RESTful API |
| **ML Service** | FastAPI (Python) | Recommendation engine with uncertainty reasoning |
| **Databases** | PostgreSQL, MongoDB, Redis | Relational data, behavioral logs, session state |
| **Infrastructure** | Docker + Docker Compose | Containerized microservices deployment |
 
---

## Installation & Setup Guide

### Preresquites 
- Docker & Docker Compose (v4+)
- Node.js v18+
- Expo Go app (iOS: App Store / Android: Google Play)
- Python 3.11+ (optional, for ML development)

### 1️. Clone and configure

You can learn more about the environment variables and what they do in [Environment Variable](ENVIRONMENT_VARIABLES.md)

```bash
git clone https://projects.cs.nott.ac.uk/comp2002/2025-2026/team12_project.git
cd team12_project

# Copy the template file into a new .env file (see below). This should never be committed to version control.

cp .env.template .env
# Customize .env values if needed
```

### 2. Start Backend Services

From the project root, run: 
```bash
docker compose up --build -d
```

**This will start the backend-related services:**

| Service              | Port  | Description                    |
| -------------------- | ----- | ------------------------------ |
| Backend | 5001 | REST API Gateway |
| ML Service (fastAPI) | 8000 | AI Recommendation engine |
| MongoDB | 27017 | User events & behavioural logs |
| PostgreSQL | 5432 | Strucured relational data store |
| Redis | 6379 | Session state & caching |
| Ollama | 11434 | Local LLM inference (optional) |
| Mock Google API |  3001 | Can be used instead of real google API. Provides basic data for testing | 

Wait for all containers to report healthy status. Verify:
- Backend: http://localhost:5001/
- ML Service Docs: http://localhost:8000/docs

To stop all containers:
```bash
docker compose down
```
## 3 - Create a virtual environment 
```bash
python -m venv .venv 
source .venv/bin/activate or .venv/Scripts/activate.ps1  
pip install -r ml_service/requirements.txt 
```
On some systems you may need to run python3 instead of python
 
## 4 - Seed the Database (ML Training Data) - first time only!
 
- You can edit the `CITIES` that are fetched by modifying the [Taxonomy file](ml_service/app/taxonomy.py). The initial 10 cities may take a while to run through the pipeline.
- To load initial POI data and run the ML data pipeline, navigate to the ML service and run the fetch scripts: 
 
```bash
cd ml_service
bash main_pipeline.sh or .\main_pipeline.bat 
 
 
#Then run the dataset pipeline to insert relevant data into postgres. 
cd ../database/dataset_pipeline 
python seed_cities.py 
python prepare_places_for_db.py 
python insert_pois.py 
```
 
## 5 - Start Frontend  
```bash
cd frontend 
npm install 
npx expo start 
 ```
Scan the QR code with Expo Go on your movile device, or press:
- a for Android emulator (Android studio required)
- i for iOS simulator (macOS + Xcode required)

### Common Commands Cheat Sheet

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

## Architecture Overview
SmartTravel uses a 4-layer microservices architecture:
```
Presentation Layer (Expo React Native)
         |
API Gateway Layer (Node.js + Express)
         |
Machine Learning Layer (FastAPI)
         |
Data Layer (PostgreSQL, MongoDB, Redis)
```
**Key Design Principles** 
- Decoupled architecture for independent scaling
- Polyglot persistence (PostgreSQL for relational data, MongoDB for behavioral logs)
- Graceful degradation when external services fail
- Behavioral event sourcing for continuous learning

**Frontend Responsibilities**
- Cross-platform UI for iOS and Android
- Real-time behavioral tracking (card impressions, dwell time, interactions)
- Offline-first event queuing with automatic sync
- Geospatial interaction (maps, location services)

**Backend Responsibilities**
- REST API orchestration across all services
- User authentication and session management
- Request validation and error handling
- Routing between frontend, ML service, and databases

**ML Service Responsibilities**
- Real-time recommendation ranking (DeepFM + XGBoost fusion)
- Feature aggregation from behavioral events
- Continuous model retraining and hot-reloading
- Context-aware scoring (weather, events, time-of-day)

**Data Layer**
- **PostgreSQL**: Users, travel plans, POI metadata, itineraries
- **MongoDB**: User interaction events, feature store, recommendation logs
- **Redis**: Session tokens, password reset challenges

---

## Development Workflow

### Branching Strategy
```
main       <- stable, submission-ready (tagged releases)
  |
dev        <- integration branch (daily development)
  |
<issue-id>-scrum-<scrum-id>-<short-description>  <- individual feature branches 
```

### Running Tests
 
```bash
# Backend unit & integration tests
cd backend && npm test
 
# Watch mode (backend)  - re-runs tests continuously on file save
npm run test:watch
 
# Frontend component tests
cd frontend && npm test

# ML Service: API Test - targets fastAPI endpoints
cd ml_service && pytest tests/ -m api 
 
# ML service tests
cd ml_service && pytest tests/unit/ -v
 
# Full system test (Docker)
./run-tests.sh
```
### Code Style & Conventions
In inidividual folder's README, e.g. backend, ml service and frontend.

## Common Commands
 
| Task | Command |
|------|---------|
| Start all services | `docker compose up --build` |
| Stop all services | `docker compose down` |
| View service logs | `docker compose logs -f <service>` |
| Run frontend | `cd frontend && npx expo start` |
| Run backend tests | `cd backend && npm test` |
| Run ML tests | `cd ml_service && pytest` |
| Rebuild containers | `docker compose build --no-cache` |
| Reset databases | `docker compose down -v` (removes volumes) |


## Troubleshooting
 
**Containers won't start:**
```bash
docker compose down -v
docker compose build --no-cache
docker compose up
```
 
**Port conflicts:**
- Change ports in `.env` and `docker-compose.yml`

**Frontend can't connect to backend:**
- Ensure Docker services are running: `docker compose ps`
- Verify network connectivity: `curl http://localhost:5001/`
- Check backend logs: `docker compose logs backend`

**Database won't seed:**
- Ensure PostgreSQL and MongoDB are healthy: `docker compose logs postgres mongodb`
- Re-run seed scripts with fresh volumes: `docker compose down -v && docker compose up --build`

## Architecture Documentation
 
For in-depth technical details, refer to:
 
- **software manual** - Complete system architecture, data flows, algorithms, and design patterns
- **backend/docs/** - Full API endpoint reference, backend design, coding conventions
- **database/database_design.md** - Entity relationship diagrams and schema
- **ml_service/model/DOCUMENTATION.md** - ML model architecture and training pipeline

## Key Concepts
 
**Behavioral Event Sourcing**: The frontend captures user interactions (card views, dwell time, clicks) and sends them to the backend, which aggregates them into learned preferences for model training.
 
**Feature Aggregation Pipeline**: The ML service computes engagement metrics, category affinities, and confidence-weighted preference vectors from raw behavioral logs.
 
**Graceful Degradation**: If the ML service, weather API, or routing service fails, the app falls back gracefully (popularity rankings, cached data, Haversine distances) rather than crashing.
 
**Dynamic Preference Tracking**: Rather than relying on static onboarding preferences, the system continuously learns from dwell time, clicks, saves, and feedback events to refine recommendations.
 
**Thompson Sampling**: Recommendations balance exploitation (known preferences) with exploration (uncertain but promising new destinations) using Thompson sampling over preference tag posteriors.


## Team & Contributing
 
SmartTravel is developed by **Team 12** at the University of Nottingham (COMP2002, 2025-2026).

**Contributors:** 
- Elizabeth Hickmott, psyeh8 
- Ben Thompson, psybt4 
- Shirley Shuet Ling Ng, hfysn7 
- Ethan Williamson, psyew6 
- Hanze Jin, scyhj5 
- Qusai Khalid Rashid Al Tobi, psyqa1 
- Zixin Chen, scyzc13 
- Zizhen Liu, scyzl18 

---

## External Resources
 
- [Expo Documentation](https://docs.expo.dev/)
- [React Native Docs](https://reactnative.dev/)
- [Express.js Guide](https://expressjs.com/)
- [FastAPI Docs](https://fastapi.tiangolo.com/)
- [Docker Compose Documentation](https://docs.docker.com/compose/)
- [PostgreSQL Manual](https://www.postgresql.org/docs/)
- [MongoDB Manual](https://docs.mongodb.com/manual/)
- [PyTorch Documentation](https://pytorch.org/docs/)

---
