const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const express = require('express');
const cors = require('cors');
const axios = require('axios');
const mongoose = require('mongoose');
const Sentiment = require('sentiment');
const { GoogleGenAI } = require('@google/genai');

const app = express();
const sentiment = new Sentiment();
const PORT = process.env.NODE_WORKER_PORT || 3001;
const NEWSAPI_ORG_EVERYTHING = 'https://newsapi.org/v2/everything';
const NEWSAPI_ORG_HEADLINES = 'https://newsapi.org/v2/top-headlines';
const THENEWSAPI_URL = 'https://api.thenewsapi.com/v1/news/all';

const ai = process.env.aiapi ? new GoogleGenAI({ apiKey: process.env.aiapi }) : null;
const FALLBACK_MODELS = [
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
  'gemini-3-flash',
  'gemini-2.5-flash',
];

// Load geo datasets once at startup
const cities = JSON.parse(fs.readFileSync(path.join(__dirname, '../cities.json'), 'utf-8'));
const countries = JSON.parse(fs.readFileSync(path.join(__dirname, '../countries.json'), 'utf-8'));

// MongoDB Atlas Vector Search model for 768-d article embeddings
const favoriteEmbeddingSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  articleId: { type: String, required: true },
  title: { type: String, required: true },
  summary: { type: String, default: '' },
  url: { type: String, default: '' },
  location: { type: String, default: 'Global' },
  embedding: { type: [Number], required: true },
  savedAt: { type: Date, default: Date.now },
});
favoriteEmbeddingSchema.index({ userId: 1, articleId: 1 }, { unique: true });
const FavoriteEmbedding = mongoose.model('FavoriteEmbedding', favoriteEmbeddingSchema);

let mongoConnected = false;
if (process.env.MONGODB_URI) {
  mongoose
    .connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 })
    .then(() => {
      mongoConnected = true;
      console.log('[node-worker] Connected to MongoDB for Vector Search RAG');
    })
    .catch((err) => {
      console.warn('[node-worker] MongoDB not connected (RAG will use fallback):', err.message);
    });
}

app.use(cors());
app.use(express.json({ limit: '2mb' }));

async function generateContentWithFallback(requestOptions) {
  if (!ai) {
    throw new Error('Gemini API key (aiapi) is not configured');
  }
  let lastError;
  for (const model of FALLBACK_MODELS) {
    try {
      return await ai.models.generateContent({ ...requestOptions, model });
    } catch (err) {
      lastError = err;
      const shouldFallback =
        err.status === 'RESOURCE_EXHAUSTED' ||
        err.status === 'NOT_FOUND' ||
        (err.message && (err.message.includes('429') || err.message.includes('404'))) ||
        err.code === 429 ||
        err.code === 404;
      if (shouldFallback) continue;
      throw err;
    }
  }
  throw lastError;
}

async function generateEmbedding768(text) {
  if (!ai) {
    throw new Error('Gemini API key (aiapi) is not configured');
  }
  const result = await ai.models.embedContent({
    model: 'gemini-embedding-001',
    contents: text,
    config: { outputDimensionality: 768 },
  });
  return result.embeddings[0].values;
}

function resolveLocation(cityName, countryName, fallbackText = '') {
  if (cityName) {
    const target = cityName.trim().toLowerCase();
    const hit = cities.find((c) => c.city.toLowerCase() === target);
    if (hit) return { location: hit.city, lat: hit.latitude, lon: hit.longitude };
  }
  if (countryName) {
    const target = countryName.trim().toLowerCase();
    const hit = countries.find((c) => c.name.toLowerCase() === target);
    if (hit) return { location: hit.name, lat: hit.latitude, lon: hit.longitude };
  }
  for (const city of cities) {
    if (city.city.length >= 5 && fallbackText.includes(city.city)) {
      return { location: city.city, lat: city.latitude, lon: city.longitude };
    }
  }
  for (const country of countries) {
    if (fallbackText.includes(country.name)) {
      return { location: country.name, lat: country.latitude, lon: country.longitude };
    }
  }
  return { location: 'Global', lat: 0, lon: -160 };
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  return normA && normB ? dot / (Math.sqrt(normA) * Math.sqrt(normB)) : 0;
}

app.get('/health', (_req, res) => {
  res.json({ status: 'UP', service: 'geodigest-node-worker', mongoConnected });
});

app.post('/api/analyze', (req, res) => {
  const { text = '' } = req.body || {};
  const result = sentiment.analyze(text);
  const label = result.score > 0 ? 'POSITIVE' : result.score < 0 ? 'NEGATIVE' : 'NEUTRAL';
  const senti = result.score > 0 ? 1 : result.score < 0 ? -1 : 0;
  res.json({
    score: result.score,
    comparative: result.comparative,
    label,
    senti,
  });
});

async function fetchRawNews(query, limit) {
  const apiKey = process.env.newsapi;
  // 1. Try NewsAPI.org /v2/everything
  try {
    const res = await axios.get(NEWSAPI_ORG_EVERYTHING, {
      params: { q: query, language: 'en', sortBy: 'relevancy', pageSize: Math.max(limit * 2, 10), apiKey },
      timeout: 15000,
    });
    const articles = (res.data?.articles || []).filter((a) => a.title && a.title !== '[Removed]');
    if (articles.length > 0) return articles.slice(0, limit);
  } catch (err) {
    if (err.response?.status === 401) {
      // Key might be for thenewsapi.com instead of newsapi.org
      const tnRes = await axios.get(THENEWSAPI_URL, {
        params: { api_token: apiKey, search: query, language: 'en', limit },
        timeout: 15000,
      });
      return tnRes.data?.data || [];
    }
  }

  // 2. Fallback to NewsAPI.org /v2/top-headlines
  const headRes = await axios.get(NEWSAPI_ORG_HEADLINES, {
    params: { q: query, pageSize: limit, apiKey },
    timeout: 15000,
  });
  return (headRes.data?.articles || []).filter((a) => a.title && a.title !== '[Removed]').slice(0, limit);
}

app.post('/api/news', async (req, res) => {
  const { query = 'world', limit = 5 } = req.body || {};
  if (!process.env.newsapi) {
    return res.status(500).json({ msg: 'NEWS API key (newsapi) is not configured' });
  }

  try {
    const rawArticles = await fetchRawNews(query, limit);
    if (rawArticles.length === 0) {
      return res.json([]);
    }

    // Use Gemini to summarize and extract city/country for each article
    let aiMeta = [];
    if (ai) {
      try {
        const compact = rawArticles.map((a, idx) => ({
          index: idx,
          title: a.title,
          description: a.description || a.snippet || '',
        }));
        const aiRes = await generateContentWithFallback({
          config: { responseMimeType: 'application/json' },
          contents: `Analyze these news articles. For each, provide a concise summary (under 60 words), and extract the primary city and country mentioned (or null if none). Return a JSON array of objects: [{"index": 0, "summary": "...", "city": "...", "country": "..."}]. Articles: ${JSON.stringify(compact)}`,
        });
        aiMeta = JSON.parse(aiRes.text);
      } catch (err) {
        console.warn('[node-worker] Gemini batch analysis failed, using fallback:', err.message);
      }
    }

    const enriched = rawArticles.map((art, idx) => {
      const meta = aiMeta.find((m) => m.index === idx) || {};
      const summary = meta.summary || art.description || art.snippet || art.title;
      const combinedText = `${art.title || ''} ${art.description || ''} ${summary || ''}`;
      const nlp = sentiment.analyze(combinedText);
      const senti = nlp.score > 0 ? 1 : nlp.score < 0 ? -1 : 0;
      const geo = resolveLocation(meta.city, meta.country, combinedText);

      return {
        title: art.title || 'Untitled',
        description: art.description || art.snippet || '',
        summary,
        url: art.url || '',
        location: geo.location,
        lat: geo.lat,
        lon: geo.lon,
        senti,
        sentimentScore: nlp.score,
      };
    });

    res.json(enriched);
  } catch (err) {
    console.error('[node-worker] /api/news error:', err.message);
    res.status(502).json({ msg: 'Failed to fetch or process news: ' + err.message });
  }
});

app.post('/api/rag/index', async (req, res) => {
  const { userId, articleId, title, summary, url, location } = req.body || {};
  if (!userId || !articleId || !title) {
    return res.status(400).json({ msg: 'userId, articleId, and title are required' });
  }
  if (!mongoConnected) {
    return res.json({ indexed: false, reason: 'MongoDB not connected' });
  }

  try {
    const embedding = await generateEmbedding768(`${title}. ${summary || ''}`);
    await FavoriteEmbedding.findOneAndUpdate(
      { userId: String(userId), articleId: String(articleId) },
      {
        userId: String(userId),
        articleId: String(articleId),
        title,
        summary: summary || '',
        url: url || '',
        location: location || 'Global',
        embedding,
        savedAt: new Date(),
      },
      { upsert: true, new: true }
    );
    res.json({ indexed: true, dimensions: embedding.length });
  } catch (err) {
    console.error('[node-worker] /api/rag/index error:', err.message);
    res.status(500).json({ indexed: false, msg: err.message });
  }
});

app.delete('/api/rag/index', async (req, res) => {
  const { userId, articleId } = req.body || {};
  if (!mongoConnected || !userId || !articleId) {
    return res.json({ deleted: false });
  }
  try {
    await FavoriteEmbedding.deleteOne({ userId: String(userId), articleId: String(articleId) });
    res.json({ deleted: true });
  } catch (err) {
    res.status(500).json({ deleted: false, msg: err.message });
  }
});

app.post('/api/rag/ask', async (req, res) => {
  const { userId, question, history = [], savedArticles = [] } = req.body || {};
  if (!question || !question.trim()) {
    return res.status(400).json({ msg: 'question is required' });
  }

  try {
    let relevantArticles = [];
    const lastUserMsg = [...history].reverse().find((m) => m.role === 'user');
    const textToEmbed = lastUserMsg ? `${lastUserMsg.text} ${question.trim()}` : question.trim();

    if (mongoConnected && userId) {
      const total = await FavoriteEmbedding.countDocuments({ userId: String(userId) });
      if (total > 0 && ai) {
        const questionEmbedding = await generateEmbedding768(textToEmbed);
        try {
          relevantArticles = await FavoriteEmbedding.aggregate([
            {
              $vectorSearch: {
                index: 'favorite_embedding_index',
                path: 'embedding',
                queryVector: questionEmbedding,
                numCandidates: Math.min(total, 100),
                limit: 5,
                filter: { userId: String(userId) },
              },
            },
            {
              $project: {
                title: 1,
                summary: 1,
                url: 1,
                location: 1,
                score: { $meta: 'vectorSearchScore' },
              },
            },
          ]);
        } catch (vsErr) {
          console.warn('[node-worker] Atlas $vectorSearch unavailable, using cosine similarity fallback:', vsErr.message);
          const allDocs = await FavoriteEmbedding.find({ userId: String(userId) }).lean();
          relevantArticles = allDocs
            .map((d) => ({ ...d, score: cosineSimilarity(questionEmbedding, d.embedding) }))
            .sort((a, b) => b.score - a.score)
            .slice(0, 5);
        }
      }
    }

    if (relevantArticles.length === 0 && Array.isArray(savedArticles) && savedArticles.length > 0) {
      relevantArticles = savedArticles.slice(0, 5);
    }

    if (relevantArticles.length === 0) {
      return res.json({
        answer: 'You have no saved articles yet. Star some articles first, then ask me about them!',
        sourcesUsed: [],
      });
    }

    if (!ai) {
      const fallback = relevantArticles
        .map((a, i) => `[Article ${i + 1}] ${a.title} (${a.location || 'Global'})`)
        .join('\n');
      return res.json({
        answer: `Gemini API key is not configured. Saved articles:\n${fallback}`,
        sourcesUsed: relevantArticles.map((_, i) => i + 1),
      });
    }

    const formattedArticles = relevantArticles
      .map(
        (art, idx) =>
          `[Article ${idx + 1}]\nTitle: ${art.title}\nLocation: ${art.location || 'Global'}\nSummary: ${art.summary || 'No summary'}\nURL: ${art.url || ''}`
      )
      .join('\n---\n');

    const contents = history.slice(-6).map((msg) => ({
      role: msg.role === 'model' ? 'model' : 'user',
      parts: [{ text: msg.text }],
    }));
    contents.push({ role: 'user', parts: [{ text: question.trim() }] });

    const aiRes = await generateContentWithFallback({
      config: {
        responseMimeType: 'application/json',
        systemInstruction: `You are a helpful news research assistant. Answer the user's question using ONLY the saved articles below. Cite articles by number (e.g. [Article 1]). Respond as JSON with keys "answer" (string) and "sourcesUsed" (array of 1-based numbers).\n\nSAVED ARTICLES:\n${formattedArticles}`,
      },
      contents,
    });

    const parsed = JSON.parse(aiRes.text);
    res.json({
      answer: parsed.answer || 'No answer generated.',
      sourcesUsed: parsed.sourcesUsed || [],
    });
  } catch (err) {
    console.error('[node-worker] /api/rag/ask error:', err.message);
    res.status(500).json({ answer: 'Failed to process RAG question: ' + err.message, sourcesUsed: [] });
  }
});

app.listen(PORT, () => {
  console.log(`GeoDigest Node.js AI/NLP/RAG worker listening on port ${PORT}`);
});
