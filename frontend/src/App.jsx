import { useState, useEffect, useMemo } from 'react'
import './App.css'

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000/api'

function Modal({ onClose, className = '', children }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true">
        <button className="close" onClick={onClose} aria-label="Close">
          ×
        </button>
        {children}
      </div>
    </div>
  )
}

function ArtDetectorModal() {
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [resData, setResData] = useState(null)
  const [err, setErr] = useState('')

  function pickFile(e) {
    const f = e.target.files[0] || null
    setFile(f)
    setPreview(f ? URL.createObjectURL(f) : '')
    setResData(null)
    setErr('')
  }

  async function runCheck(e) {
    e.preventDefault()
    if (!file) return setErr('Please select an image first.')
    setBusy(true)
    setErr('')
    try {
      const form = new FormData()
      form.append('image', file)
      const res = await fetch(`${API}/artworks/check/`, { method: 'POST', body: form })
      const json = await res.json()
      if (!res.ok) setErr(json.error || 'Check failed')
      else setResData(json)
    } catch {
      setErr('Cannot reach server.')
    }
    setBusy(false)
  }

  return (
    <form className="form" onSubmit={runCheck}>
      <h2>AI Art & Originality Detector</h2>
      <p className="muted" style={{ margin: 0 }}>
        Test any image to check if it is AI-generated or human-made without publishing it.
      </p>
      <input type="file" accept="image/*" onChange={pickFile} />
      {preview && <img className="preview" src={preview} alt="Preview" />}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Analyzing with AI Models...' : 'Analyze Artwork'}
      </button>
      {err && <div className="notice error">{err}</div>}
      {resData && (
        <>
          <div className={`notice ${resData.is_ai ? 'error' : 'ok'}`}>
            <b>Result: {resData.authenticity_label}</b> (AI Probability: {resData.ai_confidence}%)
          </div>
          <div className="notice warn">
            <b>Detected Style:</b> {resData.predicted_category} ({resData.category_confidence}%) ·{' '}
            <b>Gallery Similarity:</b> {resData.max_similarity}
            {resData.similar_to ? ` (Matches "${resData.similar_to}")` : ' (Unique)'}
          </div>
          <p className="muted" style={{ margin: 0, fontSize: '0.88rem' }}>
            Note: An AI detector is not a ground-truth &ldquo;real vs. fake&rdquo; judge; it provides a probability
            estimate as an assistive signal rather than a final verdict. (AI ডিটেক্টর কোনো &ldquo;আসল বনাম নকল&rdquo;
            সত্য জানার যন্ত্র নয়; এটি কেবল সম্ভাবনার স্কোর দেয়।)
          </p>
        </>
      )}
    </form>
  )
}

function AuthForm({ onSuccess }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ username: '', password: '', role: 'buyer' })
  const [message, setMessage] = useState('')

  function handleChange(e) {
    setForm({ ...form, [e.target.name]: e.target.value })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setMessage('')
    const url = mode === 'login' ? `${API}/auth/login/` : `${API}/auth/register/`
    const body = mode === 'login' ? { username: form.username, password: form.password } : form
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        setMessage(data.error || JSON.stringify(data))
        return
      }
      onSuccess(data)
    } catch {
      setMessage('Cannot reach the server. Is Django running?')
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit}>
      <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
      <input name="username" placeholder="Username" value={form.username} onChange={handleChange} required />
      <input name="password" type="password" placeholder="Password (min 6 characters)" value={form.password} onChange={handleChange} required />
      {mode === 'register' && (
        <select name="role" value={form.role} onChange={handleChange}>
          <option value="buyer">I want to buy art</option>
          <option value="artist">I am an artist</option>
        </select>
      )}
      <button className="btn" type="submit">
        {mode === 'login' ? 'Login' : 'Create account'}
      </button>
      <p className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'No account yet? Register' : 'Already have an account? Login'}
      </p>
      {message && <div className="notice error">{message}</div>}
    </form>
  )
}

function UploadForm({ user, onUploaded }) {
  const [fields, setFields] = useState({ title: '', category: 'Painting', description: '' })
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  function pickFile(e) {
    const chosen = e.target.files[0] || null
    setFile(chosen)
    setPreview(chosen ? URL.createObjectURL(chosen) : '')
  }

  async function handleUpload(e) {
    e.preventDefault()
    setError('')
    setResult(null)
    if (!file) {
      setError('Please choose an image first.')
      return
    }
    const data = new FormData()
    data.append('title', fields.title)
    data.append('category', fields.category)
    data.append('description', fields.description)
    data.append('image', file)
    setBusy(true)
    try {
      const res = await fetch(`${API}/artworks/`, {
        method: 'POST',
        headers: { Authorization: `Token ${user.token}` },
        body: data,
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.detail || JSON.stringify(json))
      } else {
        setResult(json)
        setFields({ title: '', category: 'Painting', description: '' })
        setFile(null)
        setPreview('')
        onUploaded()
      }
    } catch {
      setError('Upload failed. Is Django running?')
    }
    setBusy(false)
  }

  return (
    <form className="form" onSubmit={handleUpload}>
      <h2>Upload artwork</h2>
      <input placeholder="Title" value={fields.title} onChange={(e) => setFields({ ...fields, title: e.target.value })} required />
      <input placeholder="Category (e.g. Landscape)" value={fields.category} onChange={(e) => setFields({ ...fields, category: e.target.value })} />
      <textarea rows="2" placeholder="Short description (optional)" value={fields.description} onChange={(e) => setFields({ ...fields, description: e.target.value })} />
      <input type="file" accept="image/*" onChange={pickFile} />
      {preview && <img className="preview" src={preview} alt="Selected artwork preview" />}
      <button className="btn" type="submit" disabled={busy}>
        {busy ? 'Scanning originality & AI check...' : 'Upload'}
      </button>
      {error && <div className="notice error">{error}</div>}
      {result && result.is_flagged && (
        <div className="notice warn">
          <b>Possible copy detected.</b> This image is very similar
          {result.similar_to_title ? ` to "${result.similar_to_title}"` : ' to an existing artwork'} (similarity{' '}
          {Number(result.similarity_score).toFixed(2)}). It is held for admin review and is not public yet.
        </div>
      )}
      {result && !result.is_flagged && (
        <div className="notice ok">
          Uploaded. Originality check passed
          {result.similarity_score !== null
            ? ` (closest existing artwork: ${Number(result.similarity_score).toFixed(2)})`
            : ' (this is the first artwork)'}
          .
        </div>
      )}
      {result && result.is_ai_generated && (
        <div className="notice error">
          <b>AI-Generated Art Detected ({result.ai_confidence}%).</b> Art-Hub only allows human-created original artworks. Held for review.
        </div>
      )}
      {result && result.is_ai_generated === false && (
        <div className="notice ok">
          <b>Authenticity Verified:</b> Human / Original Art (AI probability: {result.ai_confidence}%).
        </div>
      )}
    </form>
  )
}

function ArtDetail({ art }) {
  return (
    <>
      <img className="detail-img" src={art.image} alt={art.title} />
      <div className="detail-body">
        <h2>{art.title}</h2>
        <p className="muted">by {art.artist_name}</p>
        {art.category && <span className="chip">{art.category}</span>}
        {art.description && <p>{art.description}</p>}
        {art.match_score !== undefined && (
          <p className="muted">Search match: {art.match_score}</p>
        )}
        {art.is_ai_generated && (
          <div className="notice error">
            <b>AI-Generated Content ({art.ai_confidence}% confidence):</b> Flagged by AI Authenticity Detector.
          </div>
        )}
        {art.is_ai_generated === false && (
          <div className="notice ok">
            <b>Verified Human Art</b> (AI probability: {art.ai_confidence ?? 0}%)
          </div>
        )}
        {art.is_flagged && (
          <div className="notice warn">
            Under review: possible copy
            {art.similar_to_title ? ` of "${art.similar_to_title}"` : ''} (similarity{' '}
            {Number(art.similarity_score).toFixed(2)}). Only you and the admin can see this.
          </div>
        )}
      </div>
    </>
  )
}

function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('arthub_user')
    return saved ? JSON.parse(saved) : null
  })
  const [artworks, setArtworks] = useState([])
  const [results, setResults] = useState(null)
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [category, setCategory] = useState('All')
  const [modal, setModal] = useState(null)
  const [notice, setNotice] = useState('')

  function authHeaders() {
    return user ? { Authorization: `Token ${user.token}` } : {}
  }

  function loadArtworks() {
    fetch(`${API}/artworks/`, { headers: authHeaders() })
      .then((res) => res.json())
      .then((data) => setArtworks(Array.isArray(data) ? data : []))
      .catch(() => setNotice('Cannot reach the server. Is Django running?'))
  }

  useEffect(() => {
    loadArtworks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const categories = useMemo(
    () => ['All', ...new Set(artworks.map((a) => a.category).filter(Boolean))],
    [artworks],
  )

  function handleAuth(data) {
    localStorage.setItem('arthub_user', JSON.stringify(data))
    setUser(data)
    setModal(null)
  }

  function logout() {
    localStorage.removeItem('arthub_user')
    setUser(null)
    setResults(null)
  }

  async function handleSearch(e) {
    e.preventDefault()
    if (!query.trim()) {
      setResults(null)
      return
    }
    setSearching(true)
    setNotice('')
    try {
      const res = await fetch(`${API}/artworks/search/?q=${encodeURIComponent(query)}`, {
        headers: authHeaders(),
      })
      const data = await res.json()
      setResults(Array.isArray(data) ? data : [])
      setCategory('All')
    } catch {
      setNotice('Search failed. Is Django running?')
    }
    setSearching(false)
  }

  function clearSearch() {
    setQuery('')
    setResults(null)
  }

  const canUpload = user && (user.role === 'artist' || user.role === 'admin')
  const base = results !== null ? results : artworks
  const shown = category === 'All' ? base : base.filter((a) => a.category === category)
  const closeModal = () => setModal(null)

  return (
    <>
      <header className="nav">
        <button className="brand" onClick={clearSearch}>
          Art<span>-Hub</span>
        </button>

        <form className="nav-search" onSubmit={handleSearch}>
          <input
            placeholder='Search by meaning, e.g. "a calm blue landscape"'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search artworks"
          />
        </form>

        <div className="nav-actions">
          <button className="btn btn-ghost" onClick={() => setModal('detector')}>
            AI Detector
          </button>
          {canUpload && (
            <button className="btn btn-gold" onClick={() => setModal('upload')}>
              Upload
            </button>
          )}
          {user ? (
            <>
              <span className="pill">
                {user.username} · {user.role}
              </span>
              <button className="btn btn-ghost" onClick={logout}>
                Logout
              </button>
            </>
          ) : (
            <button className="btn" onClick={() => setModal('auth')}>
              Login
            </button>
          )}
        </div>
      </header>

      <main className="wrap">
        <section className="hero">
          <h1>
            Original art, <em>protected by AI</em>
          </h1>
          <p>
            Find artwork by meaning, not just keywords. Every upload is checked against existing
            artwork and verified for human authenticity.
          </p>
        </section>

        <div className="chips">
          {categories.map((c) => (
            <button key={c} className={`chip ${category === c ? 'active' : ''}`} onClick={() => setCategory(c)}>
              {c}
            </button>
          ))}
          {results !== null && (
            <button className="chip chip-clear" onClick={clearSearch}>
              Clear search ×
            </button>
          )}
        </div>

        {notice && <div className="notice error">{notice}</div>}

        <h2 className="section-title">
          {searching ? 'Searching…' : results !== null ? `Search results (${shown.length})` : 'Artworks'}
        </h2>

        {shown.length === 0 && (
          <p className="empty">{results !== null ? 'Nothing matched your search.' : 'No artwork yet.'}</p>
        )}

        <div className="masonry">
          {shown.map((a) => (
            <button className="tile" key={a.id} onClick={() => setModal({ art: a })}>
              {a.image && <img src={a.image} alt={a.title} loading="lazy" />}
              <div className="tile-tags">
                {a.is_ai_generated && <span className="tag ai-flag">AI {a.ai_confidence}%</span>}
                {a.is_flagged && <span className="tag review">Under review</span>}
                {a.match_score !== undefined && <span className="tag match">match {a.match_score}</span>}
              </div>
              <div className="tile-info">
                <strong>{a.title}</strong>
                <small>by {a.artist_name}</small>
              </div>
            </button>
          ))}
        </div>
      </main>

      <footer className="footer">Art-Hub · SE331 capstone prototype</footer>

      {modal === 'detector' && (
        <Modal onClose={closeModal} className="wide">
          <ArtDetectorModal />
        </Modal>
      )}
      {modal === 'auth' && (
        <Modal onClose={closeModal}>
          <AuthForm onSuccess={handleAuth} />
        </Modal>
      )}
      {modal === 'upload' && user && (
        <Modal onClose={closeModal} className="wide">
          <UploadForm user={user} onUploaded={loadArtworks} />
        </Modal>
      )}
      {modal && modal.art && (
        <Modal onClose={closeModal} className="detail">
          <ArtDetail art={modal.art} />
        </Modal>
      )}
    </>
  )
}

export default App