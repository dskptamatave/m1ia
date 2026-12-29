import { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';

const API_BASE = '/api';

export default function App() {
  const [question, setQuestion] = useState('');
  const [documentText, setDocumentText] = useState('');
  const [pdfName, setPdfName] = useState('');
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const bottomRef = useRef(null);

  // Scroll automatique vers le dernier message
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('Veuillez sélectionner un fichier PDF.');
      return;
    }

    setError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await fetch(`${API_BASE}/upload`, {
        method: 'POST',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Erreur lors de l'import du PDF.");

      setDocumentText(data.text);
      setPdfName(data.filename);
    } catch (err) {
      setError(err.message);
      setDocumentText('');
      setPdfName('');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (!q) {
      setError('Veuillez saisir une question.');
      return;
    }

    setError('');
    setQuestion('');
    setLoading(true);

    // Ajoute immédiatement la question dans l'historique
    const newUserMessage = { role: 'user', content: q, id: Date.now() };
    setMessages((prev) => [...prev, newUserMessage]);

    // Construit l'historique pour donner du contexte à Gemini
    const history = messages
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const res = await fetch(`${API_BASE}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          document_text: documentText,
          history,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || 'Erreur serveur.');

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: data.answer, id: Date.now() + 1 },
      ]);
    } catch (err) {
      setError(err.message);
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Erreur : ${err.message}`, id: Date.now() + 1 },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearPdf = () => {
    setDocumentText('');
    setPdfName('');
    setError('');
  };

  const resetConversation = () => {
    setMessages([]);
    setQuestion('');
    setError('');
  };

  return (
    <div className="min-h-screen max-w-[1180px] mx-auto px-6 py-8">
      <header className="flex items-baseline justify-between gap-4 pb-4 mb-6 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">EduSmart AI</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            Assistant pédagogique intelligent
          </p>
        </div>
        <button
          onClick={resetConversation}
          disabled={messages.length === 0}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 disabled:cursor-not-allowed transition"
        >
          Nouvelle conversation
        </button>
      </header>

      <main className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Colonne gauche : import PDF */}
        <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm h-fit">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-3">
            Document de cours
          </p>

          <label className="block border border-dashed border-neutral-300 dark:border-neutral-700 rounded-lg p-4 text-center bg-neutral-50 dark:bg-neutral-800/50 hover:border-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition cursor-pointer mb-3">
            <input
              type="file"
              accept=".pdf"
              onChange={handleFileChange}
              disabled={uploading}
              className="hidden"
            />
            <span className="block text-sm font-medium">
              {uploading ? 'Extraction du texte en cours...' : 'Importer un fichier PDF'}
            </span>
            <span className="block text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              Cliquez pour sélectionner un document
            </span>
          </label>

          {pdfName && (
            <div className="flex items-center justify-between gap-2 bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 border border-green-300 dark:border-green-800 rounded-lg px-3 py-2 text-sm mb-3">
              <span className="truncate font-medium">{pdfName}</span>
              <button
                onClick={clearPdf}
                className="text-xs font-semibold px-2 py-1 rounded hover:bg-black/5 dark:hover:bg-white/10"
              >
                Retirer
              </button>
            </div>
          )}

          {error && (
            <div className="mt-3 text-sm text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-800 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
        </section>

        {/* Colonne droite : conversation */}
        <section className="md:col-span-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm flex flex-col h-[70vh]">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 mb-3">
            Conversation
          </p>

          {/* Zone de messages défilante */}
          <div className="flex-1 overflow-y-auto pr-2 space-y-4">
            {messages.length === 0 ? (
              <p className="text-sm italic text-neutral-500 dark:text-neutral-400 text-center mt-8">
                Posez votre première question ci-dessous.
              </p>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : (
                      <div className="markdown">
                        <ReactMarkdown>{msg.content}</ReactMarkdown>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-neutral-100 dark:bg-neutral-800 rounded-xl px-4 py-3 text-sm text-neutral-500 dark:text-neutral-400">
                  Génération en cours...
                </div>
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Formulaire en bas */}
          <form onSubmit={handleSubmit} className="mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-800">
            <textarea
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder="Posez une question... (Entrée pour envoyer, Maj+Entrée pour aller à la ligne)"
              rows={3}
              disabled={loading || uploading}
              className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm resize-y focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-200 dark:focus:ring-blue-900 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={loading || uploading}
              className="w-full mt-3 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition"
            >
              {loading ? 'Génération de la réponse...' : 'Poser la question'}
            </button>
          </form>
        </section>
      </main>

      <footer className="mt-8 pt-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400 text-center">
        API :{' '}
        <a className="text-blue-600 dark:text-blue-400 hover:underline" href="/api/health">
          /api/health
        </a>{' '}
        ·{' '}
        <a className="text-blue-600 dark:text-blue-400 hover:underline" href="/api/ask">
          /api/ask
        </a>{' '}
        ·{' '}
        <a className="text-blue-600 dark:text-blue-400 hover:underline" href="/api/upload">
          /api/upload
        </a>
      </footer>
    </div>
  );
}