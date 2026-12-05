import { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Minimize2,
  Maximize2,
  Send,
  ShieldCheck,
  User,
  Loader2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiClient } from '../../api/client';
import MessageBubble from './MessageBubble';
import QuickPrompts from './QuickPrompts';

export default function ChatWidget({ onSelectArenaAndSchedule, onNavigateTab }) {
  const { currentUser } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome-1',
      sender: 'assistant',
      text: 'Welcome to ReserveArena Assistant. Ask a question below to query the live MongoDB database with Role-Based Access Control enforced.',
      sql_query: null,
      blocked: false,
    },
  ]);

  const scrollEndRef = useRef(null);

  useEffect(() => {
    if (isOpen && !isMinimized) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isSending, isOpen, isMinimized]);

  const handleSend = async (rawText) => {
    const trimmed = (rawText ?? inputValue).trim();
    if (!trimmed || isSending || !currentUser) return;

    const userMessage = {
      id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sender: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMessage]);
    if (rawText === undefined) {
      setInputValue('');
    }
    setIsSending(true);

    try {
      const res = await apiClient.post('/chat', {
        message: trimmed,
        userId: currentUser?.id,
        user_id: currentUser?.id,
      });

      const { reply, summary, items, action, query_executed, sql_query, blocked } =
        res.data || {};
      const resolvedQuery = query_executed ?? sql_query ?? null;
      const assistantMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'assistant',
        text: reply || 'No response returned from the assistant.',
        summary: summary || null,
        items: Array.isArray(items) ? items : null,
        action: action || null,
        query_executed: resolvedQuery,
        sql_query: resolvedQuery,
        blocked: Boolean(blocked),
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (err) {
      const errData = err.response?.data;
      const isRbacError = err.response?.status === 403 || Boolean(errData?.blocked);

      const assistantMessage = {
        id: `a-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'assistant',
        text:
          errData?.reply ||
          errData?.detail ||
          errData?.message ||
          errData?.error ||
          'Unable to reach ReserveArena backend at http://localhost:8000/api/chat. Please ensure the Express server is running.',
        query_executed: errData?.query_executed ?? errData?.sql_query ?? null,
        sql_query: errData?.query_executed ?? errData?.sql_query ?? null,
        blocked: isRbacError,
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    handleSend();
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSend();
    }
  };

  if (!currentUser) return null;

  const handleMessageAction = (action) => {
    if (action?.type === 'OPEN_SCHEDULE') {
      onSelectArenaAndSchedule?.(action);
      if (action.preselectSlot) {
        setIsMinimized(true);
      } else {
        setIsOpen(false);
      }
      return;
    }
    if (action?.type === 'OPEN_MY_BOOKINGS') {
      onNavigateTab?.('bookings');
      setIsMinimized(true);
      return;
    }
    if (action?.type === 'OPEN_ADMIN') {
      onNavigateTab?.('admin');
      setIsMinimized(true);
    }
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => {
          setIsOpen(true);
          setIsMinimized(false);
        }}
        aria-label="Open Arena Assistant"
        className="fixed right-5 bottom-5 z-50 inline-flex items-center gap-2.5 rounded-full bg-[#22C55E] px-5 py-3 text-sm font-semibold text-[#101820] shadow-lg transition-colors hover:bg-[#16A34A] cursor-pointer"
      >
        <MessageSquare className="h-4 w-4" aria-hidden="true" />
        <span>Arena Assistant</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="ReserveArena Assistant Chatbot"
      className="fixed right-4 bottom-4 z-50 flex w-[calc(100vw-2rem)] max-w-[430px] flex-col overflow-hidden rounded-2xl border border-[#22C55E]/35 bg-[#172F25] shadow-xl sm:right-6 sm:bottom-6"
    >
      {/* Night-Turf Header */}
      <div className="flex items-center justify-between bg-[#101820] border-b border-[#27493B] px-4 py-3 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#22C55E] text-[#101820] text-xs font-bold tracking-tight">
            RA
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight leading-tight text-white">
              Arena Assistant
            </h2>
            <div className="mt-0.5 flex items-center gap-1 text-[11px] font-medium text-[#A3FF12]">
              {currentUser?.role === 'admin' ? (
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              ) : (
                <User className="h-3 w-3" aria-hidden="true" />
              )}
              <span className="font-mono uppercase">
                Role: {currentUser?.role === 'admin' ? 'ADMIN' : 'USER'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsMinimized((prev) => !prev)}
            aria-label={isMinimized ? 'Expand Arena Assistant' : 'Minimize Arena Assistant'}
            className="rounded-md p-1.5 text-[#A7B0AA] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            {isMinimized ? (
              <Maximize2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Minimize2 className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close Arena Assistant"
            className="rounded-md p-1.5 text-[#A7B0AA] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          {/* Message History */}
          <div
            role="log"
            aria-live="polite"
            className="h-80 space-y-3.5 overflow-y-auto bg-[#172F25] p-3.5"
          >
            {messages.map((msg) => (
              <MessageBubble
                key={msg.id}
                message={msg}
                onAction={handleMessageAction}
              />
            ))}
            {isSending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-sm border border-[#27493B] bg-[#101820] px-3.5 py-2 text-xs text-[#A7B0AA]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#A3FF12]" aria-hidden="true" />
                  <span>Querying live database...</span>
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Role-Aware Quick Prompts */}
          <QuickPrompts
            role={currentUser?.role}
            onSelectPrompt={(prompt) => handleSend(prompt)}
          />

          {/* Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-[#27493B] bg-[#101820] p-3"
          >
            <label htmlFor="chat-query-input" className="sr-only">
              Ask Arena Assistant
            </label>
            <input
              id="chat-query-input"
              name="query"
              type="text"
              disabled={isSending}
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                currentUser?.role === 'admin'
                  ? 'Ask about revenue, expenses, bookings...'
                  : 'Ask about rates, slots, or your bookings...'
              }
              className="flex-1 rounded-lg border border-[#27493B] bg-[#172F25] px-3 py-2 text-sm text-white placeholder:text-[#A7B0AA]/60 focus:border-[#22C55E] focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={isSending}
              aria-label="Send query"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#22C55E] text-[#101820] transition-colors hover:bg-[#16A34A] disabled:opacity-60 cursor-pointer"
            >
              {isSending ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </form>
        </>
      )}
    </aside>
  );
}
