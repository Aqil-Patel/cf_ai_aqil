import { useState, useRef, useEffect } from 'react';
import ChatMessage from './components/ChatMessage';
import ChatInput from './components/ChatInput';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export default function App() {
  const [problemText, setProblemText] = useState('');
  const [attempt, setAttempt] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [sessionStarted, setSessionStarted] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function sendMessage(content: string, isFirstMessage = false) {
    const userMessage: Message = { role: 'user', content };
    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: content,
          ...(isFirstMessage && { problemText, attempt: attempt || undefined }),
        }),
      });

      const data = await res.json();

      if (data.error) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: `Error: ${data.error}` },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: data.response },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: 'Network error — is the server running?' },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function startSession() {
    if (!problemText.trim()) return;
    setSessionStarted(true);

    const firstMessage = attempt.trim()
      ? `Here's the problem:\n\n${problemText}\n\nHere's my attempt so far:\n\n${attempt}`
      : `Here's the problem:\n\n${problemText}\n\nI'm not sure where to start.`;

    sendMessage(firstMessage, true);
  }

  function resetSession() {
    setSessionStarted(false);
    setProblemText('');
    setAttempt('');
    setMessages([]);
  }

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-800 px-6 py-4">
        <div className="max-w-3xl mx-auto flex justify-between items-center">
          <h1 className="text-xl font-semibold tracking-tight">
            Socratic LeetCode Tutor
          </h1>
          {sessionStarted && (
            <button
              onClick={resetSession}
              className="text-sm text-gray-400 hover:text-white transition-colors"
            >
              New Problem
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-3xl mx-auto w-full flex flex-col">
        {!sessionStarted ? (
          /* ── Problem input view ─────────────────────────── */
          <div className="flex-1 flex flex-col justify-center px-6 py-8 gap-4">
            <p className="text-gray-400 text-sm">
              Paste a LeetCode problem below. I'll help you solve it through
              questions — not answers.
            </p>

            <div>
              <label className="block text-sm text-gray-400 mb-2">
                The problem
              </label>
              <textarea
                value={problemText}
                onChange={(e) => setProblemText(e.target.value)}
                placeholder="e.g. Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target..."
                className="w-full h-40 bg-gray-900 border border-gray-700 rounded-lg p-3 text-sm resize-none focus:outline-none focus:border-blue-500 placeholder-gray-600"
              />
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">
                Your attempt so far (optional)
              </label>
              <textarea
                value={attempt}
                onChange={(e) => setAttempt(e.target.value)}
                placeholder="Paste your code or describe your approach..."
                className="w-full h-32 bg-gray-900 border border-gray-700 rounded-lg p-3 text-sm font-mono resize-none focus:outline-none focus:border-blue-500 placeholder-gray-600"
              />
            </div>

            <button
              onClick={startSession}
              disabled={!problemText.trim()}
              className="bg-blue-600 hover:bg-blue-500 disabled:bg-gray-700 disabled:text-gray-500 text-white px-6 py-2.5 rounded-lg font-medium transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              Start Session
            </button>
          </div>
        ) : (
          /* ── Chat view ──────────────────────────────────── */
          <>
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              {messages.map((msg, i) => (
                <ChatMessage key={i} role={msg.role} content={msg.content} />
              ))}
              {loading && (
                <div className="text-gray-500 text-sm animate-pulse">
                  Thinking...
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            <div className="border-t border-gray-800 px-6 py-4">
              <ChatInput onSend={sendMessage} disabled={loading} />
            </div>
          </>
        )}
      </main>
    </div>
  );
}
