import React, { useEffect, useRef, useState } from 'react';
import './App.css';

function sentiColor(s) {
  if (s === 1) return '#22c55e';
  if (s === -1) return '#ff5252';
  return '#eab308';
}

function sentiLabel(s) {
  if (s === 1) return ['Positive', 'senti-pos'];
  if (s === -1) return ['Negative', 'senti-neg'];
  return ['Neutral', 'senti-neu'];
}

export default function App() {
  const mapRef = useRef(null);
  const leafletMapRef = useRef(null);
  const markersRef = useRef([]);

  const [token, setToken] = useState(() => localStorage.getItem('gd_token'));
  const [username, setUsername] = useState(() => localStorage.getItem('gd_user'));
  const [query, setQuery] = useState('');
  const [articles, setArticles] = useState([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [savedUrls, setSavedUrls] = useState({});

  // Modals
  const [authModal, setAuthModal] = useState(null); // 'login' | 'register' | null
  const [authUser, setAuthUser] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [favOpen, setFavOpen] = useState(false);
  const [favorites, setFavorites] = useState([]);
  const [favLoading, setFavLoading] = useState(false);

  const [askInput, setAskInput] = useState('');
  const [chatHistory, setChatHistory] = useState([]);
  const [askLoading, setAskLoading] = useState(false);

  const [summaryOpen, setSummaryOpen] = useState(false);

  // Initialize Leaflet map once
  useEffect(() => {
    if (leafletMapRef.current || !window.L || !mapRef.current) return;
    const map = window.L.map(mapRef.current, {
      center: [20, 0],
      zoom: 2,
      zoomControl: false,
    });
    window.L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);
    leafletMapRef.current = map;
  }, []);

  // Re-render markers whenever articles change
  useEffect(() => {
    const map = leafletMapRef.current;
    if (!map || !window.L) return;
    markersRef.current.forEach((m) => map.removeLayer(m));
    markersRef.current = [];
    articles.forEach((a) => {
      if (a.lat != null && a.lon != null) {
        const color = sentiColor(a.senti);
        const marker = window.L.circleMarker([a.lat, a.lon], {
          radius: 8,
          color,
          fillColor: color,
          fillOpacity: 0.65,
          weight: 1.5,
        }).bindPopup(`<strong>${a.title}</strong>`);
        marker.addTo(map);
        markersRef.current.push(marker);
      }
    });
  }, [articles]);

  // ESC closes modals
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setAuthModal(null);
        setFavOpen(false);
        setSummaryOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setHasSearched(true);
    setSearchError('');
    try {
      const res = await fetch('/api/news', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.msg || 'Server error. Check the console.');
        setArticles([]);
      } else {
        setArticles(Array.isArray(data) ? data : []);
      }
    } catch {
      setSearchError('Could not reach backend API.');
      setArticles([]);
    } finally {
      setSearching(false);
    }
  };

  const logout = () => {
    setToken(null);
    setUsername(null);
    localStorage.removeItem('gd_token');
    localStorage.removeItem('gd_user');
  };

  const submitAuth = async () => {
    if (!authUser.trim() || !authPass) {
      setAuthError('Username and password are required.');
      return;
    }
    setAuthLoading(true);
    setAuthError('');
    const endpoint = authModal === 'register' ? '/api/auth/register' : '/api/auth/login';
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: authUser.trim(), password: authPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.msg || 'Authentication failed.');
      } else {
        setToken(data.token);
        setUsername(data.user.username);
        localStorage.setItem('gd_token', data.token);
        localStorage.setItem('gd_user', data.user.username);
        setAuthModal(null);
      }
    } catch {
      setAuthError('Network error. Please try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  const saveFavorite = async (article) => {
    if (!token) return;
    try {
      const res = await fetch('/api/users/favorites', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(article),
      });
      if (res.ok) {
        setSavedUrls((prev) => ({ ...prev, [article.url || article.title]: true }));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const openFavorites = async () => {
    setFavOpen(true);
    setFavLoading(true);
    try {
      const res = await fetch('/api/users/favorites', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setFavorites(data.favorites || []);
    } catch {
      setFavorites([]);
    } finally {
      setFavLoading(false);
    }
  };

  const removeFavorite = async (id) => {
    try {
      const res = await fetch(`/api/users/favorites/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setFavorites((prev) => prev.filter((f) => (f._id || f.id) !== id));
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAsk = async (e) => {
    e.preventDefault();
    const q = askInput.trim();
    if (!q) return;
    setAskInput('');
    setChatHistory((prev) => [...prev, { role: 'user', text: q }]);
    setAskLoading(true);
    try {
      const res = await fetch('/api/users/ask', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ question: q, history: chatHistory }),
      });
      const data = await res.json();
      setChatHistory((prev) => [
        ...prev,
        { role: 'model', text: data.answer || data.msg || 'No answer available.' },
      ]);
    } catch {
      setChatHistory((prev) => [
        ...prev,
        { role: 'error', text: 'Failed to get answer from backend.' },
      ]);
    } finally {
      setAskLoading(false);
    }
  };

  const summaryText =
    articles.map((a) => a.summary || '').filter(Boolean).join('\n\n') ||
    'No AI summaries available for the current results.';

  return (
    <>
      <div id="map" ref={mapRef} />

      <div id="overlay">
        <header id="header">
          <div className="brand">
            <h1>GeoDigest</h1>
            <p>Search, sentiment-analyze &amp; map global news</p>
          </div>
          <div id="auth-bar" className="glass">
            {token ? (
              <>
                <span className="username-pill">{username}</span>
                <button className="btn btn-ghost" onClick={openFavorites}>
                  ★ Favorites
                </button>
                <button className="btn btn-danger" onClick={logout}>
                  Logout
                </button>
              </>
            ) : (
              <>
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    setAuthUser('');
                    setAuthPass('');
                    setAuthError('');
                    setAuthModal('login');
                  }}
                >
                  Login
                </button>
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    setAuthUser('');
                    setAuthPass('');
                    setAuthError('');
                    setAuthModal('register');
                  }}
                >
                  Register
                </button>
              </>
            )}
          </div>
        </header>
      </div>

      <aside id="sidebar">
        <form id="search-form" className="glass" onSubmit={handleSearch}>
          <input
            id="search-input"
            type="text"
            placeholder="Search a topic, country, event…"
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button id="search-btn" className="btn btn-primary" type="submit" disabled={searching}>
            {searching ? '...' : 'Search'}
          </button>
        </form>

        <div id="articles-panel" className="glass">
          <div id="articles-list">
            {searching ? (
              <div className="state-view">
                <div className="spinner" />
                <p>Scanning the globe…</p>
              </div>
            ) : searchError ? (
              <div className="state-view">
                <span style={{ fontSize: 24 }}>⚠️</span>
                <p style={{ color: 'var(--danger)' }}>{searchError}</p>
              </div>
            ) : !hasSearched ? (
              <div className="state-view" id="empty-state">
                <span style={{ fontSize: 28 }}>🌍</span>
                <p>Enter a topic above to explore global news.</p>
              </div>
            ) : !articles.length ? (
              <div className="state-view">
                <span style={{ fontSize: 28 }}>🔍</span>
                <p>No results found. Try a different topic.</p>
              </div>
            ) : (
              articles.map((a, idx) => {
                const [sLabel, sClass] = sentiLabel(a.senti);
                const isSaved = savedUrls[a.url || a.title];
                return (
                  <div className="card article-card" key={idx}>
                    <div className="article-card-header">
                      <span className="article-title">{a.title}</span>
                      {token && (
                        <button
                          className={`btn-icon star-icon ${isSaved ? 'saved' : ''}`}
                          title={isSaved ? 'Saved!' : 'Save to favorites'}
                          disabled={isSaved}
                          onClick={() => saveFavorite(a)}
                        >
                          ★
                        </button>
                      )}
                    </div>
                    <div className="article-meta">
                      <span className={`senti-badge ${sClass}`}>{sLabel}</span>
                      {a.location && <span className="location-tag">📍 {a.location}</span>}
                    </div>
                    <p className="article-desc">{a.description || ''}</p>
                    {a.url && (
                      <a className="article-link" href={a.url} target="_blank" rel="noreferrer">
                        Read full article →
                      </a>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {articles.length > 0 && !searching && (
            <div id="summary-footer">
              <button
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center' }}
                onClick={() => setSummaryOpen(true)}
              >
                ✦ Generate AI Summary
              </button>
            </div>
          )}
        </div>
      </aside>

      <div id="legend" className="glass">
        <div className="legend-item">
          <div className="legend-dot" style={{ background: '#22c55e' }} /> Positive
        </div>
        <div className="legend-item">
          <div className="legend-dot" style={{ background: '#eab308' }} /> Neutral
        </div>
        <div className="legend-item">
          <div className="legend-dot" style={{ background: '#ff5252' }} /> Negative
        </div>
      </div>

      {authModal && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setAuthModal(null)}
        >
          <div className="modal modal-sm">
            <div className="modal-header">
              <span className="modal-title">
                {authModal === 'register' ? 'Create Account' : 'Sign In'}
              </span>
              <button className="btn-icon" onClick={() => setAuthModal(null)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-group">
                <label className="form-label">Username</label>
                <input
                  className="form-input"
                  type="text"
                  value={authUser}
                  onChange={(e) => setAuthUser(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Password</label>
                <input
                  className="form-input"
                  type="password"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                />
              </div>
              {authError && <p className="form-error">{authError}</p>}
              <button
                className="btn btn-primary"
                style={{ width: '100%', marginTop: 4, justifyContent: 'center' }}
                disabled={authLoading}
                onClick={submitAuth}
              >
                {authLoading ? 'Please wait…' : authModal === 'register' ? 'Create Account' : 'Sign In'}
              </button>
            </div>
          </div>
        </div>
      )}

      {favOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setFavOpen(false)}
        >
          <div className="modal modal-lg">
            <div className="modal-header">
              <span className="modal-title">⭐ My Saved Articles</span>
              <button className="btn-icon" onClick={() => setFavOpen(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div id="fav-list">
                {favLoading ? (
                  <div className="state-view">
                    <div className="spinner" />
                  </div>
                ) : !favorites.length ? (
                  <div className="state-view">
                    <span style={{ fontSize: 28 }}>⭐</span>
                    <p>No saved articles yet. Click ★ on any search result to save.</p>
                  </div>
                ) : (
                  favorites.map((fav) => {
                    const id = fav._id || fav.id;
                    return (
                      <div className="card fav-card" key={id}>
                        <div className="fav-info">
                          <p className="fav-title">{fav.title}</p>
                          <p className="fav-desc">{fav.summary || fav.description || ''}</p>
                        </div>
                        <button
                          className="btn btn-danger"
                          style={{ flexShrink: 0, fontSize: 11, padding: '5px 10px' }}
                          onClick={() => removeFavorite(id)}
                        >
                          Remove
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            <div className="modal-footer">
              <div id="ask-section">
                <form id="ask-form" onSubmit={handleAsk}>
                  <input
                    id="ask-input"
                    className="form-input"
                    type="text"
                    placeholder="Ask AI anything about your saved articles…"
                    value={askInput}
                    onChange={(e) => setAskInput(e.target.value)}
                  />
                  <button id="ask-btn" className="btn btn-primary" type="submit" disabled={askLoading}>
                    Ask AI
                  </button>
                </form>
                {(chatHistory.length > 0 || askLoading) && (
                  <div id="ask-answer">
                    {chatHistory.map((m, i) => (
                      <div
                        key={i}
                        style={{
                          alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start',
                          background:
                            m.role === 'user'
                              ? 'var(--accent)'
                              : m.role === 'error'
                              ? 'rgba(255,82,82,0.1)'
                              : 'rgba(108,138,255,0.1)',
                          color: m.role === 'error' ? 'var(--danger)' : 'var(--text-primary)',
                          padding: '8px 12px',
                          borderRadius: 12,
                          maxWidth: '90%',
                        }}
                      >
                        <strong>{m.role === 'user' ? 'You' : 'AI'}:</strong> {m.text}
                      </div>
                    ))}
                    {askLoading && <em style={{ color: 'var(--text-muted)' }}>Thinking…</em>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {summaryOpen && (
        <div
          className="modal-backdrop"
          onClick={(e) => e.target === e.currentTarget && setSummaryOpen(false)}
        >
          <div className="modal modal-lg">
            <div className="modal-header">
              <span className="modal-title">✦ AI Summary Digest</span>
              <button className="btn-icon" onClick={() => setSummaryOpen(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p id="summary-text">{summaryText}</p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
