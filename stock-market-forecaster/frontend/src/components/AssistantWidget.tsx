import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ArrowRight, Bot, ChevronLeft, ChevronRight, Compass, MessageSquare, RotateCcw, Send, Sparkles, X } from 'lucide-react'
import {
  answerGuideQuestion,
  findStopByPath,
  findStopIndexByPath,
  getSuggestedQuestions,
  TOUR_STOPS,
  type GuideAction,
  type GuideReply,
} from '@/data/guideKnowledge'

interface ChatMessage extends GuideReply {
  id: string
  role: 'bot' | 'user'
}

let msgCounter = 0
function nextId(prefix: string) {
  msgCounter += 1
  return `${prefix}-${msgCounter}`
}

function buildWelcomeMessage(pathname: string, ticker: string): ChatMessage {
  const stop = findStopByPath(pathname) ?? TOUR_STOPS[0]
  return {
    id: nextId('welcome'),
    role: 'bot',
    text: `Hi, I’m SignalGuide. You’re on ${stop.title} viewing ${ticker}. Ask me how any page, chart, model, or CSV upload works — or launch the guided website tour.`,
    actions: [{ label: 'Start 7-step guided tour', startTour: true }],
  }
}

export function AssistantWidget({
  ticker,
  onTourStateChange,
}: {
  ticker: string
  onTourStateChange?: (active: boolean) => void
}) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'chat' | 'tour'>('chat')
  const [tourIndex, setTourIndex] = useState(0)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>(() => [buildWelcomeMessage(pathname, ticker)])
  const launcherRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const logRef = useRef<HTMLDivElement>(null)

  const currentStop = TOUR_STOPS[tourIndex] ?? TOUR_STOPS[0]
  const suggestions = useMemo(() => getSuggestedQuestions(pathname, ticker), [pathname, ticker])

  useEffect(() => {
    onTourStateChange?.(open && mode === 'tour')
  }, [open, mode, onTourStateChange])

  useEffect(() => {
    if (!open || mode !== 'chat') return
    const timer = window.setTimeout(() => {
      inputRef.current?.focus({ preventScroll: true })
    }, 30)
    return () => window.clearTimeout(timer)
  }, [open, mode])

  useEffect(() => {
    if (!open) return
    const el = logRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
    }
  }, [messages, open, mode])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        launcherRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  const goToTourStop = useCallback(
    (index: number) => {
      const clamped = Math.max(0, Math.min(TOUR_STOPS.length - 1, index))
      const stop = TOUR_STOPS[clamped]
      setTourIndex(clamped)
      setMode('tour')
      setOpen(true)
      if (pathname !== stop.to) {
        navigate(stop.to)
      }
    },
    [navigate, pathname],
  )

  const startTourFromCurrentOrStart = useCallback(
    (fromBeginning = false) => {
      const index = fromBeginning ? 0 : findStopIndexByPath(pathname)
      goToTourStop(index)
    },
    [goToTourStop, pathname],
  )

  const submitQuestion = useCallback(
    (rawQuestion: string) => {
      const trimmed = rawQuestion.trim()
      if (!trimmed) return
      const reply = answerGuideQuestion(trimmed, { pathname, ticker })
      setMode('chat')
      setMessages((prev) => [
        ...prev,
        { id: nextId('user'), role: 'user', text: trimmed },
        { id: nextId('bot'), role: 'bot', ...reply },
      ])
      setInput('')
    },
    [pathname, ticker],
  )

  const handleActionClick = (action: GuideAction) => {
    if (action.startTour) {
      startTourFromCurrentOrStart(true)
      return
    }
    if (action.to) {
      navigate(action.to)
      return
    }
    if (action.ask) {
      submitQuestion(action.ask)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    submitQuestion(input)
  }

  const handleReset = () => {
    setMessages([buildWelcomeMessage(pathname, ticker)])
    setMode('chat')
  }

  const tourProgressPercent = Math.round(((tourIndex + 1) / TOUR_STOPS.length) * 100)

  return (
    <div className="guide-dock">
      {open && (
        <section
          id="signalguide-drawer"
          className="guide-drawer"
          role="dialog"
          aria-label="SignalGuide assistant and tour guide"
        >
          <header className="guide-header">
            <div className="guide-brand">
              <span className="guide-avatar" aria-hidden="true">
                <Bot size={16} />
              </span>
              <div>
                <div className="guide-title-row">
                  <strong>SignalGuide</strong>
                  <span className="guide-badge">
                    <Sparkles size={11} aria-hidden="true" /> Guide
                  </span>
                </div>
                <p className="guide-subtitle">Q&amp;A + interactive tour · {ticker}</p>
              </div>
            </div>
            <div className="guide-header-actions">
              <button
                type="button"
                className="guide-icon-btn"
                onClick={handleReset}
                aria-label="Reset guide chat"
                title="Reset chat"
              >
                <RotateCcw size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="guide-icon-btn"
                onClick={() => {
                  setOpen(false)
                  launcherRef.current?.focus()
                }}
                aria-label="Close guide bot"
                title="Close"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          </header>

          <div className="guide-tabs" role="tablist" aria-label="Guide mode">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'chat'}
              className={`guide-tab ${mode === 'chat' ? 'guide-tab-active' : ''}`}
              onClick={() => setMode('chat')}
            >
              <MessageSquare size={14} aria-hidden="true" /> Ask Bot
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'tour'}
              className={`guide-tab ${mode === 'tour' ? 'guide-tab-active' : ''}`}
              onClick={() => startTourFromCurrentOrStart(false)}
            >
              <Compass size={14} aria-hidden="true" /> Guided Tour
            </button>
          </div>

          {mode === 'chat' ? (
            <>
              <div className="guide-messages" ref={logRef} data-lenis-prevent>
                {messages.map((message) => (
                  <article key={message.id} className={`guide-msg guide-msg-${message.role}`}>
                    <p>{message.text}</p>
                    {message.bullets && message.bullets.length > 0 && (
                      <ul className="guide-msg-bullets">
                        {message.bullets.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                    {message.actions && message.actions.length > 0 && (
                      <div className="guide-msg-actions">
                        {message.actions.map((action) => (
                          <button
                            key={action.label}
                            type="button"
                            className="guide-action-chip"
                            onClick={() => handleActionClick(action)}
                          >
                            {action.label}
                            <ArrowRight size={12} aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                ))}
              </div>

              <div className="guide-suggestions" aria-label="Suggested questions">
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    className="guide-suggestion-pill"
                    onClick={() => (prompt === 'Start guided tour' ? startTourFromCurrentOrStart(true) : submitQuestion(prompt))}
                  >
                    {prompt}
                  </button>
                ))}
              </div>

              <form className="guide-input-row" onSubmit={handleSubmit}>
                <input
                  ref={inputRef}
                  type="text"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Ask about charts, models, CSV…"
                  aria-label="Ask SignalGuide a question"
                />
                <button type="submit" className="guide-send-btn" disabled={!input.trim()} aria-label="Send question">
                  <Send size={14} aria-hidden="true" />
                </button>
              </form>
            </>
          ) : (
            <div className="guide-tour-panel" data-lenis-prevent>
              <div className="guide-tour-progress-head">
                <span>
                  Step {tourIndex + 1} of {TOUR_STOPS.length}
                </span>
                <strong>{currentStop.to === '/' ? '/ (Overview)' : currentStop.to}</strong>
              </div>
              <div className="guide-tour-track" aria-hidden="true">
                <div className="guide-tour-fill" style={{ width: `${tourProgressPercent}%` }} />
              </div>

              <div className="guide-tour-card">
                <p className="eyebrow">{currentStop.eyebrow}</p>
                <h3>{currentStop.title}</h3>
                <p className="guide-tour-summary">{currentStop.summary}</p>
                <ul className="guide-tour-highlights">
                  {currentStop.highlights.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
                {pathname !== currentStop.to && (
                  <button
                    type="button"
                    className="guide-action-chip"
                    onClick={() => navigate(currentStop.to)}
                  >
                    Jump to {currentStop.title}
                    <ArrowRight size={12} aria-hidden="true" />
                  </button>
                )}
              </div>

              <div className="guide-tour-dots" role="group" aria-label="Tour stops">
                {TOUR_STOPS.map((stop, idx) => (
                  <button
                    key={stop.id}
                    type="button"
                    className={`guide-tour-dot ${idx === tourIndex ? 'guide-tour-dot-active' : ''}`}
                    onClick={() => goToTourStop(idx)}
                    aria-label={`Step ${idx + 1}: ${stop.title}`}
                    aria-current={idx === tourIndex ? 'step' : undefined}
                    title={`${idx + 1}. ${stop.title}`}
                  />
                ))}
              </div>

              <div className="guide-tour-footer">
                <button
                  type="button"
                  className="button button-secondary"
                  disabled={tourIndex === 0}
                  onClick={() => goToTourStop(tourIndex - 1)}
                >
                  <ChevronLeft size={14} aria-hidden="true" /> Previous
                </button>
                {tourIndex < TOUR_STOPS.length - 1 ? (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => goToTourStop(tourIndex + 1)}
                  >
                    Next stop <ChevronRight size={14} aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="button button-primary"
                    onClick={() => setMode('chat')}
                  >
                    Finish &amp; ask questions
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <button
        ref={launcherRef}
        type="button"
        className={`guide-launcher ${open ? 'guide-launcher-open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls="signalguide-drawer"
        aria-label={open ? 'Close website guide bot' : 'Open website guide bot'}
      >
        <span className="guide-launcher-icon" aria-hidden="true">
          {open ? <X size={16} /> : <Compass size={16} />}
        </span>
        <span className="guide-launcher-label">{open ? 'Close guide' : 'Guide & Tour'}</span>
      </button>
    </div>
  )
}
