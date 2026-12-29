import express from 'express';
import cors from 'cors';
import multer from 'multer';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import pdfParse from 'pdf-parse/lib/pdf-parse.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = process.env.PORT || 8000;
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim();
const MAX_DOCUMENT_LENGTH = 14000;

// =====================================================
// CONFIGURATION CORS
// =====================================================
const corsOptions = {
  origin: function (origin, callback) {
    const allowedOrigins = [
      'https://m1projetia.netlify.app',
      'https://www.m1projetia.netlify.app',
      'https://mobile.dskptamatave.com',
      'https://www.mobile.dskptamatave.com',
      'http://localhost:5173',
      'http://localhost:3000',
      'http://localhost:3001',
      undefined, // Postman, curl, tests serveur
    ];

    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      console.log(`CORS bloqué pour: ${origin}`);
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
};

const app = express();
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '2mb' }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

// =====================================================
// PROMPT SYSTÈME
// =====================================================
const SYSTEM_PROMPT = `
Tu es EduSmart AI, un assistant pédagogique intelligent.

Ton rôle est d'aider les étudiants à comprendre leurs cours.

Règles :
1. Réponds principalement en français.
2. Explique les notions avec des mots simples.
3. Organise les réponses avec des titres et des listes.
4. Donne des exemples pratiques lorsque c'est utile.
5. Pour les exercices, explique les étapes de résolution.
6. Si un document PDF est fourni, utilise son contenu comme référence.
7. N'invente pas d'informations absentes du document.
8. Si une information n'est pas disponible, indique-le clairement.
9. Adapte la difficulté au niveau de l'étudiant.
10. Encourage la compréhension plutôt que la mémorisation.
`;

// =====================================================
// GÉNÉRATION DE RÉPONSE (avec historique multi-tours)
// =====================================================
async function generateAnswer(question, documentText = '', history = []) {
  const q = (question || '').trim();
  if (!q) return 'Veuillez saisir une question.';
  if (!GEMINI_API_KEY) return "Erreur : GEMINI_API_KEY n'est pas configurée.";

  let context = (documentText || '').trim();
  if (context.length > MAX_DOCUMENT_LENGTH) {
    context =
      context.slice(0, MAX_DOCUMENT_LENGTH) +
      '\n\n[Document tronqué pour respecter la limite de contexte.]';
  }

  const contents = [];

  // 1. Contexte documentaire
  if (context) {
    contents.push({
      role: 'user',
      parts: [{ text: `Voici le contenu du document de cours :\n\n${context}` }],
    });
    contents.push({
      role: 'model',
      parts: [{ text: "Document reçu. Je vais répondre en m'appuyant dessus." }],
    });
  }

  // 2. Historique des échanges précédents
  for (const msg of history) {
    if (!msg || !msg.content) continue;
    contents.push({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.content }],
    });
  }

  // 3. Question actuelle
  contents.push({
    role: 'user',
    parts: [{ text: q }],
  });

  try {
    const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction: SYSTEM_PROMPT,
        temperature: 0.3,
        maxOutputTokens: 1200,
      },
    });

    const text = response?.text || '';
    if (!text) return "Gemini n'a pas retourné de réponse.";
    return text.trim();
  } catch (err) {
    const msg = String(err?.message || err);
    console.error('ERREUR GEMINI :', msg);

    if (msg.includes('API_KEY_INVALID') || msg.includes('401')) {
      return 'Clé API invalide. Vérifiez votre clé dans .env.';
    }
    if (msg.includes('403') || msg.includes('PERMISSION_DENIED')) {
      return 'Accès refusé par Gemini.';
    }
    if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')) {
      return 'Limite de requêtes atteinte. Réessayez plus tard.';
    }
    if (msg.includes('404') || msg.includes('NOT_FOUND')) {
      return 'Modèle Gemini introuvable ou indisponible.';
    }
    return 'Erreur de communication avec Gemini.';
  }
}

// =====================================================
// ROUTES API
// =====================================================

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'EduSmart AI',
    version: '2.0.0',
    model: GEMINI_MODEL,
    provider: 'Google Gemini',
    api_key_configured: Boolean(GEMINI_API_KEY),
  });
});

app.post('/api/ask', async (req, res) => {
  const question = (req.body?.question || '').trim();
  const documentText = req.body?.document_text || '';
  const history = Array.isArray(req.body?.history) ? req.body.history : [];

  if (!question) {
    return res.status(400).json({ detail: 'La question ne peut pas être vide.' });
  }

  const answer = await generateAnswer(question, documentText, history);
  res.json({
    question,
    answer,
    model: GEMINI_MODEL,
    provider: 'Google Gemini',
  });
});

app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ detail: 'Aucun fichier fourni.' });
    }
    if (!req.file.originalname.toLowerCase().endsWith('.pdf')) {
      return res.status(400).json({ detail: 'Veuillez sélectionner un fichier PDF.' });
    }

    const data = await pdfParse(req.file.buffer);
    const text = (data.text || '').trim();

    if (!text) {
      return res.status(400).json({
        detail: 'Aucun texte trouvé. Ce PDF est peut-être un document scanné.',
      });
    }

    res.json({
      filename: req.file.originalname,
      text,
      length: text.length,
    });
  } catch (err) {
    res.status(400).json({ detail: `Impossible de lire le PDF : ${err.message}` });
  }
});

// =====================================================
// SERVICE DU BUILD REACT
// =====================================================
app.use(express.static(path.join(__dirname, 'public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// =====================================================
// LANCEMENT
// =====================================================
app.listen(PORT, '0.0.0.0', () => {
  console.log(`EduSmart AI backend démarré sur http://0.0.0.0:${PORT}`);
});