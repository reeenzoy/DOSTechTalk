import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, createContext, useContext } from 'react';
import axios from 'axios';
import ReactMarkdown from 'react-markdown';
import { FaStop } from 'react-icons/fa';

import PaperPlaneSrc from './assets/paper-plane-solid.svg'; 
import LogoImg from './assets/logo.png'; 
import TagLogo from './assets/logo_tagline.png';

// Import auth components (without .jsx extensions)
import { AuthProvider, useAuth } from './AuthContext';
import LoginModal from './LoginModal';
import RegisterModal from './RegisterModal';
import UserProfile from './UserProfile';

const BOT = "bot";
const USER = "user";

const MOBILE_BREAKPOINT = 500;

const ThemeContext = createContext();

const DEFAULT_MAX_TEXTAREA_HEIGHT = 200;

export const useTheme = () => useContext(ThemeContext);

function useAutoGrowTextarea(ref, value, maxHeight = DEFAULT_MAX_TEXTAREA_HEIGHT) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Reset height to recalc correctly
    el.style.height = 'auto';

    const newHeight = Math.min(el.scrollHeight, maxHeight);
    el.style.height = `${newHeight}px`;

    // If we hit the cap, allow scrolling (we'll visually hide the bar via CSS)
    if (el.scrollHeight > maxHeight) {
      el.style.overflowY = 'auto';
      el.classList.add('scrollable');
    } else {
      el.style.overflowY = 'hidden';
      el.classList.remove('scrollable');
    }
  }, [ref, value, maxHeight]);
}

// function sendMessage(prompt) {
//   // Add to chat history UI
//   addUserMessage(prompt);

//   // Send to backend / LLM
//   fetch('/api/chat', {
//     method: 'POST',
//     body: JSON.stringify({ message: prompt }),
//     headers: {
//       'Content-Type': 'application/json'
//     }
//   }).then(/* handle response */);
// }

function AppContent() {
  const [input, setInput] = useState('');
  const [chatHistory, setChatHistory] = useState([]);
  const [conversationMemory, setConversationMemory] = useState({});
  const [loading, setLoading] = useState(false);
  const [feedbacks, setFeedbacks] = useState({});
  const [sessionId, setSessionId] = useState(null);
  const [recommendedQuestions, setRecommendedQuestions] = useState([]);
  const [recLoading, setRecLoading] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const abortRef = useRef(null);
  const streamIntervalRef = useRef(null);
  const inputRef = useRef(null);

  const [isSidebarOpen, setIsSidebarOpen] = useState(window.innerWidth > MOBILE_BREAKPOINT);
  const [isMobileView, setIsMobileView] = useState(window.innerWidth <= MOBILE_BREAKPOINT);

  // Hover state (desktop only)
  const [isHoveringSidebar, setIsHoveringSidebar] = useState(false);
  const hoverCloseTimer = useRef(null);

  const isSidebarExpanded = isMobileView ? isSidebarOpen : isHoveringSidebar;

  const [showThemeSubMenu, setShowThemeSubMenu] = useState(false);
  const [showAuthSubMenu, setShowAuthSubMenu] = useState(false);

  // Auth modals
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  const { user, isAuthenticated, loading: authLoading } = useAuth();

  useAutoGrowTextarea(inputRef, input, 220);

  const focusInput = useCallback(() => {
    requestAnimationFrame(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const v = inputRef.current.value;
        inputRef.current.setSelectionRange(v.length, v.length);
      }
    });
  }, []);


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
      const mobile = window.innerWidth <= MOBILE_BREAKPOINT;
      setIsMobileView(mobile);

      if (mobile) {
        // mobile: close by default
        setIsSidebarOpen(false);
        setIsHoveringSidebar(false);
      } else {
        // desktop: collapsed until hover (unless you want it pinned open)
        setIsSidebarOpen(false); // only used for mobile anyway
      }
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    // Auto-focus on first render
    if (!isMobileView) focusInput();
  }, [focusInput, isMobileView]);

  useEffect(() => {
    // Re-focus after bot response completes
    if (!loading) focusInput();
  }, [loading, chatHistory.length, focusInput]);

  const fetchRecommendations = async (prompt) => {
  setRecLoading(true);
  setRecommendedQuestions([]);
  try {
    const res = await axios.post('/api/recommendations', {
      prompt,
      n_suggestions: 5, // or any desired number
    });
    setRecommendedQuestions(res.data.recommended_questions || []);
  } catch (e) {
    setRecommendedQuestions([]);
  }
  setRecLoading(false);
};

  const toggleSidebar = () => {
    if (isMobileView) {
      setIsSidebarOpen(prev => !prev);
      if (isSidebarOpen) {
        setShowThemeSubMenu(false);
        setShowAuthSubMenu(false);
      }
    }
  };

  const handleMenuItemClick = () => {
    if (isMobileView) {
      setIsSidebarOpen(false);
      setShowThemeSubMenu(false);
      setShowAuthSubMenu(false);
    }
  };

  // useEffect(() => {
  //   chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  // }, [chatHistory]);

  const streamBotMessage = (fullMsg, botMsgIndex, onDone) => {
    setChatHistory(prevHistory => {
      const newHistory = [...prevHistory];
      if (newHistory[botMsgIndex]) {
        newHistory[botMsgIndex].loading = false;
        newHistory[botMsgIndex].content = "";
      }
      return newHistory;
    });

    let i = 0;
    // store interval so we can cancel it
    streamIntervalRef.current = setInterval(() => {
      setChatHistory(prevHistory => {
        const newHistory = [...prevHistory];
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex].content = fullMsg.slice(0, i + 1);
        }
        return newHistory;
      });
      i++;
      if (i >= fullMsg.length) {
        clearInterval(streamIntervalRef.current);
        streamIntervalRef.current = null;
        onDone?.(); // tell caller we're done
      }
    }, 15);
  };

  // right before sendMessage (or anywhere in the body of AppContent)
  const handleSuggestionClick = (button) => {
    setInput(button.prompt); // set the prompt in textarea
    setTimeout(() => {
      sendMessage();         // auto-send it
    }, 10);                 // small delay to allow state to update
  };

  const sendMessage = async (optionalPrompt) => {
    const messageToSend = optionalPrompt || input;
    if (!messageToSend.trim() || isGenerating) return;

    setIsGenerating(true);

    setChatHistory(prev => [
      ...prev,
      { role: USER, content: messageToSend },
      { role: BOT, content: "", complete: false, loading: true }
    ]);
    setInput('');

    // Reset textarea height
    if (inputRef?.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.style.overflowY = 'hidden';
      inputRef.current.classList.remove('scrollable');
    }

    try {
      const controller = new AbortController();
      abortRef.current = controller;

      const requestData = {
        input: messageToSend,
        session_id: sessionId
      };

      const res = await axios.post('/api/chat', requestData, {
        signal: controller.signal
      });

      if (res.data.session_id) setSessionId(res.data.session_id);
      setConversationMemory(res.data.conversation_memory || {});
      const botMsgIndex = chatHistory.length + 1;

      streamBotMessage(res.data.output || "", botMsgIndex, async () => {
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

        await fetchRecommendations(messageToSend);
        setIsGenerating(false);
      });
    } catch (err) {
      const botMsgIndex = chatHistory.length + 1;
      let errorMessage = err.name === 'CanceledError'
        ? 'Generation stopped.'
        : (err.response?.data?.error || "Error: Could not reach backend.");

      setChatHistory(prev => {
        const newHistory = [...prev];
        if (newHistory[botMsgIndex]) {
          newHistory[botMsgIndex] = {
            ...newHistory[botMsgIndex],
            content: errorMessage,
            loading: false,
            complete: true
          };
        }
        return newHistory;
      });

      setIsGenerating(false);
    } finally {
      abortRef.current = null;
    }
  };


  const handleFeedback = (idx, value) => {
    setFeedbacks(prev => ({ ...prev, [idx]: value }));
  };

  const getChatInputLeft = () => {
    if (isMobileView) return '0';
    return isSidebarExpanded ? '220px' : '56px';
  };

  const newSession = () => {
    setChatHistory([]);
    setConversationMemory({});
    setSessionId(null);
    setFeedbacks({});
    handleMenuItemClick();
  };

  const openLogin = () => {
    setShowAuthSubMenu(false);
    setShowLoginModal(true);
    handleMenuItemClick();
  };

  const openRegister = () => {
    setShowAuthSubMenu(false);
    setShowRegisterModal(true);
    handleMenuItemClick();
  };

  const openProfile = () => {
    setShowAuthSubMenu(false);
    setShowProfileModal(true);
    handleMenuItemClick();
  };

  const handleInputChange = (e) => setInput(e.target.value);

  const handleInputKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!loading && input.trim()) {
        sendMessage();
      }
    }
  };

  const handleStopGenerating = () => {
    // Abort the HTTP request (if still in-flight)
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }

    // Stop the fake streaming
    if (streamIntervalRef.current) {
      clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }

    // Mark the last bot message as complete (with whatever content it has)
    setChatHistory(prev => {
      const newHistory = [...prev];
      for (let i = newHistory.length - 1; i >= 0; i--) {
        if (newHistory[i].role === BOT && !newHistory[i].complete) {
          newHistory[i] = { ...newHistory[i], complete: true, loading: false };
          break;
        }
      }
      return newHistory;
    });

    setIsGenerating(false);
  };

  const suggestionButtons = [
    {
      icon: "🤖",
      title: "Technologies",
      description: "DOST research programs and innovations",
      prompt: "Give me some of the DOST technologies"
    },
    {
      icon: "🗃️",
      title: "Programs and Projects",
      description: "Empowering research and industries",
      prompt: "What programs and projects can help MSMEs?"
    },
    {
      icon: "🏛️",
      title: "Services",
      description: "Delivering through science and technology",
      prompt: "What testing services do you have?"
    },
  ];

  if (authLoading) {
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        background: 'var(--background-primary)',
        color: 'var(--text-primary)'
      }}>
        <div>Loading...</div>
      </div>
    );
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      <div className="dost-root">

        <aside
          className={`dost-sidebar 
            ${!isSidebarExpanded && !isMobileView ? 'collapsed' : ''} 
            ${isMobileView && isSidebarOpen ? 'mobile-open' : ''}
          `}
          onMouseEnter={() => {
            if (!isMobileView) {
              if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
              setIsHoveringSidebar(true);
            }
          }}
          onMouseLeave={() => {
            if (!isMobileView) {
              hoverCloseTimer.current = setTimeout(() => {
                setIsHoveringSidebar(false);
                setShowThemeSubMenu(false);
                setShowAuthSubMenu(false);
              }, 120);
            }
          }}
        >
          <div className="sidebar-logo">

          {(!isSidebarExpanded || isMobileView) && (
            <img
              src={TagLogo} 
              alt="Logo"
              style={{
                width: 60, 
                height: 60,
                objectFit: 'contain',
                transition: 'opacity 0.2s'
              }}
            />
          )}

            {!isMobileView && isSidebarExpanded && (
              <h1 style={{ margin: 0, color: 'var(--text-primary)', fontFamily: 'Arial' }}>
                DOSTechTalk
              </h1>
            )}
          </div>
          
          <nav className="sidebar-nav">
            {isSidebarExpanded && (
              <>
                {/* New Session Button */}
                <button 
                  onClick={newSession}
                  className="nav-item"
                  style={{
                    background: 'var(--accent-color)',
                    color: 'white',
                    border: 'none',
                    margin: '0 16px 16px 16px',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontSize: '1rem',
                    fontWeight: '500'
                  }}
                >
                  + New Session
                </button>

                {/* Authentication Menu */}
                <div className="nav-item theme-menu-parent"> 
                  <button 
                    onClick={() => setShowAuthSubMenu(prev => !prev)} 
                    className="theme-menu-toggle"
                  >
                    {/* {isAuthenticated ? user?.username || 'Account' : 'Account'} */}
                    {/* <span className="theme-menu-arrow">{showAuthSubMenu ? '▲' : '▼'}</span> */}
                  </button>

                  {showAuthSubMenu && (
                    <div className="theme-submenu">
                      {isAuthenticated ? (
                        <>
                          <button 
                            onClick={openProfile}
                            className="theme-submenu-btn"
                          >
                            Profile Settings
                          </button>
                          <div style={{ 
                            padding: '8px 16px', 
                            fontSize: '0.8rem', 
                            color: 'var(--text-secondary)',
                            borderBottom: '1px solid var(--border-color)',
                            marginBottom: '4px'
                          }}>
                            Signed in as: {user?.email}
                          </div>
                        </>
                      ) : (
                        <>
                          {/* <button 
                            onClick={openLogin}
                            className="theme-submenu-btn"
                          >
                            Sign In
                          </button>
                          <button 
                            onClick={openRegister}
                            className="theme-submenu-btn"
                          >
                            Sign Up
                          </button> */}
                        </>
                      )}
                    </div>
                  )}
                </div>

                {/* Theme Menu */}
                <div className="nav-item theme-menu-parent"> 
                  <button 
                    onClick={() => setShowThemeSubMenu(prev => !prev)} 
                    className="theme-menu-toggle"
                  >
                    Theme <span className="theme-menu-arrow">{showThemeSubMenu ? '▲' : '▼'}</span>
                  </button>

                  {showThemeSubMenu && (
                    <div className="theme-submenu">
                      <button 
                        onClick={() => { setTheme('system'); handleMenuItemClick(); }}
                        className={`theme-submenu-btn ${theme === 'system' ? 'active' : ''}`}
                      >
                        System
                      </button>
                      <button 
                        onClick={() => { setTheme('light'); handleMenuItemClick(); }}
                        className={`theme-submenu-btn ${theme === 'light' ? 'active' : ''}`}
                      >
                        Light
                      </button>
                      <button 
                        onClick={() => { setTheme('dark'); handleMenuItemClick(); }}
                        className={`theme-submenu-btn ${theme === 'dark' ? 'active' : ''}`}
                      >
                        Dark
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

          {/* {!isMobileView && isSidebarExpanded && (
          <div className="sidebar-bottom-csu">
            <center>
              <span style={{color: 'var(--text-secondary)'}}>
                In partnership with
              </span>
              {!isAuthenticated && (
                <div style={{ 
                  marginTop: '8px', 
                  fontSize: '0.8rem', 
                  color: 'var(--accent-color)',
                  fontStyle: 'italic'
                }}>
                </div>
              )}
            </center>
          </div>
          )}
          
          {!isMobileView && isSidebarExpanded && (
          <div className="sidebar-bottom-csu">
            <center>
              <img 
                src="/csu.png" 
                alt="CSU Logo"
                style={{ width: 60, height: 60, margin: '0 0 12px 0', objectFit: 'contain', display: 'block' }} 
              />
              <span style={{color: 'var(--text-secondary)'}}>
                Caraga State University
              </span>
              {!isAuthenticated && (
                <div style={{ 
                  marginTop: '8px', 
                  fontSize: '0.8rem', 
                  color: 'var(--accent-color)',
                  fontStyle: 'italic'
                }}>
                </div>
              )}
            </center>
          </div>
          )}

          {!isMobileView && isSidebarExpanded && (
          <div className="sidebar-bottom-asti">
            <center>
              <img 
                src="/asti.png" 
                alt="ASTI Logo"
                style={{ width: 45, height: 45, margin: '0 0 12px 0', objectFit: 'contain', display: 'block' }} 
              />
              <span style={{color: 'var(--text-secondary)'}}>
                Advanced Science and Technology Institute
              </span>
              {!isAuthenticated && (
                <div style={{ 
                  marginTop: '8px', 
                  fontSize: '0.8rem', 
                  color: 'var(--accent-color)',
                  fontStyle: 'italic'
                }}>
                </div>
              )}
            </center>
          </div>
          )} */}

          {!isMobileView && isSidebarExpanded && (
          <div className="sidebar-bottom">
            <center>
              {/* DOST logo with tooltip */}
                <img
                  src="/logo.png"
                  alt="Department of Science and Technology"
                  style={{ width: 50, height: 50, margin: '370px 0 12px 0', objectFit: 'contain', display: 'block' }}
                />
              <span style={{ color: 'var(--text-secondary)' }}>
                Department of Science and Technology
              </span>
            </center>
          </div>
        )}
          </nav>
        </aside>

        <main className="dost-main">
          {isMobileView && (
    <div
      style={{
        position: "center",
        top: 16,
        left: 16,
        zIndex: 2000,
        background: "var(--bg-primary, #181a1b)",
        padding: "15px 15px",
        boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)",
        display: "flex",
        alignItems: "center",
        cursor: "grab",
        userSelect: "none",
        touchAction: "none"
      }}
      onMouseDown={(e) => {
        const startX = e.clientX - e.currentTarget.offsetLeft;
        const startY = e.clientY - e.currentTarget.offsetTop;
        
        const handleMouseMove = (e) => {
          e.currentTarget.style.left = (e.clientX - startX) + 'px';
          e.currentTarget.style.top = (e.clientY - startY) + 'px';
          e.currentTarget.style.cursor = 'grabbing';
        };
        
        const handleMouseUp = () => {
          document.removeEventListener('mousemove', handleMouseMove);
          document.removeEventListener('mouseup', handleMouseUp);
          e.currentTarget.style.cursor = 'grab';
        };
        
        document.addEventListener('mousemove', handleMouseMove);
        document.addEventListener('mouseup', handleMouseUp);
      }}
      onTouchStart={(e) => {
        const touch = e.touches[0];
        const startX = touch.clientX - e.currentTarget.offsetLeft;
        const startY = touch.clientY - e.currentTarget.offsetTop;
        
        const handleTouchMove = (e) => {
          const touch = e.touches[0];
          e.currentTarget.style.left = (touch.clientX - startX) + 'px';
          e.currentTarget.style.top = (touch.clientY - startY) + 'px';
        };
        
        const handleTouchEnd = () => {
          document.removeEventListener('touchmove', handleTouchMove);
          document.removeEventListener('touchend', handleTouchEnd);
        };
        
        document.addEventListener('touchmove', handleTouchMove);
        document.addEventListener('touchend', handleTouchEnd);
      }}
    >
      {/* <button
        className="hamburger-icon"
        onClick={toggleSidebar}
        style={{
          background: "none",
          border: "none",
          fontSize: "1.5rem",
          color: "var(--text-primary)",
          cursor: "pointer",
          padding: "4px"
        }}
        aria-label={isSidebarOpen ? "Close sidebar" : "Open sidebar"}
      >
        {isSidebarOpen ? "✖" : "☰"}
      </button> */}
      
      <div style={{
        fontSize: "1rem",
        fontWeight: "600",
        color: "var(--text-primary)",
        flex: 1,
        textAlign: "center"
      }}>
        DOSTechTalk
      </div>
      
      <button 
  onClick={() => window.location.reload()}
  title="Reload"
  style={{
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    padding: '0',
    opacity: 0.6,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center'
  }}
>
  <svg 
    xmlns="http://www.w3.org/2000/svg" 
    height="16" 
    width="16" 
    viewBox="0 0 640 640" 
    fill="var(--text-secondary)"
  >
    <path d="M552 256L408 256C398.3 256 389.5 250.2 385.8 241.2C382.1 232.2 384.1 221.9 391 215L437.7 168.3C362.4 109.7 253.4 115 184.2 184.2C109.2 259.2 109.2 380.7 184.2 455.7C259.2 530.7 380.7 530.7 455.7 455.7C463.9 447.5 471.2 438.8 477.6 429.6C487.7 415.1 507.7 411.6 522.2 421.7C536.7 431.8 540.2 451.8 530.1 466.3C521.6 478.5 511.9 490.1 501 501C401 601 238.9 601 139 501C39.1 401 39 239 139 139C233.3 44.7 382.7 39.4 483.3 122.8L535 71C541.9 64.1 552.2 62.1 561.2 65.8C570.2 69.5 576 78.3 576 88L576 232C576 245.3 565.3 256 552 256z"/>
  </svg>
</button>
    </div>
  )}

          <div className="dost-center">
            {chatHistory.filter(msg => msg.role === USER).length === 0 ? (
              <>
                <div className="dost-title" style={{ textAlign: "center" }}>
                  <img
                    src={LogoImg}
                    alt="DOSTechTalk Logo"
                    className='welcome-logo'
                  />
                  <div style={{ fontSize: "1.6rem", fontWeight: "bold", color: "var(--text-primary)" }}>
                    Welcome to DOSTechTalk
                  </div>
                  <div style={{
                    fontSize: '1.05rem',
                    color: 'var(--accent-color)',
                    fontWeight: 500,
                    fontStyle: 'italic',
                    marginTop: 10,
                    fontFamily: 'inherit',
                    letterSpacing: '0.2px'
                  }}>
                    Science and Technology Within Everyone’s Reach
                  </div>
                  {isAuthenticated && (
                    <div style={{ 
                      fontSize: '0.8rem', 
                      fontWeight: 'normal', 
                      marginTop: '8px',
                      color: 'var(--text-secondary)'
                    }}>
                      Hello, {user?.full_name || user?.username}! 👋
                    </div>
                  )}
                </div>

                <div className="composer">
                  {/* Initial */}
                  <textarea
                    ref={inputRef}
                    className="composer-textarea"
                    placeholder="Ask for DOST technologies, programs, or services"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    disabled={loading}
                    rows={1}
                  />

                  {/* Buttons aligned to the right */}
                  <div
                    className="composer-actions"
                    style={{
                      display: "flex",
                      justifyContent: "flex-end", // Ensures right alignment
                      alignItems: "center",
                      marginTop: "8px"
                    }}
                  >
                    {isGenerating ? (
                      <button
                        className="icon-btn stop"
                        onClick={handleStopGenerating}
                        title="Stop generating"
                        type="button"
                        aria-label="Stop generating"
                      >
                        <FaStop size={12} />
                      </button>
                    ) : (
                      // Zner
                      <button
                        className={`icon-btn send ${!input.trim() || loading ? 'disabled' : ''}`}
                        onClick={() => sendMessage()}
                        disabled={loading || !input.trim()}
                        title="Send"
                        type="button"
                        aria-label="Send"
                      >
                        <img src={PaperPlaneSrc} alt="Send" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Suggestion Buttons */}
                <div className="suggestion-buttons-row">
                  {suggestionButtons.map((suggestion, index) => (
                    <button
                      key={index}
                      onClick={() => sendMessage(suggestion.prompt)}
                      disabled={loading || isGenerating}
                      className="suggestion-button"
                    >
                      <span style={{ fontSize: "24px", flexShrink: 0 }}>{suggestion.icon}</span>
                      <div style={{ flex: 1 }}>
                        <div
                          style={{
                            fontSize: "16px",
                            fontWeight: "600",
                            color: "var(--text-primary)",
                            marginBottom: "2px",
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

                {/* Footer Partners */}
                <div
                  className="footer-partners">
                  <p style={{ fontSize: "1rem", color: "var(--text-secondary)" }}>In partnership with</p>
                  <div className="logo-row">
                    <img src="/asti.png" alt="ASTI" />
                    <img src="/csu.png" alt="CSU" />
                  </div>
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
                                  {/* --- Recommended Queries Section --- */}
                                  {idx === chatHistory.length - 1 && msg.role === BOT && msg.complete && (
                                    <div style={{ marginTop: 18, marginBottom: 0, borderRadius: 10, overflow: 'hidden', background: 'var(--background-secondary)' }}>
                                      <div className="recq-header">
                                        <span style={{ marginRight: 8, fontSize: 16, opacity: 0.85 }}>📝</span>
                                        <span className="recq-title">Related topics:</span>
                                      </div>
                                      <div style={{}}>
                                        {recLoading ? (
                                          <div style={{ padding: '16px 0', color: 'var(--text-secondary)', textAlign: 'center', fontStyle: 'italic', opacity: 0.75 }}>
                                            Loading...
                                          </div>
                                        ) : (
                                          recommendedQuestions.map((q, qidx) => (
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
                                              <span className="recq-question">{q}</span>
                                              <span className="recq-plus">+</span>
                                            </div>
                                          ))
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
                  <div 
                  className="composer"
                  style={{
                    position: "fixed",
                    bottom: "20px",
                    width: "-11px",
                    zIndex: 1000
                  }}
                >
                  {/* Initial */}
                  <textarea
                    ref={inputRef}
                    className="composer-textarea"
                    placeholder="Ask for DOST technologies, programs, or services"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleInputKeyDown}
                    disabled={loading}
                    rows={1}
                  />

                  {/* Buttons aligned to the right */}
                  <div
                    className="composer-actions"
                    style={{
                      display: "flex",
                      justifyContent: "flex-end", // Ensures right alignment
                      alignItems: "center",
                      marginTop: "8px"
                    }}
                  >
                    {isGenerating ? (
                      <button
                        className="icon-btn stop"
                        onClick={handleStopGenerating}
                        title="Stop generating"
                        type="button"
                        aria-label="Stop generating"
                      >
                        <FaStop size={12} />
                      </button>
                    ) : (
                      // Zner
                      <button
                        className={`icon-btn send ${!input.trim() || loading ? 'disabled' : ''}`}
                        onClick={() => sendMessage()}
                        disabled={loading || !input.trim()}
                        title="Send"
                        type="button"
                        aria-label="Send"
                      >
                        <img src={PaperPlaneSrc} alt="Send" />
                      </button>
                    )}
                  </div>
                </div>
                </div>
                <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "15px",
                  maxWidth: "900px",
                  margin: "32px auto 24px",
                }}
              >
                {/* {suggestionButtons.map((suggestion, index) => (
                  <button
                    key={index}
                    onClick={() => sendMessage(suggestion.prompt)}
                    disabled={loading || isGenerating}
                    style={{
                      background: "var(--background-secondary)",
                      border: "1px solid var(--border-color)",
                      borderRadius: "12px",
                      padding: "16px",
                      textAlign: "left",
                      cursor:
                        loading || isGenerating ? "not-allowed" : "pointer",
                      transition: "all 0.2s ease",
                      opacity: loading || isGenerating ? 0.6 : 1,
                      display: "flex",
                      alignItems: "flex-start",
                      gap: "12px",
                      minHeight: "80px",
                    }}
                    onMouseOver={(e) => {
                      if (!loading && !isGenerating) {
                        e.currentTarget.style.borderColor =
                          "var(--accent-color)";
                        e.currentTarget.style.transform = "translateY(-2px)";
                        e.currentTarget.style.boxShadow =
                          "0 4px 12px rgba(0,0,0,0.1)";
                      }
                    }}
                    onMouseOut={(e) => {
                      if (!loading && !isGenerating) {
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
                ))} */}
              </div>
              </>
            )}
            {/* <div
              className="footer-partners"
              style={{
                marginTop: "40px",
                textAlign: "center",
                display: "flex",
                flexDirection: "column",
                alignItems: "center"
              }}
            >
              <p style={{ fontSize: "1rem", color: "var(--text-secondary)", marginBottom: "12px" }}>
                In partnership with
              </p>

              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  gap: "32px",
                  flexWrap: "wrap"
                }}
              >
                <img
                  src="/csu.png"
                  alt="Caraga State University"
                  title="Caraga State University"
                  style={{ width: 60, height: 60, objectFit: "contain" }}
                />
                <img
                  src="/asti.png"
                  alt="Advanced Science and Technology Institute"
                  title="Advanced Science and Technology Institute"
                  style={{ width: 60, height: 60, objectFit: "contain" }}
                />
              </div>
            </div> */}
          </div>
        </main>

        {/* Auth Modals */}
        <LoginModal 
          isOpen={showLoginModal} 
          onClose={() => setShowLoginModal(false)}
          onSwitchToRegister={() => {
            setShowLoginModal(false);
            setShowRegisterModal(true);
          }}
        />
        <RegisterModal 
          isOpen={showRegisterModal} 
          onClose={() => setShowRegisterModal(false)}
          onSwitchToLogin={() => {
            setShowRegisterModal(false);
            setShowLoginModal(true);
          }}
        />
        <UserProfile 
          isOpen={showProfileModal} 
          onClose={() => setShowProfileModal(false)}
        />
      </div>
    </ThemeContext.Provider>
  );
}

// Main App component with AuthProvider wrapper
function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}

export default App;