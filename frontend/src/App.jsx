import React, { createContext, useContext, useEffect, useState } from 'react';
import { Routes, Route, Link, Navigate, NavLink, useNavigate, useParams, useLocation } from 'react-router-dom';
import {
  FiBookOpen, FiGrid, FiCalendar, FiUser, FiLogOut, FiSearch, FiMapPin, FiUsers,
  FiArrowLeft, FiLock, FiClock, FiRefreshCw, FiSun, FiMoon, FiCheckCircle,
  FiCheck, FiX, FiAlertCircle, FiInbox
} from 'react-icons/fi';
import axios from 'axios';
import { apiFetch, BASE_URL, saveTokens, clearTokens, getAccessToken, getRefreshToken, errorText } from './api';

const Auth = createContext(null);
const useAuth = () => useContext(Auth);

const ThemeCtx = createContext(null);
const useTheme = () => useContext(ThemeCtx);

function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => localStorage.getItem('studydesk_theme') || 'light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('studydesk_theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme(t => (t === 'dark' ? 'light' : 'dark'));
  return <ThemeCtx.Provider value={{ theme, toggleTheme }}>{children}</ThemeCtx.Provider>;
}

function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      className="outline theme-btn"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
      title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? <FiSun /> : <FiMoon />}
      <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>
  );
}

function BackgroundAnimation() {
  return (
    <div className="bg-anim" aria-hidden="true">
      <span className="bg-orb orb-1" />
      <span className="bg-orb orb-2" />
      <span className="bg-orb orb-3" />
    </div>
  );
}

function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const reload = async () => {
    if (!getAccessToken()) {
      setLoading(false);
      return;
    }
    try {
      setUser((await apiFetch.get('/api/users/me/')).data);
    } catch (e) {
      // Only drop the session if the server rejected it; keep it on network errors.
      if (e?.response?.status === 401) clearTokens();
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { reload(); }, []);

  const login = async (u, p) => {
    clearTokens();
    const d = (await axios.post(BASE_URL + '/api/token/', { username: u.trim(), password: p }, { timeout: 60000 })).data;
    saveTokens(d);
    try {
      const me = (await apiFetch.get('/api/users/me/')).data;
      setUser(me);
      return me;
    } catch (e) {
      clearTokens();
      throw e;
    }
  };

  const logout = async () => {
    try {
      await apiFetch.post('/api/users/logout/', { refresh: getRefreshToken() });
    } finally {
      clearTokens();
      setUser(null);
    }
  };

  return <Auth.Provider value={{ user, loading, login, logout, reload }}>{children}</Auth.Provider>;
}

function Shell({ children }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const isAuthRoute = loc.pathname === '/login' || loc.pathname === '/register';

  return (
    <>
      {!isAuthRoute && (
        <header className="top">
          <Link className="logo" to={user?.user_type === 'librarian' ? '/librarian' : '/seats'}>
            <b><FiBookOpen /></b>study<span>desk</span>
          </Link>
          <nav>
            {user?.user_type !== 'librarian' && (
              <NavLink to="/seats"><FiGrid /> Explore</NavLink>
            )}
            {user?.user_type === 'student' && (
              <NavLink to="/reservations"><FiCalendar /> My bookings</NavLink>
            )}
            {user && (
              <NavLink to="/profile"><FiUser /> Profile</NavLink>
            )}
            {user?.user_type === 'librarian' && (
              <>
                <NavLink to="/librarian" end><FiInbox /> Approvals</NavLink>
                <NavLink to="/librarian/seats"><FiGrid /> Manage seats</NavLink>
                <NavLink to="/seats"><FiSearch /> Browse spaces</NavLink>
              </>
            )}
          </nav>
          <div className="right">
            <ThemeToggle />
            {user ? (
              <>
                <span className="username">
                  {user.username}
                  <em className="role-pill">{user.user_type}</em>
                </span>
                <button
                  className="outline"
                  title="Sign out"
                  onClick={async () => {
                    await logout();
                    nav('/login');
                  }}
                >
                  <FiLogOut />
                </button>
              </>
            ) : (
              <Link className="btn dark" to="/login">Sign in</Link>
            )}
          </div>
        </header>
      )}
      {children}
      {!isAuthRoute && (
        <footer>
          © StudyDesk <span>A calmer way to find your study space.</span>
        </footer>
      )}
    </>
  );
}

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <p className="center">Checking your library card…</p>;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.user_type === 'librarian' ? '/librarian' : '/seats'} replace />;
}

function Guard({ children, role = null, lib = false }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <p className="center">Checking your library card…</p>;
  if (!user) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  const required = lib ? 'librarian' : role;
  if (required && user.user_type !== required) {
    return <Navigate to={user.user_type === 'librarian' ? '/librarian' : '/seats'} replace />;
  }
  return children;
}

function Toast({ msg, kind = 'error', clear }) {
  if (!msg) return null;
  return (
    <div className={`toast ${kind === 'success' ? 'ok' : ''}`} role="status">
      <span>{kind === 'success' ? <FiCheckCircle /> : <FiAlertCircle />} {msg}</span>
      <button type="button" onClick={clear} aria-label="Dismiss">×</button>
    </div>
  );
}

function statusMeta(s) {
  const map = {
    pending: { label: 'Pending librarian approval', cls: 'st-pending' },
    reserved: { label: 'Approved · Ready for check-in', cls: 'st-reserved' },
    checked_in: { label: 'Checked in · Active', cls: 'st-checked' },
    completed: { label: 'Completed', cls: 'st-done' },
    cancelled: { label: 'Cancelled', cls: 'st-muted' },
    released: { label: 'Released — no check-in', cls: 'st-muted' },
    rejected: { label: 'Rejected by librarian', cls: 'st-rejected' },
  };
  return map[s] || { label: s, cls: 'st-muted' };
}

function Seats() {
  const [data, setData] = useState({ results: [], count: 0, total_pages: 1 });
  const [zones, setZones] = useState([]);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState('');
  const [f, setF] = useState({ search: '', category: '', zone: '', floor: '', ordering: '' });
  const { user } = useAuth();

  const qs = new URLSearchParams({
    page,
    page_size: 9,
    ...Object.fromEntries(Object.entries(f).filter(x => x[1]))
  });

  const load = async () => {
    setBusy(true);
    try {
      const [a, b] = await Promise.all([apiFetch.get('/api/seats/?' + qs), apiFetch.get('/api/zones/')]);
      setData(a.data);
      setZones(b.data);
      setErr('');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => { load(); }, [qs.toString()]);

  const change = (k, v) => {
    setPage(1);
    setF({ ...f, [k]: v });
  };

  return (
    <main className="wrap">
      <section className="hero">
        <div>
          <small>YOUR SPACE TO FOCUS</small>
          <h1>Find your next<br /><em>good idea.</em></h1>
          <p>Thoughtful study spaces, ready when you are. Explore the library and reserve a spot that fits your rhythm.</p>
          <div className="stats">
            <b>{data.count}<small>spaces to explore</small></b>
            <b>08–22<small>library hours</small></b>
            <b>10 min<small>pre-session cutoff</small></b>
          </div>
        </div>
        <div className="art">
          <div className="sun" />
          <div className="book" />
          <div className="book2" />
          <strong>MAKE ROOM<br />FOR FOCUS.</strong>
        </div>
      </section>

      <div className="heading">
        <div>
          <small>THE LIBRARY, YOUR WAY</small>
          <h2>Explore study spaces</h2>
          <p>Find a quiet corner or bring your group together.</p>
        </div>
        <span>{data.count} spaces</span>
      </div>

      <section className="filters">
        <label className="search">
          <FiSearch />
          <input placeholder="Search seat or zone…" value={f.search} onChange={e => change('search', e.target.value)} />
        </label>
        <label>
          Category
          <select value={f.category} onChange={e => change('category', e.target.value)}>
            <option value="">All categories</option>
            {['Quiet Zone', 'Group Study', 'Computer Lab', 'Discussion Rooms', 'Media Lab'].map(x => (
              <option key={x} value={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          Zone
          <select value={f.zone} onChange={e => change('zone', e.target.value)}>
            <option value="">All zones</option>
            {zones.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>
          Floor
          <select value={f.floor} onChange={e => change('floor', e.target.value)}>
            <option value="">Any</option>
            {[0, 1, 2, 3].map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <label>
          Sort
          <select value={f.ordering} onChange={e => change('ordering', e.target.value)}>
            <option value="">Recommended</option>
            <option value="-rating">Top rated</option>
          </select>
        </label>
      </section>

      {user?.level !== 'postgraduate' && (
        <aside className="research">
          <FiLock />
          <div>
            <b>Research cabins</b>
            <p>Six postgraduate research cabins are available to postgraduate accounts.</p>
          </div>
        </aside>
      )}

      <Toast msg={err} clear={() => setErr('')} />

      {busy ? (
        <p className="center">Loading library spaces…</p>
      ) : data.results?.length ? (
        <div className="cards">
          {data.results.map((s, i) => (
            <Link className="card" to={'/seats/' + s.id} key={s.id}>
              <div className={'photo p' + (i % 3)}>
                <span>{s.category}</span>
                <b>{s.label}</b>
                <i>{s.freenow ? '● Free now' : '● In use'}</i>
              </div>
              <div className="cardbody">
                <h3>{s.label}<span>★ {Number(s.rating).toFixed(1)}</span></h3>
                <p><FiMapPin /> {s.zone} · Floor {s.floor}</p>
                <small><FiUsers /> {s.capacity} capacity · {s.facilities}</small>
                <hr />
                View availability ↗
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <div className="empty">
          <h3>No spaces found</h3>
          <p>Try another category or search term.</p>
        </div>
      )}

      {data.total_pages > 1 && (
        <div className="pager">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
          Page {page} of {data.total_pages}
          <button disabled={page === data.total_pages} onClick={() => setPage(page + 1)}>Next →</button>
        </div>
      )}
    </main>
  );
}

function Seat({ id }) {
  const { user } = useAuth();
  const nav = useNavigate();
  const [seat, setSeat] = useState(null);
  const [blocks, setBlocks] = useState([]);
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [err, setErr] = useState('');

  const loadAvailability = () => {
    Promise.all([
      apiFetch.get(`/api/seats/${id}/`),
      apiFetch.get(`/api/seats/${id}/availability/?date=${date}`)
    ])
      .then(([a, b]) => {
        setSeat(a.data);
        setBlocks(b.data);
      })
      .catch(e => setErr(errorText(e)));
  };

  useEffect(() => {
    loadAvailability();
    const timer = setInterval(loadAvailability, 30000);
    return () => clearInterval(timer);
  }, [id, date]);

  const max = new Date();
  max.setDate(max.getDate() + 7);

  const slotLabel = b => {
    if (b.is_free) return 'Available';
    if (b.reason === 'expired' || b.reason === 'in_the_past') return 'Expired';
    if (b.reason === 'pending') return 'Pending';
    if (b.reason === 'checked_in') return 'Occupied';
    return 'Booked';
  };

  return (
    <main className="wrap">
      <Link to="/seats" className="back"><FiArrowLeft /> All spaces</Link>
      <Toast msg={err} clear={() => setErr('')} />
      {seat && (
        <div className="detail">
          <section>
            <div className="detailart">
              <span>{seat.category}</span>
              <b>{seat.label}</b>
            </div>
            <small>YOUR NEXT STUDY SESSION</small>
            <h1>{seat.label}</h1>
            <p><FiMapPin /> {seat.zone} · Floor {seat.floor}</p>
            <div className="facts">
              <span>Capacity <b>{seat.capacity}</b></span>
              <span>Rating <b>★ {seat.rating}</b></span>
              <span>Facilities <b>{seat.facilities}</b></span>
            </div>
          </section>

          <aside className="panel">
            <small>MAKE IT YOURS</small>
            <h2>Choose a time</h2>
            <p>Pick a date and an available one-hour block. Library hours 08:00–22:00.</p>
            <label>
              Study date
              <input
                type="date"
                min={new Date().toLocaleDateString('en-CA')}
                max={max.toLocaleDateString('en-CA')}
                value={date}
                onChange={e => setDate(e.target.value)}
              />
            </label>
            <div className="times">
              {blocks.map((b, i) => (
                <button
                  disabled={!b.is_free || user?.user_type === 'librarian'}
                  key={i}
                  onClick={() => {
                    if (!user) {
                      nav('/login', { state: { from: `/seats/${id}` } });
                    } else {
                      nav(`/seats/${id}/reserve`, { state: { seat, date, block: b } });
                    }
                  }}
                >
                  <b>{b.start_time}</b>
                  <small>{slotLabel(b)}</small>
                </button>
              ))}
            </div>
            <small className="cutoff-note">
              <FiClock /> Slots expire 10 minutes before start (e.g. 11:00–12:00 closes at 10:50).
              {user?.user_type === 'librarian' && ' Librarian accounts review bookings rather than reserving seats.'}
            </small>
          </aside>
        </div>
      )}
    </main>
  );
}

function Reserve() {
  const { id } = useParams();
  const { state } = useLocation();
  const nav = useNavigate();
  const [hours, setHours] = useState(1);
  const [err, setErr] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!state?.block) {
    return <main className="wrap">Choose a time first. <Link to={'/seats/' + id}>Back</Link></main>;
  }

  const submit = async () => {
    setSubmitting(true);
    setErr('');
    try {
      const s = new Date(state.block.starts_at);
      const e = new Date(s.getTime() + hours * 3600000);
      const d = (
        await apiFetch.post('/api/reservations/', {
          seat: Number(id),
          starts_at: s.toISOString(),
          ends_at: e.toISOString(),
        })
      ).data;
      nav('/reservations', { state: { ack: d } });
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="wrap narrow">
      <Link className="back" to={'/seats/' + id}>← Back to availability</Link>
      <div className="panel">
        <small>ONE STEP CLOSER</small>
        <h1>Confirm your space</h1>
        <p>{state.seat.label} · {state.seat.zone} · {state.date} · {state.block.start_time}</p>
        <label>
          Duration
          <select value={hours} onChange={e => setHours(Number(e.target.value))}>
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n} hour(s)</option>)}
          </select>
        </label>
        <p className="hint">
          Daily limit: four hours across all seats. Once confirmed, your booking request is sent to the librarian for approval and you'll receive an acknowledgement in My bookings.
        </p>
        <Toast msg={err} clear={() => setErr('')} />
        <button className="btn primary full" disabled={submitting} onClick={submit}>
          {submitting ? 'Confirming reservation…' : 'Confirm & Reserve this space'}
        </button>
      </div>
    </main>
  );
}

function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const user = await login(u, p);
      nav(user.user_type === 'librarian' ? '/librarian' : loc.state?.from || '/seats');
    } catch (e) {
      setErr(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthPage title="Good to see you." sub="Your next focused session is just around the corner.">
      <form onSubmit={submit}>
        <label>
          Username
          <input required value={u} onChange={e => setU(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" required value={p} onChange={e => setP(e.target.value)} />
        </label>
        <Toast msg={err} clear={() => setErr('')} />
        <button className="btn primary full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in →'}
        </button>
      </form>
      <p className="switch">New here? <Link to="/register">Create an account</Link></p>
      {import.meta.env.DEV && (
        <small>Local demo: Ishaan / secret123 (Student) · Meher / secret123 (Librarian)</small>
      )}
    </AuthPage>
  );
}

function Register() {
  const nav = useNavigate();
  const [f, setF] = useState({ username: '', email: '', password: '', level: 'undergraduate' });
  const [err, setErr] = useState('');

  const submit = async e => {
    e.preventDefault();
    try {
      await apiFetch.post('/api/users/register/', f);
      nav('/login');
    } catch (e) {
      setErr(errorText(e));
    }
  };

  return (
    <AuthPage title="Make space for learning." sub="Create your library student account.">
      <form onSubmit={submit}>
        <label>Username<input required value={f.username} onChange={e => setF({ ...f, username: e.target.value })} /></label>
        <label>Email<input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label>Password<input type="password" minLength="6" required value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></label>
        <label>
          Student level
          <select value={f.level} onChange={e => setF({ ...f, level: e.target.value })}>
            <option value="undergraduate">Undergraduate</option>
            <option value="postgraduate">Postgraduate</option>
          </select>
        </label>
        <small>Level cannot be changed after registration. Librarian access is assigned separately.</small>
        <Toast msg={err} clear={() => setErr('')} />
        <button className="btn primary full">Create account →</button>
      </form>
      <p className="switch">Already registered? <Link to="/login">Sign in</Link></p>
    </AuthPage>
  );
}

function AuthPage({ title, sub, children }) {
  return (
    <main className="auth">
      <section>
        <div className="authbrand"><FiBookOpen /> study<span>desk</span></div>
        <small>A SPACE OF YOUR OWN</small>
        <h2>Make room<br />for <em>what matters.</em></h2>
        <p>Good work begins with a place to settle in.</p>
      </section>
      <article>
        <div className="auth-top-bar">
          <Link to="/seats" className="back">← Explore as visitor</Link>
          <ThemeToggle />
        </div>
        <small>WELCOME TO STUDYDESK</small>
        <h1>{title}</h1>
        <p>{sub}</p>
        {children}
      </article>
    </main>
  );
}

function Reservations() {
  const loc = useLocation();
  const [ack, setAck] = useState(loc.state?.ack || null);
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (loc.state?.ack) {
      setAck(loc.state.ack);
    }
    apiFetch.get('/api/reservations/')
      .then(r => setRows(r.data))
      .catch(e => setErr(errorText(e)));
  }, [loc.state?.ack?.id]);

  return (
    <main className="wrap">
      <small>YOUR LIBRARY ACTIVITY</small>
      <div className="heading compact">
        <div><h1>My bookings</h1></div>
        <Link className="btn primary" to="/seats">+ Book another space</Link>
      </div>

      {ack && (
        <div className="ack-banner" role="alert">
          <div className="ack-icon"><FiCheckCircle /></div>
          <div className="ack-body">
            <strong>Booking Acknowledgement · Request #{ack.id} Confirmed</strong>
            <p>
              Your reservation for <b>{ack.seat_label}</b> ({ack.zone}) on{' '}
              <b>{new Date(ack.starts_at).toLocaleString()}</b> –{' '}
              <b>{new Date(ack.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>{' '}
              has been submitted and is <b>pending librarian approval</b>. Check-in code: <code>{ack.checkin_code}</code>.
            </p>
          </div>
          <button type="button" className="ack-close" onClick={() => setAck(null)} aria-label="Dismiss acknowledgement">
            <FiX />
          </button>
        </div>
      )}

      <Toast msg={err} clear={() => setErr('')} />

      {rows.map(r => {
        const meta = statusMeta(r.effective_status);
        return (
          <Link className={`bookingrow ${ack?.id === r.id ? 'highlight-row' : ''}`} to={'/reservations/' + r.id} key={r.id}>
            <b>{r.seat_label}</b>
            <span>
              {r.zone} · {new Date(r.starts_at).toLocaleString()} – {new Date(r.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
            <strong className={`status-badge ${meta.cls}`}>{meta.label}</strong> ↗
          </Link>
        );
      })}
      {!rows.length && <p className="empty">No reservations yet. <Link to="/seats">Explore spaces</Link></p>}
    </main>
  );
}

function Reservation() {
  const { id } = useParams();
  const [r, setR] = useState(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = () =>
    apiFetch.get(`/api/reservations/${id}/`)
      .then(x => setR(x.data))
      .catch(e => setErr(errorText(e)));

  useEffect(() => { load(); }, [id]);

  const act = async a => {
    setErr('');
    setMsg('');
    try {
      const d = (
        await apiFetch.post(`/api/reservations/${id}/${a}/`, a === 'checkin' ? { checkin_code: code } : {})
      ).data;
      setR(d);
      setMsg('Reservation updated.');
    } catch (e) {
      setErr(errorText(e));
      if (e.response?.status === 410) load();
    }
  };

  const meta = r ? statusMeta(r.effective_status) : null;

  return (
    <main className="wrap narrow">
      <Link className="back" to="/reservations">← My bookings</Link>
      {r && (
        <div className="panel">
          <small>RESERVATION #{r.id}</small>
          <h1>{r.seat_label}</h1>
          <p>{r.zone} · {new Date(r.starts_at).toLocaleString()} – {new Date(r.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
          <div className="codebox">
            <small>CHECK-IN CODE</small>
            <b>{r.checkin_code}</b>
          </div>
          <p>
            Status: <span className={`status-badge ${meta.cls}`}>{meta.label}</span>
          </p>
          <Toast msg={msg || err} kind={msg ? 'success' : 'error'} clear={() => { setErr(''); setMsg(''); }} />
          {r.effective_status === 'pending' && (
            <>
              <p className="hint">Your request is waiting for the librarian to accept or reject it. Check-in unlocks after approval.</p>
              <button className="textbtn" onClick={() => act('cancel')}>Cancel pending request</button>
            </>
          )}
          {r.effective_status === 'reserved' && (
            <>
              <label>
                Enter check-in code
                <input maxLength="4" value={code} onChange={e => setCode(e.target.value.toUpperCase())} />
              </label>
              <button className="btn primary full" onClick={() => act('checkin')}>Check in</button>
              <button className="textbtn" onClick={() => act('cancel')}>Cancel upcoming booking</button>
            </>
          )}
          {r.effective_status === 'checked_in' && (
            <button className="btn primary full" onClick={() => act('end')}>End session early</button>
          )}
        </div>
      )}
    </main>
  );
}

function Profile() {
  const { user } = useAuth();
  const [d, setD] = useState(null);

  useEffect(() => {
    apiFetch.get('/api/profile/').then(r => setD(r.data));
  }, []);

  return (
    <main className="wrap narrow">
      <small>YOUR ACCOUNT</small>
      <h1>My profile</h1>
      <div className="panel">
        <div className="avatar">{user?.username?.[0]}</div>
        <h2>{user?.username}</h2>
        <p>{user?.email || 'No email added'}</p>
        <p>{user?.user_type} · {user?.level}</p>
        {user?.user_type === 'student' && (
          <>
            <h3>Today's quota</h3>
            <b>{Number(d?.hours_booked_today || 0).toFixed(2)} / 4.00 hours booked</b>
            <div className="progress">
              <i style={{ width: Math.min(100, Number(d?.hours_booked_today || 0) * 25) + '%' }} />
            </div>
            <small>{Number(d?.remaining_hours || 4).toFixed(2)} hours remaining</small>
          </>
        )}
      </div>
    </main>
  );
}

function Librarian() {
  const { user } = useAuth();
  const [d, setD] = useState(null);
  const [occ, setOcc] = useState([]);
  const [reqs, setReqs] = useState([]);
  const [reqFilter, setReqFilter] = useState('pending');
  const [floor, setFloor] = useState('');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');

  const load = () =>
    Promise.all([
      apiFetch.get('/api/librarian/dashboard/'),
      apiFetch.get('/api/librarian/occupancy/' + (floor ? `?floor=${floor}` : '')),
      apiFetch.get('/api/librarian/reservations/' + (reqFilter ? `?status=${reqFilter}` : '')),
    ])
      .then(([a, b, c]) => {
        setD(a.data);
        setOcc(b.data);
        setReqs(c.data);
      })
      .catch(e => setErr(errorText(e)));

  useEffect(() => { load(); }, [floor, reqFilter]);

  const decide = async (id, action) => {
    setErr('');
    setMsg('');
    try {
      await apiFetch.post(`/api/librarian/reservations/${id}/${action}/`);
      setMsg(`Booking #${id} ${action === 'accept' ? 'accepted' : 'rejected'}.`);
      load();
    } catch (e) {
      setErr(errorText(e));
    }
  };

  return (
    <main className="wrap">
      <section className="libhero">
        <small>CENTRAL LIBRARY · LIBRARIAN OPERATIONS</small>
        <h1>Good day, <em>{user?.username || 'Librarian'}.</em></h1>
        <p>Review student booking requests, accept or reject reservations, and monitor live floor occupancy.</p>
        <button className="btn light" onClick={load}><FiRefreshCw /> Refresh</button>
      </section>

      <Toast msg={msg || err} kind={msg ? 'success' : 'error'} clear={() => { setErr(''); setMsg(''); }} />

      <div className="libnav">
        <button onClick={() => document.getElementById('requests')?.scrollIntoView({ behavior: 'smooth' })}>
          Booking approvals ({d?.pending_requests ?? 0})
        </button>
        <button onClick={() => document.getElementById('map')?.scrollIntoView({ behavior: 'smooth' })}>
          Live floor map
        </button>
        <Link to="/librarian/seats">Manage seats</Link>
        <Link to="/librarian/new">+ Add seat</Link>
      </div>

      <div className="metrics">
        {[
          ['Pending requests', d?.pending_requests],
          ['Total seats', d?.total_seats],
          ['Free now', d?.free_now],
          ['Occupied', d?.occupied_now],
          ['Awaiting check-in', d?.awaiting_now],
          ['Bookings today', d?.reservations_today],
        ].map(x => (
          <div className="metric" key={x[0]}>
            <small>{x[0]}</small>
            <b>{x[1] ?? '—'}</b>
          </div>
        ))}
      </div>

      <section id="requests" className="panel" style={{ marginBottom: 24 }}>
        <small>LIBRARIAN APPROVAL QUEUE</small>
        <h2>Student booking requests</h2>
        <div className="tabs">
          {[
            ['pending', 'Pending'],
            ['reserved', 'Accepted'],
            ['rejected', 'Rejected'],
            ['', 'All'],
          ].map(([val, label]) => (
            <button
              key={label}
              type="button"
              className={`tab-btn ${reqFilter === val ? 'active' : ''}`}
              onClick={() => setReqFilter(val)}
            >
              {label}
            </button>
          ))}
        </div>

        {!reqs.length ? (
          <p className="empty">No {reqFilter || ''} booking requests found.</p>
        ) : (
          <div className="req-list">
            {reqs.map(r => {
              const meta = statusMeta(r.effective_status);
              return (
                <div className="bookingrow req-row" key={r.id}>
                  <div>
                    <b>#{r.id} · {r.seat_label}</b>
                    <div className="req-sub">
                      Student: <strong>{r.student_username}</strong> ({r.student_level}) · {r.zone}
                    </div>
                  </div>
                  <span>
                    {new Date(r.starts_at).toLocaleString()} – {new Date(r.ends_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ({r.hours_booked}h)
                  </span>
                  <strong className={`status-badge ${meta.cls}`}>{meta.label}</strong>
                  <div className="req-actions">
                    {r.status === 'pending' && (
                      <button type="button" className="btn accept-btn" onClick={() => decide(r.id, 'accept')}>
                        <FiCheck /> Accept
                      </button>
                    )}
                    {(r.status === 'pending' || (r.status === 'reserved' && !r.checked_in_at)) && (
                      <button type="button" className="btn reject-btn" onClick={() => decide(r.id, 'reject')}>
                        <FiX /> Reject
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section id="map" className="panel">
        <small>LIVE OCCUPANCY</small>
        <h2>Library floor map</h2>
        <label>
          Filter floor
          <select value={floor} onChange={e => setFloor(e.target.value)}>
            <option value="">All floors</option>
            {[0, 1, 2, 3].map(x => <option key={x} value={x}>{x}</option>)}
          </select>
        </label>
        <div className="legend">🟢 Occupied　 🟠 Awaiting check-in　 🟡 Pending approval　 ⚪ Free　 ▧ Out of service</div>
        <div className="occupancy">
          {occ.map(s => (
            <div className={'tile ' + s.state} key={s.id}>
              <b>{s.label}</b>
              <small>{s.state === 'awaiting' ? `${s.minutes_left} min left` : s.state.replaceAll('_', ' ')}</small>
            </div>
          ))}
        </div>
        <h3>Weekly hours</h3>
        <div className="week">
          {(d?.weekly_hours || []).map(x => (
            <div key={x.date}>
              <span style={{ height: Math.max(4, Number(x.hours_booked) * 15) + 'px' }} />
              <small>{x.date.slice(5)}</small>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}

function ManageSeats() {
  const [seats, setSeats] = useState([]);
  const [err, setErr] = useState('');

  const load = () =>
    apiFetch.get('/api/librarian/seats/?page_size=50')
      .then(r => setSeats(r.data.results || r.data))
      .catch(e => setErr(errorText(e)));

  useEffect(() => { load(); }, []);

  const toggle = async s => {
    try {
      await apiFetch.patch(`/api/librarian/seats/${s.id}/`, { is_out_of_service: !s.is_out_of_service });
      load();
    } catch (e) {
      setErr(errorText(e));
    }
  };

  return (
    <main className="wrap">
      <Link className="back" to="/librarian">← Dashboard</Link>
      <h1>Manage spaces</h1>
      <Toast msg={err} clear={() => setErr('')} />
      {seats.map(s => (
        <div className="bookingrow" key={s.id}>
          <b>{s.label}</b>
          <span>{s.zone} · Floor {s.floor} · {s.category}</span>
          <strong>{s.is_out_of_service ? 'Out of service' : 'In service'}</strong>
          <button className="textbtn" onClick={() => toggle(s)}>
            {s.is_out_of_service ? 'Restore' : 'Take offline'}
          </button>
        </div>
      ))}
    </main>
  );
}

function NewSeat() {
  const [f, setF] = useState({
    label: '',
    zone: 'Reading Hall',
    floor: 0,
    category: 'Quiet Zone',
    capacity: 1,
    facilities: 'Power socket, Lamp',
    rating: '4.5',
    image_url: '',
    is_research: false,
  });
  const [err, setErr] = useState('');
  const nav = useNavigate();

  const submit = async e => {
    e.preventDefault();
    try {
      await apiFetch.post('/api/librarian/seats/', f);
      nav('/librarian/seats');
    } catch (e) {
      setErr(errorText(e));
    }
  };

  return (
    <main className="wrap narrow">
      <Link className="back" to="/librarian/seats">← Manage spaces</Link>
      <div className="panel">
        <h1>Add a seat</h1>
        <form onSubmit={submit}>
          {['label', 'zone', 'category', 'facilities'].map(k => (
            <label key={k}>
              {k}
              <input required value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} />
            </label>
          ))}
          <label>Floor<input type="number" min="0" max="3" value={f.floor} onChange={e => setF({ ...f, floor: Number(e.target.value) })} /></label>
          <label>Capacity<input type="number" min="1" value={f.capacity} onChange={e => setF({ ...f, capacity: Number(e.target.value) })} /></label>
          <label>
            <input type="checkbox" checked={f.is_research} onChange={e => setF({ ...f, is_research: e.target.checked })} /> Research cabin
          </label>
          <Toast msg={err} clear={() => setErr('')} />
          <button className="btn primary full">Save seat</button>
        </form>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BackgroundAnimation />
        <Shell>
          <Routes>
            <Route path="/" element={<HomeRedirect />} />
            <Route path="/seats" element={<Seats />} />
            <Route path="/seats/:id" element={<SeatWrap />} />
            <Route path="/seats/:id/reserve" element={<Guard role="student"><Reserve /></Guard>} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/reservations" element={<Guard role="student"><Reservations /></Guard>} />
            <Route path="/reservations/:id" element={<Guard role="student"><Reservation /></Guard>} />
            <Route path="/profile" element={<Guard><Profile /></Guard>} />
            <Route path="/librarian" element={<Guard role="librarian"><Librarian /></Guard>} />
            <Route path="/librarian/seats" element={<Guard role="librarian"><ManageSeats /></Guard>} />
            <Route path="/librarian/new" element={<Guard role="librarian"><NewSeat /></Guard>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </AuthProvider>
    </ThemeProvider>
  );
}

function SeatWrap() {
  const { id } = useParams();
  return <Seat id={id} />;
}
