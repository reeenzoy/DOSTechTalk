import React, { useState, useRef, useEffect, createContext, useContext } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';

import PaperPlaneSrc from './assets/paper-plane-solid.svg'; 
import LogoImg from './assets/logo.png'; 

const BOT = "bot";
const USER = "user";

const MOBILE_BREAKPOINT = 500;

const ThemeContext = createContext();

export const useTheme = () => useContext(ThemeContext);

function App() {
  const [input, setInput] = useState('');
  const [chatHistory, setChatHistory] = useState([]); 
  const [conversationMemory, setConversationMemory] = useState({});
  const [loading, setLoading] = useState(false);
  const [feedbacks, setFeedbacks] = useState({});
  const chatEndRef = useRef(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth > MOBILE_BREAKPOINT);
  const [isMobileView, setIsMobileView] = useState(window.innerWidth <= MOBILE_BREAKPOINT);

  const [showThemeSubMenu, setShowThemeSubMenu] = useState(false);

  const [theme, setTheme] = useState(() => {
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme) {
      return savedTheme;
    }
    return 'system';
  });

  useEffect(() => {
    const root = document.documentElement;
    const applyTheme = (currentTheme) => {
      if (currentTheme === 'system') {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        root.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
      } else {
        root.setAttribute('data-theme', currentTheme);
      }
    };

    applyTheme(theme);

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemChange = (e) => {
      if (theme === 'system') {
        root.setAttribute('data-theme', e.matches ? 'dark' : 'light');
      }
    };

    mediaQuery.addEventListener('change', handleSystemChange);
    localStorage.setItem('theme', theme);

    return () => {
      mediaQuery.removeEventListener('change', handleSystemChange);
    };
  }, [theme]);

  useEffect(() => {
    const handleResize = () => {
      const currentIsMobile = window.innerWidth <= MOBILE_BREAKPOINT;
      setIsMobileView(currentIsMobile);

      if (currentIsMobile && isSidebarOpen) {
        setIsSidebarOpen(false); 
      } else if (!currentIsMobile && !isSidebarOpen) {
        setIsSidebarOpen(true); 
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [isSidebarOpen]); 

  const toggleSidebar = () => {
    setIsSidebarOpen(prev => !prev);
    if (isSidebarOpen) { // If sidebar is closing, also close sub-menus
        setShowThemeSubMenu(false);
    }
  };

  // New function to handle menu item clicks
  const handleMenuItemClick = () => {
    if (isMobileView) {
      // If on mobile, close the sidebar when a menu item is clicked
      setIsSidebarOpen(false);
      setShowThemeSubMenu(false); // Also close sub-menu
    }
  };

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  const streamBotMessage = (fullMsg, botMsgIndex) => {
    setChatHistory(prevHistory => {
      const newHistory = [...prevHistory];
      if (newHistory[botMsgIndex]) {
        newHistory[botMsgIndex].loading = false;
        newHistory[botMsgIndex].content = ""; 
      }
      return newHistory;
    });

    let i = 0;
    const interval = setInterval(() => {
      setChatHistory(prevHistory => {
        const newHistory = [...prevHistory];
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex].content = fullMsg.slice(0, i + 1);
        }
        return newHistory;
      });
      i++;
      if (i >= fullMsg.length) clearInterval(interval);
    }, 15);
  };

  const sendMessage = async () => {
    if (!input.trim()) return;
    setLoading(true);
    setChatHistory(prev => [
      ...prev,
      { role: USER, content: input },
      { role: BOT, content: "", complete: false, loading: true }
    ]);
    const userInput = input;
    setInput('');
    try {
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
      const botMsgIndex = chatHistory.length + 1; 
      streamBotMessage(res.data.output || "", botMsgIndex);
      setTimeout(() => {
        setChatHistory(prev => {
          const newHistory = [...prev];
          if (newHistory[botMsgIndex]) {
            newHistory[botMsgIndex] = {
              ...newHistory[botMsgIndex],
              content: res.data.output || "",
              complete: true 
            };
          }
          return newHistory;
        });
      }, (res.data.output?.length || 0) * 15 + 100);
    } catch (err) {
      const botMsgIndex = chatHistory.length + 1;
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
    if (e.key === 'Enter' && !loading && input.trim()) {
      sendMessage();
    }
  };

  const handleFeedback = (idx, value) => {
    setFeedbacks(prev => ({ ...prev, [idx]: value }));
  };

  const getChatInputLeft = () => {
    if (isMobileView) {
      return '0'; 
    } else if (isSidebarOpen) {
      return '220px'; 
    } else {
      return '56px'; 
    }
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      <div className="dost-root">
        {isMobileView && isSidebarOpen && (
          <div className="sidebar-overlay" onClick={toggleSidebar}></div>
        )}

        <aside className={`dost-sidebar 
          ${!isSidebarOpen && !isMobileView ? 'collapsed' : ''} 
          ${isMobileView && isSidebarOpen ? 'mobile-open' : ''}
        `}>
          <div className="sidebar-logo">
            {(!isSidebarOpen || isMobileView) && (
              <img
                src={LogoImg} 
                alt="Logo"
                style={{
                  width: 40, 
                  height: 40,
                  objectFit: 'contain',
                  transition: 'opacity 0.2s'
                }}
              />
            )}

            {isSidebarOpen && !isMobileView && (
              <h1
                x="16"
                y="22"
                textAnchor="middle"
                fontSize="18"
                fill="var(--text-primary)" 
                fontFamily="Arial"
                style={{ margin: 0 }}
              >
                DOSTechTalk
              </h1>
            )}

            {!isMobileView && (
              <button className="sidebar-toggle-btn" onClick={toggleSidebar}>
                {isSidebarOpen ? '❮' : '❯'} 
              </button>
            )}
          </div>
          <nav className="sidebar-nav">
            {isSidebarOpen && (
              <>
                {/* Main "Theme" menu item */}
                <div className="nav-item theme-menu-parent"> 
                  <button 
                    onClick={() => setShowThemeSubMenu(prev => !prev)} 
                    className="theme-menu-toggle"
                  >
                    Theme <span className="theme-menu-arrow">{showThemeSubMenu ? '▲' : '▼'}</span>
                  </button>

                  {/* Sub-menu for themes */}
                  {showThemeSubMenu && (
                    <div className="theme-submenu">
                      <button 
                        onClick={() => { setTheme('system'); handleMenuItemClick(); }} // Call handleMenuItemClick
                        className={`theme-submenu-btn ${theme === 'system' ? 'active' : ''}`}
                      >
                        System
                      </button>
                      <button 
                        onClick={() => { setTheme('light'); handleMenuItemClick(); }} // Call handleMenuItemClick
                        className={`theme-submenu-btn ${theme === 'light' ? 'active' : ''}`}
                      >
                        Light
                      </button>
                      <button 
                        onClick={() => { setTheme('dark'); handleMenuItemClick(); }} // Call handleMenuItemClick
                        className={`theme-submenu-btn ${theme === 'dark' ? 'active' : ''}`}
                      >
                        Dark
                      </button>
                    </div>
                  )}
                </div>

                {/* Other navigation items */}
                <a href="#" className="nav-item" onClick={handleMenuItemClick}></a> {/* Call handleMenuItemClick */}
                {/* Add more nav items here and remember to add onClick={handleMenuItemClick} */}
              </>
            )}
          </nav>
          {isSidebarOpen && ( 
            <div className="sidebar-bottom">
              <center><span style={{color: 'var(--text-secondary)'}}>Department of Science and Technology</span></center>
            </div>
          )}
        </aside>

        <main className="dost-main">
          {isMobileView && !isSidebarOpen && (
            <button className="hamburger-icon" onClick={toggleSidebar}>
              ☰
            </button>
          )}

          <div className="dost-center">
            {chatHistory.filter(msg => msg.role === USER).length === 0 ? (
              <>
                <div className="dost-title">Welcome to DOSTechTalk</div>
                <div className="dost-chatbox landing">
                  <input
                    className="dost-input landing"
                    type="text"
                    placeholder="Ask anything..."
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    disabled={loading}
                    autoFocus
                  />
                  {input.length > 0 && ( 
                      <button
                          className="dost-send-btn landing"
                          onClick={sendMessage}
                          disabled={loading || !input.trim()}
                          title="Send"
                      >
                          <span className="submit-bubble">Submit</span>
                          <img src={PaperPlaneSrc} alt="Send" style={{ width: '24px', height: '24px' }} />
                      </button>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="dost-chat-history">
                  {chatHistory.map((msg, idx) => (
                    <div
                      key={idx}
                      className={`dost-msg-row ${msg.role === USER ? "user" : "bot"}`}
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
                                <span>.</span><span>.</span><span>.</span>
                              </span>
                            </div>
                          ) : (
                            <>
                              <ReactMarkdown
                                components={{
                                  h1: ({node, ...props}) => <h1 style={{fontSize: "1.4rem", margin: "1em 0 0.5em", color: 'var(--text-primary)'}} {...props} />,
                                  h2: ({node, ...props}) => <h2 style={{fontSize: "1.2rem", margin: "1em 0 0.5em", color: 'var(--text-primary)'}} {...props} />,
                                  ul: ({node, ...props}) => <ul style={{marginLeft: "1.2em", color: 'var(--text-primary)'}} {...props} />,
                                  ol: ({node, ...props}) => <ol style={{marginLeft: "1.2em", color: 'var(--text-primary)'}} {...props} />,
                                  li: ({node, ...props}) => <li style={{marginBottom: "0.3em", color: 'var(--text-primary)'}} {...props} />,
                                  strong: ({node, ...props}) => <strong style={{fontWeight: 700, color: 'var(--text-primary)'}} {...props} />,
                                  em: ({node, ...props}) => <em style={{fontStyle: "italic", color: 'var(--text-primary)'}} {...props} />,
                                }}
                              >
                                {msg.content}
                              </ReactMarkdown>
                              {msg.complete && (
                                <>
                                  <div
                                    style={{
                                      marginTop: 8,
                                      padding: '8px 12px',
                                      border: '1px solid var(--border-color)', 
                                      background: 'var(--background-secondary)', 
                                      borderRadius: 8,
                                      display: 'flex',
                                      flexDirection: 'column',
                                      position: 'relative'
                                    }}
                                  >
                                    <div style={{ position: 'absolute', top: 8, right: 10, display: 'flex', gap: 13 }}>
                                      <button
                                        style={{
                                          background: 'none',
                                          border: 'none',
                                          fontSize: 22,
                                          cursor: 'pointer',
                                          color: feedbacks[idx] === 'up' ? 'var(--accent-color)' : 'var(--text-secondary)', 
                                          transition: 'color 0.2s'
                                        }}
                                        aria-label="Thumbs up"
                                        onClick={() => handleFeedback(idx, 'up')}
                                      >👍</button>
                                      <button
                                        style={{
                                          background: 'none',
                                          border: 'none',
                                          fontSize: 22,
                                          cursor: 'pointer',
                                          color: feedbacks[idx] === 'down' ? 'var(--error-color)' : 'var(--text-secondary)', 
                                          transition: 'color 0.2s'
                                        }}
                                        aria-label="Thumbs down"
                                        onClick={() => handleFeedback(idx, 'down')}
                                      >👎</button>
                                    </div>
                                    <span style={{ fontSize: 15, paddingRight: 60, color: 'var(--text-primary)' }}>
                                      Was your query addressed effectively?
                                    </span>
                                    {feedbacks[idx] && (
                                      <span style={{ fontSize: 14, color: 'var(--text-secondary)', marginTop: 4 }}>
                                        {feedbacks[idx] === 'up'
                                          ? 'Thank you for your feedback!'
                                          : 'We appreciate your feedback!'}
                                      </span>
                                    )}
                                  </div>
                                  {msg.followup && (
                                    <div style={{
                                      marginTop: 10,
                                      marginLeft: 8,
                                      color: "var(--accent-color)", 
                                      fontStyle: "italic",
                                      background: "var(--background-secondary)", 
                                      padding: "8px 14px",
                                      borderRadius: "8px",
                                      maxWidth: "80%",
                                      fontSize: "1.02rem"
                                    }}>
                                      <span>💡 <b>Follow-up suggestion:</b>
                                        <ReactMarkdown>{msg.followup}</ReactMarkdown>
                                      </span>
                                    </div>
                                  )}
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
                <div 
                  className="dost-input-row chat" 
                  style={{ left: getChatInputLeft() }} 
                >
                  <div className="dost-input-wrapper">
                    <input
                      className="dost-input chat"
                      type="text"
                      placeholder="Ask anything"
                      value={input}
                      onChange={e => setInput(e.target.value)}
                      onKeyDown={handleInputKeyDown}
                      disabled={loading}
                      autoFocus
                    />
                    {input.length > 0 && (
                      <button
                        className="dost-send-btn chat"
                        onClick={sendMessage}
                        disabled={loading || !input.trim()}
                        title="Send"
                        tabIndex={0}
                        type="button"
                      >
                        <span className="submit-bubble">Submit</span>
                        <img src={PaperPlaneSrc} alt="Send" style={{ width: '24px', height: '24px' }} />
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </ThemeContext.Provider>
  );
}

export default App;