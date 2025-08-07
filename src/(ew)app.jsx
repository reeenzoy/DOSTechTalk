import React, { useState, useRef, useEffect } from "react";
import axios from "axios";
import ReactMarkdown from "react-markdown";

import PaperPlaneSrc from "./assets/paper-plane-solid.svg";

const BOT = "bot";
const USER = "user";

function App() {
  const [input, setInput] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [conversationMemory, setConversationMemory] = useState({});
  const [loading, setLoading] = useState(false);
  const [feedbacks, setFeedbacks] = useState({});
  const [sessionId, setSessionId] = useState(null);
  const chatEndRef = useRef(null);
  const [recommendedQuestions, setRecommendedQuestions] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);

  // Refs for streaming control
  const streamingIntervalRef = useRef(null);
  const abortControllerRef = useRef(null);

  const landingInputRef = useRef(null);
  const chatInputRef = useRef(null);

  // NEW: useEffect to auto-resize textareas
  useEffect(() => {
    const textareas = [landingInputRef.current, chatInputRef.current];
    textareas.forEach((textarea) => {
      if (textarea) {
        // Reset height to auto to get the correct scrollHeight
        textarea.style.height = "auto";
        // Set the height to the scroll height to fit the content
        textarea.style.height = `${textarea.scrollHeight}px`;
      }
    });
  }, [input]);

  // Suggestion buttons data
  const suggestionButtons = [
    {
      icon: "🔬",
      title: "Research & Development",
      description: "Latest DOST research programs and innovations",
    },
    {
      icon: "🎓",
      title: "Scholarships",
      description: "DOST scholarship opportunities and requirements",
    },
    {
      icon: "🏭",
      title: "Technology Transfer",
      description: "How to access DOST technologies for business",
    },
    {
      icon: "🌾",
      title: "Agriculture Tech",
      description: "Agricultural technologies and programs",
    },
    {
      icon: "🏥",
      title: "Health Programs",
      description: "Medical and health-related DOST initiatives",
    },
    {
      icon: "🌊",
      title: "Disaster Risk Reduction",
      description: "DOST's disaster preparedness technologies",
    },
  ];

  const handleSuggestionClick = (suggestion) => {
    setInput(suggestion.description);
    // Auto-send after short delay
    setTimeout(() => {
      // Since sendMessage is async, we call it without await
      sendMessage();
    }, 10);
  };

  /**
   * Fetches recommended questions based on the user's prompt.
   * Uses the provided AbortSignal to allow cancellation.
   */
  const fetchRecommendations = async (prompt, signal) => {
    setRecLoading(true);
    setRecommendedQuestions([]);
    try {
      const res = await axios.post(
        "/api/recommendations",
        {
          prompt,
          n_suggestions: 5,
        },
        { signal } // Pass the signal to the axios request
      );
      setRecommendedQuestions(res.data.recommended_questions || []);
    } catch (e) {
      // Ignore abort errors, as they are intentional.
      if (e.name !== "AbortError" && e.code !== "ERR_CANCELED") {
        console.error("Recommendation fetch failed:", e);
      }
      setRecommendedQuestions([]); // Clear recommendations on error/abort
    } finally {
      // This loading state is specific to the recommendations component
      setRecLoading(false);
    }
  };

  // Streaming bot message by revealing characters incrementally
  const streamBotMessage = (fullMsg, botMsgIndex) => {
    setChatHistory((prevHistory) => {
      const newHistory = [...prevHistory];
      if (newHistory[botMsgIndex]) {
        newHistory[botMsgIndex].loading = false;
        newHistory[botMsgIndex].content = "";
      }
      return newHistory;
    });

    setIsStreaming(true);
    let i = 0;

    // Clear any existing interval
    if (streamingIntervalRef.current) {
      clearInterval(streamingIntervalRef.current);
    }

    streamingIntervalRef.current = setInterval(() => {
      setChatHistory((prevHistory) => {
        const newHistory = [...prevHistory];
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex].content = fullMsg.slice(0, i + 1);
        }
        return newHistory;
      });
      i++;
      if (i >= fullMsg.length) {
        clearInterval(streamingIntervalRef.current);
        streamingIntervalRef.current = null;
        setIsStreaming(false);
      }
    }, 15);
  };

  // Stop streaming and abort requests
  const stopStreaming = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort(); // This aborts both API calls
      abortControllerRef.current = null;
    }

    if (streamingIntervalRef.current) {
      clearInterval(streamingIntervalRef.current);
      streamingIntervalRef.current = null;
    }

    setLoading(false);
    setIsStreaming(false);
    setRecLoading(false); // Also stop recommendation loading

    setChatHistory((prevHistory) => {
      const newHistory = [...prevHistory];
      const lastBotMessageIndex = newHistory.length - 1;

      if (
        newHistory[lastBotMessageIndex] &&
        newHistory[lastBotMessageIndex].role === BOT
      ) {
        newHistory[lastBotMessageIndex] = {
          ...newHistory[lastBotMessageIndex],
          loading: false,
          complete: true,
        };
      }
      return newHistory;
    });
  };

  /**
   * Sends a user message, gets a chat response, and then fetches recommendations.
   * A single AbortController manages both the chat and recommendation requests.
   */
  const sendMessage = async () => {
    
    if (!input.trim()) return;

    const currentInput = input; // Capture input value before clearing state
    setLoading(true);
    setInput("");

    setChatHistory((prev) => [
      ...prev,
      { role: USER, content: currentInput },
      { role: BOT, content: "", complete: false, loading: true },
    ]);

    // Create a single controller for this entire sequence of API calls
    abortControllerRef.current = new AbortController();
    const { signal } = abortControllerRef.current;

    try {
      // 1. Fetch chat response
      const res = await axios.post(
        "/api/chat",
        { input: currentInput, session_id: sessionId },
        { signal }
      );

      // This part executes only if the chat request was successful and not aborted
      if (signal.aborted) return;

      if (res.data.session_id) setSessionId(res.data.session_id);
      setConversationMemory(res.data.conversation_memory || {});

      const fullMsg = res.data.output || "";
      const streamingDuration = (fullMsg.length || 0) * 15;

      // Start the streaming animation
      setChatHistory((prev) => {
        const botMsgIndex = prev.length - 1;
        streamBotMessage(fullMsg, botMsgIndex);
        return prev;
      });

      // 2. After streaming animation, finalize message and fetch recommendations
      setTimeout(async () => {
        if (signal.aborted) return; // Check again in case abort was clicked during streaming

        // Finalize the bot message in the chat history
        setChatHistory((prev) => {
          const newHistory = [...prev];
          const botMsgIndex = newHistory.length - 1;
          if (newHistory[botMsgIndex]) {
            newHistory[botMsgIndex] = {
              ...newHistory[botMsgIndex],
              content: fullMsg,
              complete: true,
            };
          }
          return newHistory;
        });

        // Fetch recommendations using the same abort signal
        await fetchRecommendations(currentInput, signal);

        // All operations are complete, so we can clean up
        setLoading(false);
        abortControllerRef.current = null;
      }, streamingDuration + 100);
    } catch (err) {
      if (err.name === "AbortError" || err.code === "ERR_CANCELED") {
        // Errors from aborting are expected. The stopStreaming function handles UI updates.
        return;
      }

      // Handle other network or server errors
      setChatHistory((prev) => {
        const newHistory = [...prev];
        const botMsgIndex = newHistory.length - 1;
        let errorMessage = "Error: Could not reach backend.";
        if (err.response?.status === 429) {
          errorMessage = err.response.data.error || "Rate limit exceeded.";
        } else if (err.response?.data?.error) {
          errorMessage = `Error: ${err.response.data.error}`;
        }
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex] = {
            ...newHistory[botMsgIndex],
            content: errorMessage,
            loading: false,
            complete: true, // Mark as complete to hide loading dots
          };
        }
        return newHistory;
      });

      // Clean up state on error
      setLoading(false);
      abortControllerRef.current = null;
    }
  };

  const handleInputKeyDown = (e) => {
    if (e.key === "Enter" && !loading && !isStreaming && input.trim()) {
      sendMessage();
    }
  };

  const handleFeedback = (idx, value) => {
    setFeedbacks((prev) => ({ ...prev, [idx]: value }));
  };

  // Scroll to bottom when chat history changes
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  // Cleanup intervals and abort on unmount
  useEffect(() => {
    return () => {
      if (streamingIntervalRef.current) {
        clearInterval(streamingIntervalRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return (
    <div className="dost-root">
      {/* Header with Auth Buttons */}
      <header
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          padding: "16px 24px",
          zIndex: 1000,
          display: "flex",
          gap: "12px",
        }}
      >
        <button
          style={{
            background: "transparent",
            border: "1px solid var(--border-color)",
            color: "var(--text-primary)",
            padding: "8px 16px",
            borderRadius: "6px",
            cursor: "pointer",
            fontSize: "14px",
            transition: "all 0.2s",
            fontWeight: "500",
          }}
          onMouseOver={(e) => {
            e.target.style.background = "var(--background-secondary)";
          }}
          onMouseOut={(e) => {
            e.target.style.background = "transparent";
          }}
        >
          Log in
        </button>
        <button
          style={{
            background: "var(--accent-color)",
            border: "none",
            color: "white",
            padding: "8px 16px",
            borderRadius: "6px",
            cursor: "pointer",
            fontSize: "14px",
            transition: "all 0.2s",
            fontWeight: "500",
          }}
          onMouseOver={(e) => {
            e.target.style.opacity = "0.9";
          }}
          onMouseOut={(e) => {
            e.target.style.opacity = "1";
          }}
        >
          Sign up
        </button>
      </header>

      <main className="dost-main" style={{ left: 0, width: "100%" }}>
        <div className="dost-center">
          {chatHistory.filter((msg) => msg.role === USER).length === 0 ? (
            <>
              <br />
              <br />
              <br />
              <br />
              <br />
              <br />
              <br />
              <br />
              <br />
              <div className="dost-title">
                Welcome to DOSTechTalk
                <div
                  style={{
                    fontSize: "1.05rem",
                    color: "var(--accent-color)",
                    fontWeight: 500,
                    fontStyle: "italic",
                    marginTop: 10,
                    fontFamily: "inherit",
                    letterSpacing: "0.2px",
                  }}
                >
                  Science and Technology Within Everyone's Reach
                </div>
              </div>

              <div
                className="dost-chatbox landing"
                style={{ width: "100%", maxWidth: "calc(100vw - 48px)" }}
              >
                <input
                  className="dost-input landing"
                  type="text"
                  placeholder="Ask for DOST technologies, programs, or services."
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  disabled={loading}
                  autoFocus
                />
                {input.length > 0 && (
                  <button
                    className="dost-send-btn landing"
                    onClick={sendMessage}
                    disabled={loading || isStreaming || !input.trim()}
                    title="Send"
                  >
                    <img
                      src={PaperPlaneSrc}
                      alt="Send"
                      style={{ width: "24px", height: "24px" }}
                    />
                  </button>
                )}
              </div>

              {/* Suggestion Buttons */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "15px",
                  maxWidth: "900px",
                  margin: "32px auto 24px",
                }}
              >
                {suggestionButtons.map((suggestion, index) => (
                  <button
                    key={index}
                    onClick={() => handleSuggestionClick(suggestion)}
                    disabled={loading || isStreaming}
                    style={{
                      background: "var(--background-secondary)",
                      border: "1px solid var(--border-color)",
                      borderRadius: "12px",
                      padding: "16px",
                      textAlign: "left",
                      cursor:
                        loading || isStreaming ? "not-allowed" : "pointer",
                      transition: "all 0.2s ease",
                      opacity: loading || isStreaming ? 0.6 : 1,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "12px",
                      minHeight: "80px",
                    }}
                    onMouseOver={(e) => {
                      if (!loading && !isStreaming) {
                        e.currentTarget.style.borderColor =
                          "var(--accent-color)";
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow =
                          "0 4px 12px rgba(0,0,0,0.1)";
                      }
                    }}
                    onMouseOut={(e) => {
                      if (!loading && !isStreaming) {
                        e.currentTarget.style.borderColor =
                          "var(--border-color)";
                        e.currentTarget.style.transform = "translateY(0)";
                        e.currentTarget.style.boxShadow = "none";
                      }
                    }}
                  >
                    <span style={{ fontSize: "24px", flexShrink: 0 }}>
                      {suggestion.icon}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          fontSize: "16px",
                          fontWeight: "600",
                          color: "var(--text-primary)",
                          marginBottom: "4px",
                        }}
                      >
                        {suggestion.title}
                      </div>
                      <div
                        style={{
                          fontSize: "14px",
                          color: "var(--text-secondary)",
                          lineHeight: "1.4",
                        }}
                      >
                        {suggestion.description}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="dost-chat-history">
                {chatHistory.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`dost-msg-row ${
                      msg.role === USER ? "user" : "bot"
                    }`}
                  >
                    {msg.role === USER ? (
                      <div className={`dost-msg-bubble user`}>
                        {msg.content}
                      </div>
                    ) : (
                      <div className={`dost-msg-bubble bot`}>
                        {msg.loading ? (
                          <div className="dost-loading-bubble">
                            <span className="dost-loading-dots">
                              <span>.</span>
                              <span>.</span>
                              <span>.</span>
                            </span>
                          </div>
                        ) : (
                          <>
                            <ReactMarkdown
                              components={{
                                h1: ({ node, ...props }) => (
                                  <h1
                                    style={{
                                      fontSize: "1.4rem",
                                      margin: "1em 0 0.5em",
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                                h2: ({ node, ...props }) => (
                                  <h2
                                    style={{
                                      fontSize: "1.2rem",
                                      margin: "1em 0 0.5em",
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                                ul: ({ node, ...props }) => (
                                  <ul
                                    style={{
                                      marginLeft: "1.2em",
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                                ol: ({ node, ...props }) => (
                                  <ol
                                    style={{
                                      marginLeft: "1.2em",
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                                li: ({ node, ...props }) => (
                                  <li
                                    style={{
                                      marginBottom: "0.3em",
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                                strong: ({ node, ...props }) => (
                                  <strong
                                    style={{
                                      fontWeight: 700,
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                                em: ({ node, ...props }) => (
                                  <em
                                    style={{
                                      fontStyle: "italic",
                                      color: "var(--text-primary)",
                                    }}
                                    {...props}
                                  />
                                ),
                              }}
                            >
                              {msg.content}
                            </ReactMarkdown>
                            {msg.complete && (
                              <>
                                <div
                                  style={{
                                    marginTop: 8,
                                    padding: "8px 12px",
                                    border: "1px solid var(--border-color)",
                                    background: "var(--background-secondary)",
                                    borderRadius: 8,
                                    display: "flex",
                                    flexDirection: "column",
                                    position: "relative",
                                  }}
                                >
                                  <div
                                    style={{
                                      position: "absolute",
                                      top: 8,
                                      right: 10,
                                      display: "flex",
                                      gap: 13,
                                    }}
                                  >
                                    <button
                                      style={{
                                        background: "none",
                                        border: "none",
                                        fontSize: 22,
                                        cursor: "pointer",
                                        color:
                                          feedbacks[idx] === "up"
                                            ? "var(--accent-color)"
                                            : "var(--text-secondary)",
                                        transition: "color 0.2s",
                                      }}
                                      aria-label="Thumbs up"
                                      onClick={() => handleFeedback(idx, "up")}
                                    >
                                      👍
                                    </button>
                                    <button
                                      style={{
                                        background: "none",
                                        border: "none",
                                        fontSize: 22,
                                        cursor: "pointer",
                                        color:
                                          feedbacks[idx] === "down"
                                            ? "var(--error-color)"
                                            : "var(--text-secondary)",
                                        transition: "color 0.2s",
                                      }}
                                      aria-label="Thumbs down"
                                      onClick={() =>
                                        handleFeedback(idx, "down")
                                      }
                                    >
                                      👎
                                    </button>
                                  </div>
                                  <span
                                    style={{
                                      fontSize: 15,
                                      paddingRight: 60,
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    Was your query addressed effectively?
                                  </span>
                                  {feedbacks[idx] && (
                                    <span
                                      style={{
                                        fontSize: 14,
                                        color: "var(--text-secondary)",
                                        marginTop: 4,
                                      }}
                                    >
                                      {feedbacks[idx] === "up"
                                        ? "Thank you for your feedback!"
                                        : "We appreciate your feedback!"}
                                    </span>
                                  )}
                                </div>

                                {/* --- Recommended Queries Section --- */}
                                {idx === chatHistory.length - 1 &&
                                  msg.role === BOT &&
                                  msg.complete && (
                                    <div
                                      style={{
                                        marginTop: 18,
                                        marginBottom: 0,
                                        borderRadius: 10,
                                        overflow: "hidden",
                                        background:
                                          "var(--background-secondary)",
                                      }}
                                    >
                                      <div className="recq-header">
                                        <span
                                          style={{
                                            marginRight: 8,
                                            fontSize: 16,
                                            opacity: 0.85,
                                          }}
                                        >
                                          📝
                                        </span>
                                        <span className="recq-title">
                                          Related topics:
                                        </span>
                                      </div>
                                      <div>
                                        {recLoading ? (
                                          <div
                                            style={{
                                              padding: "16px 0",
                                              color: "var(--text-secondary)",
                                              textAlign: "center",
                                              fontStyle: "italic",
                                              opacity: 0.75,
                                            }}
                                          >
                                            Loading...
                                          </div>
                                        ) : (
                                          recommendedQuestions.map(
                                            (q, qidx) => (
                                              <div
                                                key={`recq-${qidx}`}
                                                className="recq-row"
                                                tabIndex={0}
                                                role="button"
                                                onClick={() => {
                                                  setInput(q);
                                                  setTimeout(sendMessage, 10);
                                                }}
                                              >
                                                <span className="recq-question">
                                                  {q}
                                                </span>
                                                <span className="recq-plus">
                                                  +
                                                </span>
                                              </div>
                                            )
                                          )
                                        )}
                                      </div>
                                    </div>
                                  )}
                                {/* End of Recommended Queries Sections */}
                              </>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>

              <div className="dost-input-row chat" style={{ left: 0 }}>
                <div className="dost-input-wrapper">
                  <input
                    className="dost-input chat"
                    type="text"
                    placeholder="Ask for DOST technologies, programs, or services."
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    disabled={loading || isStreaming}
                    autoFocus
                  />

                  {/* Show stop button when loading or streaming */}
                  {(loading || isStreaming) && (
                    <button
                      className="dost-stop-btn chat"
                      onClick={stopStreaming}
                      title="Stop"
                      tabIndex={0}
                      type="button"
                    >
                      <span className="stop-bubble">Stop</span>
                      <svg
                        width="24"
                        height="24"
                        viewBox="0 0 24 24"
                        fill="none"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <rect
                          x="6"
                          y="6"
                          width="12"
                          height="12"
                          fill="currentColor"
                          rx="1"
                        />
                      </svg>
                    </button>
                  )}

                  {/* Show send button when not loading, not streaming and has input */}
                  {!loading && !isStreaming && input.length > 0 && (
                    <button
                      className="dost-send-btn chat"
                      onClick={sendMessage}
                      disabled={loading || !input.trim()}
                      title="Send"
                      tabIndex={0}
                      type="button"
                    >
                      <span className="submit-bubble">Submit</span>
                      <img
                        src={PaperPlaneSrc}
                        alt="Send"
                        style={{ width: "24px", height: "24px" }}
                      />
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>

        <div>
          {chatHistory.filter((msg) => msg.role === USER).length === 0 && (
            <footer
              style={{
                padding: "5px",
                margin: "16px auto 0",
                fontSize: "0.75rem",
                color: "var(--text-secondary)",
                textAlign: "center",
                lineHeight: 1.4,
                maxWidth: 420,
              }}
            >
              By messaging DOSTechTalk, you agree to our <strong>Terms</strong>{" "}
              and have read our <strong>Privacy Policy</strong>. <br />
              <br />
              In Partnership with DOST-ASTI and Caraga State University.
            </footer>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
