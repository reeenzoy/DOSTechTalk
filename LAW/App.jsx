import React, { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';

const BOT = "bot";
const USER = "user";

function App() {
 const [input, setInput] = useState('');
  const [chatHistory, setChatHistory] = useState([]); // [{role, content}]
  const [conversationMemory, setConversationMemory] = useState({});
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef(null);

  // Scroll to bottom on new message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
 }, [chatHistory]);

  // Streaming effect for bot message
  const streamBotMessage = (fullMsg, botMsgIndex) => {
    let i =0;
    const interval = setInterval(() => {
      setChatHistory(prevHistory => {
        // Update only the last bot message
        const newHistory = [...prevHistory];
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex] = {
            ...newHistory[botMsgIndex],
            content: fullMsg.slice(0, i +1)
          };
        }
        return newHistory;
      });
      i++;
      if (i >= fullMsg.length) clearInterval(interval);
    },15);
  };

 const sendMessage = async () => {
    if (!input.trim()) return;
    setLoading(true);

    // Add user message and placeholder bot message
    setChatHistory(prev => [
      ...prev,
      { role: USER, content: input },
      { role: BOT, content: "" }
    ]);
    const userInput = input;
    setInput('');

    try {
      // Prepare chat history for backend (only user/bot pairs)
      const filteredHistory = [
        ...chatHistory,
        { role: USER, content: userInput }
      ].filter(msg => msg.role === USER || msg.role === BOT)
        .map(msg => ({
          user: msg.role === USER ? msg.content : "",
          bot: msg.role === BOT ? msg.content : "",
        }));

      const res = await axios.post('api/chat', {
        input: userInput,
        chat_history: filteredHistory,
        conversation_memory: conversationMemory,
      });

      setConversationMemory(res.data.conversation_memory || {});

      // Streaming effect: update the last bot message
      const botMsgIndex = chatHistory.length +1; // index of the new bot message
      streamBotMessage(res.data.output || "", botMsgIndex);

      // After streaming, ensure the full message is set (in case of fast stream)
      setTimeout(() => {
        setChatHistory(prev => {
          const newHistory = [...prev];
          if (newHistory[botMsgIndex]) {
            newHistory[botMsgIndex] = {
              ...newHistory[botMsgIndex],
              content: res.data.output || ""
            };
          }
          return newHistory;
        });
      }, (res.data.output?.length ||0) *15 +100);

    } catch (err) {
      // Show error as bot message
      const botMsgIndex = chatHistory.length +1;
      setChatHistory(prev => {
        const newHistory = [...prev];
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex] = {
            ...newHistory[botMsgIndex],
            content: "Error: Could not reach backend."
          };
        }
        return newHistory;
      });
    }

    setLoading(false);
  };

 const handleInputKeyDown = (e) => {
    if (e.key === 'Enter' && !loading) sendMessage();
  };

 // --- UI ---
 return (
    <div className="perplexity-root">
      {/* Sidebar */}
      <aside className="perplexity-sidebar">
        <div className="sidebar-logo">
            <text x="16" y="22" textAnchor="middle" fontSize="18" fill="#fff" fontFamily="Arial">DOSTechTalk</text>
        </div>
        <nav className="sidebar-nav">
        </nav>
        <div className="sidebar-bottom">
            <center><span>Department of Scinece and Technology</span></center>
        </div>
      </aside>

      {/* Main */}
      <main className="perplexity-main">
        <div className="perplexity-center">
          {/* Landing page */}
          {chatHistory.filter(msg => msg.role === USER).length ===0 ? (
            <>
              <div className="perplexity-title">What can I help with?</div>
              <div className="perplexity-chatbox landing">
                <input
                  className="perplexity-input landing"
                  type="text"
                  placeholder="Ask anything..."
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleInputKeyDown}
                  disabled={loading}
                  autoFocus
                />
                <button
                  className="perplexity-send-btn landing"
                  onClick={sendMessage}
                  disabled={loading || !input.trim()}
                  title="Send"
                >
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none">
                    <circle cx="12" cy="12" r="12" fill="#00bcd4" />
                    <path d="M8 12l4-4v8l4-4" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </button>
              </div>
            </>
          ) : (
            <>
              {/* Chat view */}
              <div className="perplexity-chat-history">
                {chatHistory.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`perplexity-msg-row ${msg.role === USER ? "user" : "bot"}`}
                  >
                    <div className={`perplexity-msg-bubble ${msg.role}`}>
                      {msg.role === BOT ? (
                        <ReactMarkdown
                          components={{
                            h1: ({node, ...props}) => <h1 style={{fontSize: "1.4rem", margin: "1em 0 0.5em"}} {...props} />,
                            h2: ({node, ...props}) => <h2 style={{fontSize: "1.2rem", margin: "1em 0 0.5em"}} {...props} />,
                            ul: ({node, ...props}) => <ul style={{marginLeft: "1.2em"}} {...props} />,
                            ol: ({node, ...props}) => <ol style={{marginLeft: "1.2em"}} {...props} />,
                            li: ({node, ...props}) => <li style={{marginBottom: "0.3em"}} {...props} />,
                            strong: ({node, ...props}) => <strong style={{fontWeight: 700}} {...props} />,
                            em: ({node, ...props}) => <em style={{fontStyle: "italic"}} {...props} />,
                          }}
                        >
                          {msg.content}
                        </ReactMarkdown>
                      ) : (
                        msg.content
                      )}
                    </div>
                  </div>
                ))}
              <div ref={chatEndRef} />
              </div>
              {/* Chat input at the bottom */}
              <div className="perplexity-input-row chat">
                <div className="perplexity-input-wrapper">
                  <input
                    className="perplexity-input chat"
                    type="text"
                    placeholder="Ask anything"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    disabled={loading}
                    autoFocus
                  />
                  <button
                    className="perplexity-send-btn chat"
                    onClick={sendMessage}
                    disabled={loading || !input.trim()}
                    title="Send"
                    tabIndex={0}
                    type="button"
                  >
                    <svg
                      width="24"
                      height="24"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="#fff"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="12" cy="12" r="12" fill="#00bcd4" />
                      <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;