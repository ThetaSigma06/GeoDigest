# GeoDigest — Geo-Spatial News Intelligence Platform

GeoDigest is a full-stack news aggregation, sentiment-mapping, and AI summarization platform built with **Spring Boot**, **React.js**, **Node.js**, **PostgreSQL**, and **MongoDB Atlas Vector Search**.

## Architecture & Tech Stack

- **Backend (`backend-java/`):** Java, Spring Boot (Spring MVC), Spring Data JPA, JWT authentication (`jjwt` + BCrypt), PostgreSQL (with H2 in-memory fallback for local dev), JUnit 5 & Mockito.
- **AI / NLP / RAG Worker (`node-worker/`):** Node.js, Express, Google Gemini (`@google/genai`) for article summarization, location extraction, and 768-d embeddings (`gemini-embedding-001`), MongoDB Atlas Vector Search (`$vectorSearch`) for multi-turn conversational Q&A over saved articles, NewsAPI.org / TheNewsAPI integration, and NLP-based sentiment analysis (`sentiment`).
- **Frontend (`frontend-react/`):** React 18 + Leaflet interactive world map with color-coded sentiment markers, favorites management, AI summary digest modal, and multi-turn RAG Q&A chat.

## Key Features

- **Geo-Spatial News Mapping:** Search any topic to fetch live news, extract locations via Gemini, resolve coordinates, and plot sentiment-coded markers (Positive, Neutral, Negative) on an interactive Leaflet map.
- **AI Summarization:** Generates concise per-article summaries and an aggregated AI Summary Digest.
- **JWT Authentication & Persistence:** Secure user registration/login with BCrypt password hashing, signed JWTs, and PostgreSQL/JPA persistence for users and favorited articles.
- **RAG Pipeline (768-d Vectors):** Embeds saved articles with Gemini Embedding API (`768-d`) and queries MongoDB Atlas Vector Search for multi-turn conversational Q&A over your favorites.

## Getting Started

### 1. Configure Environment Variables
Copy `.env.example` to `.env` in the repository root and set your keys:

```env
aiapi=your_gemini_api_key
newsapi=your_newsapi_key
MONGODB_URI=your_mongodb_atlas_uri
JWT_SECRET=your_random_secret_at_least_32_chars
```

### 2. Install Dependencies
```powershell
cd node-worker; npm install
cd ..\frontend-react; npm install
```

### 3. Run the Application
Start all three services (Spring Boot on `:8080`, Node.js worker on `:3001`, React frontend on `:3000`):

```powershell
.\start.ps1
```

*(To use PostgreSQL instead of the default H2 local database, run `backend-java` with `-Dspring-boot.run.profiles=postgres` or set `SPRING_DATASOURCE_URL`.)*

## Running Tests

```powershell
cd backend-java
mvn test
```
