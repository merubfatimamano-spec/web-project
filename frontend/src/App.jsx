
import React from "react";
import { useEffect, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
  useSearchParams
} from "react-router-dom";
import { api } from "./api.js";

function formatDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-PK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Karachi"
  });
}

function toPakistanInput(value) {
  if (!value) return "";
  return new Date(value)
    .toLocaleString("sv-SE", { timeZone: "Asia/Karachi" })
    .replace(" ", "T")
    .slice(0, 16);
}

function formatFestivalDates(firstDate) {
  if (!firstDate) return "-";
  const firstDay = new Date(firstDate);
  const thirdDay = new Date(firstDay.getTime() + 2 * 24 * 60 * 60 * 1000);
  return `${toPakistanInput(firstDay).slice(0, 10)} to ${toPakistanInput(thirdDay).slice(0, 10)} (PKT)`;
}

function getSavedUser() {
  try {
    const value = localStorage.getItem("user");
    return value ? JSON.parse(value) : null;
  } catch {
    localStorage.removeItem("user");
    return null;
  }
}

function Alert({ error, success }) {
  if (!error && !success) return null;
  return (
    <div className={`alert ${error ? "alert-error" : "alert-success"}`} role="alert">
      {error || success}
    </div>
  );
}

function Loading() {
  return <div className="loading" role="status">Loading...</div>;
}

function FestivalClock() {
  const [clock, setClock] = useState(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    api("/api/home")
      .then((data) => active && setClock(data.festival.festivalClock))
      .catch(() => active && setUnavailable(true));

    return () => {
      active = false;
    };
  }, []);

  const clockText = clock
    ? `${new Intl.DateTimeFormat("sv-SE", {
        dateStyle: "short",
        timeStyle: "short",
        timeZone: "Asia/Karachi"
      }).format(new Date(clock))} PKT`
    : unavailable
      ? "Unavailable"
      : "Loading...";

  return <span className="festival-clock">Festival Clock · {clockText}</span>;
}

function EmptyState({ text }) {
  return <div className="empty-state">{text}</div>;
}

function Protected({ roles, user, children }) {
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export default function App() {
  const [user, setUser] = useState(getSavedUser);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    function expireSession() {
      setUser(null);
      navigate("/login");
    }

    window.addEventListener("auth:expired", expireSession);
    return () => window.removeEventListener("auth:expired", expireSession);
  }, [navigate]);

  function signOut() {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    setMenuOpen(false);
    navigate("/login");
  }

  function closeMenu() {
    setMenuOpen(false);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <Link className="brand" to="/" onClick={closeMenu}>
          <span className="brand-mark" aria-hidden="true">◈</span>
          <span>UTF / P04</span>
        </Link>
        <button
          className="menu-button"
          type="button"
          aria-label="Toggle navigation"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          Menu
        </button>
        <nav className={`nav-links ${menuOpen ? "nav-open" : ""}`}>
          <Link to="/" onClick={closeMenu}>Home</Link>
          <Link to="/events" onClick={closeMenu}>Events</Link>
          <Link to="/results" onClick={closeMenu}>Results</Link>
          {!user && (
            <>
              <Link to="/register" onClick={closeMenu}>Register</Link>
              <Link className="nav-primary" to="/login" onClick={closeMenu}>Sign In</Link>
            </>
          )}
          {user?.role === "participant" && (
            <>
              <Link to="/participant/dashboard" onClick={closeMenu}>Participant Dashboard</Link>
              <Link to="/profile" onClick={closeMenu}>My Profile</Link>
              <Link to="/teams" onClick={closeMenu}>My Teams</Link>
              <Link to="/notifications" onClick={closeMenu}>Notifications</Link>
            </>
          )}
          {user?.role === "organizer" && (
            <>
              <Link to="/organizer/dashboard" onClick={closeMenu}>Organizer Dashboard</Link>
              <Link to="/organizer/events" onClick={closeMenu}>Manage Events</Link>
            </>
          )}
          {user?.role === "admin" && (
            <>
              <Link to="/admin/dashboard" onClick={closeMenu}>Admin Dashboard</Link>
              <Link to="/users" onClick={closeMenu}>Users</Link>
              <Link to="/admin/audit" onClick={closeMenu}>Audit Trail</Link>
            </>
          )}
          {user?.role === "judge" && (
            <>
              <Link to="/judge/dashboard" onClick={closeMenu}>Judge Dashboard</Link>
              <span className="nav-identity">Judge: {user.name}</span>
            </>
          )}
          {user && <button className="signout-button" type="button" onClick={signOut}>Sign Out</button>}
        </nav>
      </header>

      <main className="container">
        <Routes>
          <Route path="/" element={<Home user={user} />} />
          <Route path="/events" element={<Events />} />
          <Route path="/events/:code" element={<EventDetails user={user} />} />
          <Route path="/results" element={<PublicResults />} />
          <Route path="/login" element={<SignIn setUser={setUser} />} />
          <Route path="/signin" element={<SignIn setUser={setUser} />} />
          <Route path="/register" element={<Register setUser={setUser} />} />
          <Route
            path="/participant/dashboard"
            element={<Protected roles={["participant"]} user={user}><ParticipantDashboard /></Protected>}
          />
          <Route
            path="/profile"
            element={<Protected roles={["participant"]} user={user}><MyProfile /></Protected>}
          />
          <Route
            path="/teams"
            element={<Protected roles={["participant"]} user={user}><Teams user={user} /></Protected>}
          />
          <Route
            path="/notifications"
            element={<Protected roles={["participant"]} user={user}><Notifications /></Protected>}
          />
          <Route
            path="/organizer/dashboard"
            element={<Protected roles={["organizer"]} user={user}><OrganizerDashboard /></Protected>}
          />
          <Route
            path="/organizer/events"
            element={<Protected roles={["organizer"]} user={user}><ManageEvents /></Protected>}
          />
          <Route
            path="/judge/dashboard"
            element={<Protected roles={["judge"]} user={user}><JudgeDashboard /></Protected>}
          />
          <Route
            path="/admin/dashboard"
            element={<Protected roles={["admin"]} user={user}><AdminDashboard /></Protected>}
          />
          <Route
            path="/users"
            element={<Protected roles={["admin"]} user={user}><Users /></Protected>}
          />
          <Route
            path="/admin/audit"
            element={<Protected roles={["admin"]} user={user}><AuditTrail /></Protected>}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function Home({ user }) {
  const [data, setData] = useState(null);
  const [judge, setJudge] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);

    api("/api/home")
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));

    if (user?.role === "judge") {
      api("/api/judge/identity")
        .then((result) => active && setJudge(result.judge))
        .catch((err) => active && setError(err.message));
    }

    return () => {
      active = false;
    };
  }, [user]);

  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">University Technology Festival</span>
          <h1>Home</h1>
        </div>
      </div>
      <Alert error={error} />
      {loading ? <Loading /> : data ? (
        <>
          {judge && (
            <div className="identity-banner">
              <strong>Judge Account Identity</strong>
              <span>{judge.name}</span>
              <span>{judge.email}</span>
              {judge.university && <span>{judge.university}</span>}
              <span className="role-chip">{judge.role}</span>
            </div>
          )}
          <div className="hero-card">
            <div>
              <span className="eyebrow light">Festival</span>
              <h2>{data.festival.title}</h2>
              <p>Festival dates: <strong>{formatFestivalDates(data.festival.firstDate)}</strong></p>
              <p>Festival clock: <strong>{formatDate(data.festival.festivalClock)}</strong></p>
            </div>
            <div className="hero-stats">
              <div><span>Published Events</span><strong>{data.publishedEventCount}</strong></div>
              <div><span>Profile ID</span><strong>{user?.id || "Visitor"}</strong></div>
            </div>
          </div>
          <div className="section-heading">
            <div>
              <span className="eyebrow">Upcoming deadlines</span>
              <h2>Next Three Registration Deadlines</h2>
            </div>
            <Link className="button secondary-button" to="/events">Browse Events</Link>
          </div>
          {data.upcomingDeadlines.length === 0 ? (
            <EmptyState text="No upcoming registration deadlines." />
          ) : (
            <div className="card-grid">
              {data.upcomingDeadlines.map((event) => (
                <Link className="event-card" key={event._id} to={`/events/${event.eventCode}`}>
                  <div className="event-card-top">
                    <span className="event-code">{event.eventCode}</span>
                    <span className="format-chip">{event.format}</span>
                  </div>
                  <h3>{event.title}</h3>
                  <p><span>Closing</span><strong>{formatDate(event.closingTime)}</strong></p>
                </Link>
              ))}
            </div>
          )}
          {!user && (
            <div className="home-actions">
              <Link className="button" to="/register">Register</Link>
              <Link className="button secondary-button" to="/login">Sign In</Link>
            </div>
          )}
        </>
      ) : <EmptyState text="Festival information is not available." />}
    </section>
  );
}

function Events() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [venues, setVenues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const search = params.get("search") || "";
  const format = params.get("format") || "";
  const state = params.get("state") || "";
  const day = params.get("day") || "";
  const venue = params.get("venue") || "";
  const sortBy = params.get("sortBy") || "";
  const order = params.get("order") || "asc";
  const page = params.get("page") || "1";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");

    const query = new URLSearchParams();
    if (search.trim()) query.set("search", search.trim());
    if (format) query.set("format", format);
    if (state) query.set("state", state);
    if (day) query.set("day", day);
    if (venue) query.set("venue", venue);
    if (sortBy) query.set("sortBy", sortBy);
    if (sortBy) query.set("order", order);
    if (page) query.set("page", page);

    api(`/api/events?${query}`)
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));

    return () => {
      active = false;
    };
  }, [search, format, state, day, venue, sortBy, order, page]);

  useEffect(() => {
    let active = true;
    api("/api/venues")
      .then((result) => active && setVenues(result.venues))
      .catch(() => active && setVenues([]));
    return () => {
      active = false;
    };
  }, []);

  function updateFilter(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    next.set("page", "1");
    setParams(next);
  }

  function clearFilters() {
    setParams({});
  }

  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Festival catalog</span>
          <h1>Events</h1>
        </div>
      </div>
      <Alert error={error} />
      <div className="filter-panel">
        <label>
          Search
          <input
            value={search}
            placeholder="Search by title"
            onChange={(event) => updateFilter("search", event.target.value)}
          />
        </label>
        <label>
          Format
          <select value={format} onChange={(event) => updateFilter("format", event.target.value)}>
            <option value="">All Formats</option>
            <option value="Workshop">Workshop</option>
            <option value="Competition">Competition</option>
          </select>
        </label>
        <label>
          State
          <select value={state} onChange={(event) => updateFilter("state", event.target.value)}>
            <option value="">All States</option>
            <option value="Open">Open</option>
            <option value="Closed">Closed</option>
            <option value="Upcoming">Upcoming</option>
          </select>
        </label>
        <label>
          Festival Day
          <select value={day} onChange={(event) => updateFilter("day", event.target.value)}>
            <option value="">All Days</option>
            <option value="1">Day 1</option>
            <option value="2">Day 2</option>
            <option value="3">Day 3</option>
          </select>
        </label>
        <label>
          Venue
          <select value={venue} onChange={(event) => updateFilter("venue", event.target.value)}>
            <option value="">All venues</option>
            {venues.map((item) => (
              <option value={item._id} key={item._id}>{item.code} — {item.name}</option>
            ))}
          </select>
        </label>
        <label>
          Sort
          <select value={sortBy} onChange={(event) => updateFilter("sortBy", event.target.value)}>
            <option value="">Default State Order</option>
            <option value="fee">Fee</option>
            <option value="closingTime">Closing Time</option>
          </select>
        </label>
        <label>
          Direction
          <select value={order} onChange={(event) => updateFilter("order", event.target.value)}>
            <option value="asc">Ascending</option>
            <option value="desc">Descending</option>
          </select>
        </label>
        <button className="button secondary-button filter-clear" type="button" onClick={clearFilters}>
          Clear Filters
        </button>
      </div>

      {loading ? <Loading /> : (
        <>
          {data && (
            <div className="result-summary">
              <strong>{data.totalResults}</strong>
              <span>matching event{data.totalResults === 1 ? "" : "s"}</span>
            </div>
          )}
          {!data || data.events.length === 0 ? (
            <EmptyState text="No events match the selected search and filters." />
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Title</th>
                    <th>Format</th>
                    <th>Festival Session</th>
                    <th>Fee</th>
                    <th>Closing Time</th>
                    <th>Vacancies</th>
                    <th>Queue</th>
                    <th>State</th>
                  </tr>
                </thead>
                <tbody>
                  {data.events.map((event) => (
                    <tr key={event._id}>
                      <td><Link className="table-code" to={`/events/${event.eventCode}`}>{event.eventCode}</Link></td>
                      <td><strong>{event.title}</strong></td>
                      <td><span className="format-chip">{event.format}</span></td>
                      <td>{event.schedule
                        ? `Day ${event.schedule.day} · ${event.schedule.venue?.name} · ${formatDate(event.schedule.startsAt)}`
                        : "Unscheduled"}</td>
                      <td>PKR {event.fee}</td>
                      <td>{formatDate(event.closingTime)}</td>
                      <td>{Math.max(0, event.capacity - event.occupancy)}</td>
                      <td>{event.queueSize}</td>
                      <td><span className={`state-chip state-${event.state.toLowerCase()}`}>{event.state}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data && data.totalPages > 1 && (
            <div className="pagination">
              <button
                className="button secondary-button"
                type="button"
                disabled={Number(page) <= 1}
                onClick={() => updateFilter("page", String(Number(page) - 1))}
              >
                Previous
              </button>
              <span>Page {data.currentPage} of {data.totalPages}</span>
              <button
                className="button"
                type="button"
                disabled={Number(page) >= data.totalPages}
                onClick={() => updateFilter("page", String(Number(page) + 1))}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function EventDetails({ user }) {
  const { code } = useParams();
  const [data, setData] = useState(null);
  const [registrationStatus, setRegistrationStatus] = useState(null);
  const [teams, setTeams] = useState([]);
  const [teamName, setTeamName] = useState("");
  const [teamId, setTeamId] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    api(`/api/events/code/${code}`)
      .then(async (result) => {
        if (!active) return;
        setData(result);
        if (user?.role === "participant") {
          const requests = [
            api(`/api/registrations/events/${result.event._id}/status`)
          ];
          if (result.event.format === "Competition") {
            requests.push(
              api(`/api/registrations/teams?eventId=${result.event._id}`)
            );
          }
          const [status, teamResult] = await Promise.all(requests);
          if (!active) return;
          setRegistrationStatus(status);
          setTeams(teamResult?.teams || []);
        }
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [code, user]);

  async function register() {
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api("/api/registrations", {
        method: "POST",
        body: JSON.stringify({
          eventId: data.event._id,
          ...(data.event.format === "Competition" ? { teamId } : {})
        })
      });
      setSuccess("Entry request submitted.");
      const [detail, status] = await Promise.all([
        api(`/api/events/code/${code}`),
        api(`/api/registrations/events/${data.event._id}/status`)
      ]);
      setData(detail);
      setRegistrationStatus(status);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function createTeamForEvent() {
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const result = await api("/api/registrations/teams", {
        method: "POST",
        body: JSON.stringify({
          eventId: data.event._id,
          name: teamName.trim()
        })
      });
      setTeams((current) => [result.team, ...current]);
      setTeamId(result.team._id);
      setTeamName("");
      setSuccess("Team created. Invite accepted participants from My Teams.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <section><h1>Event Details</h1><Loading /></section>;
  }

  if (!data) {
    return <section><h1>Event Details</h1><Alert error={error} /></section>;
  }

  const event = data.event;
  return (
    <section>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Event Details</span>
          <h1>{event.eventCode}</h1>
        </div>
        <Link className="button secondary-button" to="/events">Back to Events</Link>
      </div>
      <Alert error={error} success={success} />
      <div className="detail-layout">
        <article className="detail-card">
          <div className="detail-card-header">
            <div>
              <span className="event-code">{event.eventCode}</span>
              <h2>{event.title}</h2>
            </div>
            <span className={`state-chip state-${data.state.toLowerCase()}`}>{data.state}</span>
          </div>
          <p className="detail-description">{event.description}</p>
          {event.cancelledAt && (
            <div className="alert alert-error">
              Event cancelled: {event.cancellationReason || "No reason provided."}
            </div>
          )}
          <dl className="detail-grid">
            <div><dt>Format</dt><dd>{event.format}</dd></div>
            <div><dt>Capacity</dt><dd>{event.capacity}</dd></div>
            <div><dt>Festival Session</dt><dd>{event.schedule
              ? `Day ${event.schedule.day}, ${event.schedule.venue?.name} · ${formatDate(event.schedule.startsAt)}–${formatDate(event.schedule.endsAt)}`
              : "Unscheduled"}</dd></div>
            <div><dt>Entry Fee</dt><dd>PKR {event.fee}</dd></div>
            <div><dt>Opening Time</dt><dd>{formatDate(event.openingTime)}</dd></div>
            <div><dt>Closing Time</dt><dd>{formatDate(event.closingTime)}</dd></div>
            <div><dt>Organizer</dt><dd>{event.organizer?.name || "-"}</dd></div>
            <div><dt>Registration State</dt><dd>{data.state}</dd></div>
            <div><dt>Occupancy</dt><dd>{data.occupancy} / {event.capacity}</dd></div>
            <div><dt>Vacancies</dt><dd>{data.vacancies}</dd></div>
            <div><dt>Waiting Queue</dt><dd>{data.queueSize}</dd></div>
            {registrationStatus?.registration && (
              <div><dt>Your Entry</dt><dd>{registrationStatus.registration.status}</dd></div>
            )}
          </dl>
        </article>
        {user?.role === "participant" && data.state === "Open" && (
          <aside className="registration-card">
            <span className="eyebrow">Registration</span>
            {event.format === "Competition" && (
              <>
                <h2>Choose or form a team</h2>
                <label>
                  Team
                  <select value={teamId} onChange={(event) => setTeamId(event.target.value)}>
                    <option value="">Select an eligible team</option>
                    {teams.filter((team) => team.members.length >= 3 && team.members.length <= 5 && !team.locked).map((team) => (
                      <option value={team._id} key={team._id}>{team.name} ({team.members.length}/5)</option>
                    ))}
                  </select>
                </label>
                <button className="button secondary-button" type="button" onClick={createTeamForEvent} disabled={submitting || !teamName.trim()}>
                  Create Team
                </button>
                <label>
                  New team name
                  <input value={teamName} onChange={(event) => setTeamName(event.target.value)} />
                </label>
                <p><Link to="/teams">Manage rosters and invitations</Link></p>
              </>
            )}
            {event.format === "Workshop" && <h2>Register individually</h2>}
            <button
              className="button"
              type="button"
              onClick={register}
              disabled={submitting || (event.format === "Competition" && !teamId)}
            >
              {submitting ? "Registering..." : "Register"}
            </button>
          </aside>
        )}
      </div>
    </section>
  );
}

function SignIn({ setUser }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({ email: "", password: "" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await api("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({
          email: form.email.trim(),
          password: form.password
        })
      });
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      setUser(data.user);
      if (data.user.role === "participant") navigate("/participant/dashboard");
      else if (data.user.role === "organizer") navigate("/organizer/dashboard");
      else if (data.user.role === "admin") navigate("/admin/dashboard");
      else if (data.user.role === "judge") navigate("/judge/dashboard");
      else navigate("/");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-page">
      <div className="auth-page-heading">
        <h2>Sign In</h2>
        <FestivalClock />
      </div>
      <Link className="back-button" to="/">← Back</Link>
      <h1 className="auth-page-title">Sign In</h1>
      <div className="auth-card reference-auth-card">
        <Alert error={error} />
        <form onSubmit={submit}>
          <label>
            Email
            <input name="email" type="email" value={form.email} onChange={change} required autoComplete="email" />
          </label>
          <label>
            Password
            <input name="password" type="password" value={form.password} onChange={change} required autoComplete="current-password" />
          </label>
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? "Signing In..." : "Sign In"}
          </button>
        </form>
        <p className="auth-link">New participant? <Link to="/register">Register</Link></p>
      </div>
    </section>
  );
}

function Register({ setUser }) {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    university: "",
    academicDivision: "A"
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const data = await api("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          name: form.name.trim(),
          email: form.email.trim(),
          university: form.university.trim()
        })
      });
      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      setUser(data.user);
      navigate("/participant/dashboard");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-layout">
      <div className="auth-card wide-auth-card">
        <span className="eyebrow">Create participant account</span>
        <h1>Register</h1>
        <Alert error={error} />
        <form className="form-grid" onSubmit={submit}>
          <label>Name<input name="name" value={form.name} onChange={change} required /></label>
          <label>Email<input name="email" type="email" value={form.email} onChange={change} required /></label>
          <label>Password<input name="password" type="password" minLength="6" value={form.password} onChange={change} required /></label>
          <label>University<input name="university" value={form.university} onChange={change} required /></label>
          <label>
            Academic Division
            <select name="academicDivision" value={form.academicDivision} onChange={change}>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </label>
          <button className="button form-submit" type="submit" disabled={submitting}>
            {submitting ? "Registering..." : "Register"}
          </button>
        </form>
        <p className="auth-link">Already registered? <Link to="/login">Sign In</Link></p>
      </div>
    </section>
  );
}

function ParticipantDashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [registrations, setRegistrations] = useState(null);
  const [withdrawalReasons, setWithdrawalReasons] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [dashboardData, registrationData] = await Promise.all([
        api("/api/dashboard/participant"),
        api("/api/registrations/my-registrations")
      ]);
      setDashboard(dashboardData);
      setRegistrations(registrationData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function withdraw(entry) {
    const reason = withdrawalReasons[entry._id]?.trim();
    if (!reason) {
      setError("A withdrawal reason is required.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await api(`/api/registrations/${entry._id}/withdraw`, {
        method: "PUT",
        body: JSON.stringify({ reason })
      });
      setWithdrawalReasons({ ...withdrawalReasons, [entry._id]: "" });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const confirmedEntries =
    registrations?.registrations.filter((item) => item.status === "confirmed").length || 0;
  const remainingAllowance = Math.max(0, 4 - confirmedEntries);
  const allRegistrations = registrations?.registrations || [];
  const confirmedSessions = allRegistrations
    .filter((item) => item.status === "confirmed" && item.event?.schedule?.startsAt)
    .sort((left, right) =>
      new Date(left.event.schedule.startsAt) - new Date(right.event.schedule.startsAt)
    );
  const waitingEntries = allRegistrations.filter((item) => item.status === "waiting");
  const unscheduledEntries = allRegistrations.filter(
    (item) => item.status === "confirmed" && !item.event?.schedule?.startsAt
  );

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Participant area</span><h1>Participant Dashboard</h1></div>
      </div>
      <Alert error={error} />
      {loading ? <Loading /> : dashboard ? (
        <>
          <div className="dashboard-summary">
            <div className="summary-card">
              <span>Current Festival Time</span>
              <strong>{formatDate(dashboard.festivalClock)}</strong>
            </div>
            <div className="summary-card">
              <span>Participant</span>
              <strong>{dashboard.participant?.name}</strong>
            </div>
            <div className="summary-card">
              <span>Email</span>
              <strong>{dashboard.participant?.email}</strong>
            </div>
            <div className="summary-card">
              <span>University / Division</span>
              <strong>{dashboard.participant?.university} / {dashboard.participant?.academicDivision}</strong>
            </div>
            <div className="summary-card">
              <span>Registrations</span>
              <strong>{registrations?.count || 0}</strong>
            </div>
            <div className="summary-card">
              <span>Remaining confirmed-entry allowance</span>
              <strong>{remainingAllowance} / 4</strong>
            </div>
          </div>
          <div className="section-heading"><h2>Open Events</h2></div>
          {dashboard.openEvents.length === 0 ? (
            <EmptyState text="There are no open events at the current festival clock." />
          ) : (
            <div className="card-grid">
              {dashboard.openEvents.map((event) => (
                <Link className="event-card" key={event._id} to={`/events/${event.eventCode}`}>
                  <div className="event-card-top">
                    <span className="event-code">{event.eventCode}</span>
                    <span className="format-chip">{event.format}</span>
                  </div>
                  <h3>{event.title}</h3>
                  <p><span>Closing</span><strong>{formatDate(event.closingTime)}</strong></p>
                </Link>
              ))}
            </div>
          )}
          <div className="section-heading"><h2>Confirmed Sessions</h2></div>
          {confirmedSessions.length === 0 ? (
            <EmptyState text="No scheduled confirmed sessions." />
          ) : (
            <div className="card-grid">
              {confirmedSessions.map((item) => (
                <div className="event-card" key={item._id}>
                  <span className="event-code">{item.event.eventCode}</span>
                  <h3>{item.event.title}</h3>
                  <p><span>Session</span><strong>
                    Day {item.event.schedule.day} · {item.event.schedule.venue?.name} · {formatDate(item.event.schedule.startsAt)}
                  </strong></p>
                </div>
              ))}
            </div>
          )}
          <div className="section-heading"><h2>Waiting Commitments</h2></div>
          {waitingEntries.length === 0 ? (
            <EmptyState text="No waiting-list entries." />
          ) : (
            <div className="card-grid">
              {waitingEntries.map((item) => (
                <div className="event-card" key={item._id}>
                  <span className="event-code">{item.event?.eventCode}</span>
                  <h3>{item.event?.title}</h3>
                  <p><span>Status</span><strong>Waiting</strong></p>
                  {item.event?.schedule?.startsAt && (
                    <p><span>Session</span><strong>
                      Day {item.event.schedule.day} · {item.event.schedule.venue?.name} · {formatDate(item.event.schedule.startsAt)}
                    </strong></p>
                  )}
                </div>
              ))}
            </div>
          )}
          <div className="section-heading"><h2>Unscheduled Commitments</h2></div>
          {unscheduledEntries.length === 0 ? (
            <EmptyState text="No confirmed commitments are waiting for a schedule." />
          ) : (
            <div className="card-grid">
              {unscheduledEntries.map((item) => (
                <div className="event-card" key={item._id}>
                  <span className="event-code">{item.event?.eventCode}</span>
                  <h3>{item.event?.title}</h3>
                  <p><span>Status</span><strong>Confirmed · Unscheduled</strong></p>
                </div>
              ))}
            </div>
          )}
          <div className="section-heading"><h2>My Registrations</h2></div>
          {!registrations || registrations.registrations.length === 0 ? (
            <EmptyState text="No registrations yet." />
          ) : (
            <div className="card-grid">
              {registrations.registrations.map((item) => (
                <div className="event-card" key={item._id}>
                  <div className="event-card-top">
                    <span className="event-code">{item.event?.eventCode}</span>
                    <span className="format-chip">{item.registrationType}</span>
                  </div>
                  <h3>{item.event?.title}</h3>
                  {item.teamName && <p><span>Team</span><strong>{item.teamName}</strong></p>}
                  <p><span>Entry status</span><strong>{item.status || "confirmed"}</strong></p>
                  <p><span>Submitted</span><strong>{formatDate(item.submittedAt || item.createdAt)}</strong></p>
                  {item.confirmedAt && <p><span>Confirmed</span><strong>{formatDate(item.confirmedAt)}</strong></p>}
                  {["confirmed", "waiting"].includes(item.status) &&
                    new Date(dashboard.festivalClock) < new Date(item.event?.closingTime) &&
                    (item.registrationType === "Workshop" ||
                      String(item.captain?._id) === String(dashboard.participant?._id)) && (
                      <>
                      <label>
                        Withdrawal reason
                        <input
                          value={withdrawalReasons[item._id] || ""}
                          onChange={(event) => setWithdrawalReasons({ ...withdrawalReasons, [item._id]: event.target.value })}
                          placeholder="Required"
                        />
                      </label>
                      <button
                        className="button danger-button"
                        type="button"
                        disabled={submitting || !(withdrawalReasons[item._id] || "").trim()}
                        onClick={() => withdraw(item)}
                      >
                        Withdraw
                      </button>
                      </>
                    )}
                </div>
              ))}
            </div>
          )}
          <ParticipantFinance />
          <ParticipantCompetitionResults entries={registrations?.registrations || []} />
        </>
      ) : <EmptyState text="Participant dashboard is not available." />}
    </section>
  );
}

function MyProfile() {
  const [profile, setProfile] = useState(null);
  const [name, setName] = useState("");
  const [university, setUniversity] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    api("/api/users/profile")
      .then((data) => {
        if (!active) return;
        setProfile(data);
        setName(data.name);
        setUniversity(data.university);
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  async function save(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const data = await api("/api/users/profile", {
        method: "PUT",
        body: JSON.stringify({ name: name.trim(), university: university.trim() })
      });
      setProfile(data.user);
      setName(data.user.name);
      setUniversity(data.user.university);
      setSuccess("Save successful.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="narrow-page">
      <div className="page-heading"><div><span className="eyebrow">Participant account</span><h1>My Profile</h1></div></div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : profile ? (
        <form className="panel-form" onSubmit={save}>
          <div className="profile-facts">
            <div><span>Profile ID</span><strong>{profile._id}</strong></div>
            <div><span>Email</span><strong>{profile.email}</strong></div>
            <div><span>Academic Division</span><strong>{profile.academicDivision}</strong></div>
            <div><span>Account Role</span><strong>{profile.role}</strong></div>
          </div>
          <label>Name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label>University<input value={university} onChange={(event) => setUniversity(event.target.value)} required /></label>
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? "Saving..." : "Save"}
          </button>
        </form>
      ) : <EmptyState text="Profile is not available." />}
    </section>
  );
}

function Teams({ user }) {
  const [teams, setTeams] = useState([]);
  const [invitations, setInvitations] = useState({ received: [], sent: [] });
  const [inviteEmails, setInviteEmails] = useState({});
  const [transferTo, setTransferTo] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [teamData, invitationData] = await Promise.all([
        api("/api/registrations/teams"),
        api("/api/registrations/invitations")
      ]);
      setTeams(teamData.teams);
      setInvitations(invitationData);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function runAction(action, successMessage) {
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await action();
      await load();
      setSuccess(successMessage);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Participant area</span><h1>My Teams</h1></div>
      </div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : (
        <>
          <div className="section-heading"><h2>Competition Teams</h2></div>
          {teams.length === 0 ? <EmptyState text="You are not in any competition teams." /> : (
            <div className="card-grid">
              {teams.map((team) => {
                const isCaptain = String(team.captain?._id) === String(user.id);
                const otherMembers = team.members.filter(
                  (member) => String(member._id) !== String(team.captain?._id)
                );
                return (
                  <article className="event-card" key={team._id}>
                    <div className="event-card-top">
                      <span className="event-code">{team.event?.eventCode}</span>
                      <span className="format-chip">{team.registrationStatus || "Forming"}</span>
                    </div>
                    <h3>{team.name}</h3>
                    <p><span>Competition</span><Link to={`/events/${team.event?.eventCode}`}>{team.event?.title}</Link></p>
                    <p><span>Captain</span><strong>{team.captain?.name}</strong></p>
                    <p><span>Accepted roster</span><strong>{team.members.map((member) => `${member.name} (${member.academicDivision || "-"})`).join(", ")}</strong></p>
                    <p><span>Roster status</span><strong>{team.locked ? "Locked by active entry" : "Unlocked"}</strong></p>
                    {isCaptain && !team.locked && (
                      <>
                        <label>
                          Invite participant by email
                          <input
                            type="email"
                            value={inviteEmails[team._id] || ""}
                            onChange={(event) => setInviteEmails({ ...inviteEmails, [team._id]: event.target.value })}
                          />
                        </label>
                        <button
                          className="button"
                          type="button"
                          disabled={submitting || !(inviteEmails[team._id] || "").trim()}
                          onClick={() => runAction(async () => {
                            await api(`/api/registrations/teams/${team._id}/invitations`, {
                              method: "POST",
                              body: JSON.stringify({ email: inviteEmails[team._id].trim() })
                            });
                            setInviteEmails({ ...inviteEmails, [team._id]: "" });
                          }, "Invitation sent.")}
                        >
                          Invite Member
                        </button>
                        {otherMembers.length > 0 && (
                          <div className="form-actions">
                            <label>
                              Transfer captaincy to
                              <select value={transferTo[team._id] || ""} onChange={(event) => setTransferTo({ ...transferTo, [team._id]: event.target.value })}>
                                <option value="">Choose accepted member</option>
                                {otherMembers.map((member) => <option value={member._id} key={member._id}>{member.name}</option>)}
                              </select>
                            </label>
                            <button
                              className="button secondary-button"
                              type="button"
                              disabled={submitting || !transferTo[team._id]}
                              onClick={() => runAction(() => api(`/api/registrations/teams/${team._id}/transfer`, {
                                method: "PUT",
                                body: JSON.stringify({ memberId: transferTo[team._id] })
                              }), "Team captaincy transferred.")}
                            >
                              Transfer Leadership
                            </button>
                          </div>
                        )}
                      </>
                    )}
                    {!isCaptain && !team.locked && (
                      <button
                        className="button danger-button"
                        type="button"
                        disabled={submitting}
                        onClick={() => runAction(() => api(`/api/registrations/teams/${team._id}/leave`, { method: "PUT", body: "{}" }), "You left the team.")}
                      >
                        Leave Team
                      </button>
                    )}
                    {team.outstandingInvitations.length > 0 && (
                      <div>
                        <h4>Outstanding invitations</h4>
                        {team.outstandingInvitations.map((invitation) => (
                          <p key={invitation._id}>
                            {invitation.recipient?.email} — pending
                            {isCaptain && !team.locked && (
                              <button
                                className="button secondary-button"
                                type="button"
                                disabled={submitting}
                                onClick={() => runAction(() => api(`/api/registrations/invitations/${invitation._id}/revoke`, { method: "PUT", body: "{}" }), "Invitation revoked.")}
                              >
                                Revoke
                              </button>
                            )}
                          </p>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          <div className="section-heading"><h2>Invitations Received</h2></div>
          {invitations.received.filter((invitation) => invitation.status === "pending").length === 0 ? (
            <EmptyState text="No outstanding invitations received." />
          ) : invitations.received.filter((invitation) => invitation.status === "pending").map((invitation) => (
            <div className="event-card" key={invitation._id}>
              <p>{invitation.event?.eventCode} — {invitation.team?.name} — from {invitation.sender?.name}</p>
              <div className="card-actions">
                <button className="button" type="button" disabled={submitting} onClick={() => runAction(() => api(`/api/registrations/invitations/${invitation._id}/accept`, { method: "PUT", body: "{}" }), "Invitation accepted.")}>Accept</button>
                <button className="button secondary-button" type="button" disabled={submitting} onClick={() => runAction(() => api(`/api/registrations/invitations/${invitation._id}/decline`, { method: "PUT", body: "{}" }), "Invitation declined.")}>Decline</button>
              </div>
            </div>
          ))}

          <div className="section-heading"><h2>Invitations Sent</h2></div>
          {invitations.sent.length === 0 ? <EmptyState text="No invitations sent." /> : (
            <div className="card-grid">
              {invitations.sent.map((invitation) => (
                <div className="event-card" key={invitation._id}>
                  <p>{invitation.event?.eventCode} — {invitation.team?.name}</p>
                  <p><span>Recipient</span><strong>{invitation.recipient?.email}</strong></p>
                  <p><span>Outcome</span><strong>{invitation.status}</strong></p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function Notifications() {
  const [data, setData] = useState({ notifications: [], unreadCount: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      setData(await api("/api/registrations/notifications"));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function markRead(notificationId) {
    try {
      await api(`/api/registrations/notifications/${notificationId}/read`, {
        method: "PUT",
        body: "{}"
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function markAllRead() {
    try {
      await api("/api/registrations/notifications/read-all", {
        method: "PUT",
        body: "{}"
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Participant area</span><h1>Notifications</h1></div>
        <button className="button secondary-button" type="button" onClick={markAllRead} disabled={loading || data.unreadCount === 0}>Mark All Read</button>
      </div>
      <Alert error={error} />
      {loading ? <Loading /> : (
        <>
          <p>Unread: <strong>{data.unreadCount}</strong></p>
          {data.notifications.length === 0 ? <EmptyState text="No notifications yet." /> : (
            <div className="card-grid">
              {data.notifications.map((notification) => (
                <article className="event-card" key={notification._id}>
                  <p>{notification.message}</p>
                  <p><span>Received</span><strong>{formatDate(notification.createdAt)}</strong></p>
                  {notification.event?.eventCode && <Link to={`/events/${notification.event.eventCode}`}>View event</Link>}
                  {!notification.readAt && (
                    <button className="button secondary-button" type="button" onClick={() => markRead(notification._id)}>Mark Read</button>
                  )}
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ParticipantFinance() {
  const [statements, setStatements] = useState([]);
  const [references, setReferences] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api("/api/finance/statements");
      setStatements(result.statements);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function submitPayment(statement) {
    const reference = references[statement.invoice._id]?.trim();
    if (!reference) {
      setError("Enter a payment reference.");
      return;
    }
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/finance/entries/${statement.entry._id}/payments`, {
        method: "POST",
        body: JSON.stringify({
          amount: statement.invoice.outstandingBalance,
          reference
        })
      });
      setSuccess("Payment submitted for admin review.");
      setReferences({ ...references, [statement.invoice._id]: "" });
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="section-heading"><h2>Invoices and Statements</h2></div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : statements.length === 0 ? (
        <EmptyState text="No invoices are available for your entries." />
      ) : (
        <div className="card-grid">
          {statements.map((statement) => {
            const { invoice, entry } = statement;
            return (
              <article className="event-card" key={invoice._id}>
                <span className="event-code">{statement.entry?.event?.eventCode}</span>
                <h3>{statement.entry?.event?.title}</h3>
                <p><span>Original fee</span><strong>PKR {invoice.originalFee}</strong></p>
                <p><span>Discount</span><strong>PKR {invoice.discountAmount}</strong></p>
                <p><span>Final charge</span><strong>PKR {invoice.amountDue}</strong></p>
                <p><span>Verified</span><strong>PKR {invoice.verifiedAmount}</strong></p>
                <p><span>Outstanding</span><strong>PKR {invoice.outstandingBalance}</strong></p>
                <p><span>Refund entitlement / paid / due</span><strong>
                  PKR {invoice.refundEntitlement} / {invoice.refundsPaid} / {statement.refundStillDue}
                </strong></p>
                {entry?.status === "confirmed" && invoice.outstandingBalance > 0 && (
                  <>
                    <label>
                      Simulated payment reference
                      <input
                        value={references[invoice._id] || ""}
                        onChange={(event) => setReferences({
                          ...references,
                          [invoice._id]: event.target.value
                        })}
                        required
                      />
                    </label>
                    <button
                      className="button"
                      type="button"
                      disabled={submitting || !(references[invoice._id] || "").trim()}
                      onClick={() => submitPayment(statement)}
                    >
                      Submit PKR {invoice.outstandingBalance}
                    </button>
                  </>
                )}
                {statement.payments.map((payment) => (
                  <p key={payment._id}>
                    <span>Payment · {payment.reference}</span>
                    <strong>{payment.status} · PKR {payment.amount}</strong>
                  </p>
                ))}
                {statement.refunds.map((refund) => (
                  <p key={refund._id}>
                    <span>Refund · {refund.transactionId}</span>
                    <strong>PKR {refund.amount}</strong>
                  </p>
                ))}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ParticipantCompetitionResults({ entries }) {
  const [statuses, setStatuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    const competitions = [...new Map(
      entries
        .filter((entry) => entry.registrationType === "Competition" && entry.event?._id)
        .map((entry) => [String(entry.event._id), entry.event])
    ).values()];
    if (competitions.length === 0) {
      setStatuses([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const results = await Promise.all(competitions.map(async (event) => {
        try {
          return await api(`/api/competitions/${event._id}/my-status`);
        } catch (err) {
          return { event, error: err.message };
        }
      }));
      setStatuses(results);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [entries]);

  return (
    <div>
      <div className="section-heading"><h2>Competition Eligibility and Results</h2></div>
      <Alert error={error} />
      {loading ? <Loading /> : statuses.length === 0 ? (
        <EmptyState text="No competition results to display." />
      ) : (
        <div className="card-grid">
          {statuses.map((status) => status.error ? (
            <article className="event-card" key={status.event?._id}>
              <p>{status.event?.title}</p>
              <p>{status.error}</p>
            </article>
          ) : (
            <ParticipantCompetitionStatus
              key={status.entryId}
              status={status}
              onUpdated={load}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ParticipantCompetitionStatus({ status, onUpdated }) {
  const [criterion, setCriterion] = useState("design");
  const [grounds, setGrounds] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submitAppeal(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/competitions/${status.event._id}/appeals`, {
        method: "POST",
        body: JSON.stringify({ criterion, grounds })
      });
      setSuccess("Appeal submitted.");
      setGrounds("");
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article className="event-card">
      <span className="event-code">{status.event.eventCode}</span>
      <h3>{status.event.title}</h3>
      <p><span>Team</span><strong>{status.teamName || "Competition entry"}</strong></p>
      {status.eligibility ? (
        <p><span>Eligibility</span><strong>{status.eligibility.eligible ? "Qualified" : status.eligibility.reasons.join(" ")}</strong></p>
      ) : <p><span>Eligibility</span><strong>Attendance is not finalized yet.</strong></p>}
      {status.result ? (
        <>
          <p><span>Published rank</span><strong>#{status.result.rank} · Version {status.result.version}</strong></p>
          <p><span>Displayed score</span><strong>{status.result.total}</strong></p>
          <p><span>Design / Execution / Impact</span><strong>
            {status.result.scores.design} / {status.result.scores.execution} / {status.result.scores.impact}
          </strong></p>
          <Link to="/results">Browse published results</Link>
        </>
      ) : <p><span>Results</span><strong>Not published.</strong></p>}
      {status.appeal && (
        <>
          <p><span>Appeal</span><strong>{status.appeal.status}</strong></p>
          {status.appeal.decisions?.at(-1)?.reason && (
            <p><span>Decision reason</span><strong>{status.appeal.decisions.at(-1).reason}</strong></p>
          )}
        </>
      )}
      <Alert error={error} success={success} />
      {status.isCaptain && status.result && !status.appeal && status.appealOpen && (
        <form className="form-grid" onSubmit={submitAppeal}>
          <label>
            Appeal criterion
            <select value={criterion} onChange={(event) => setCriterion(event.target.value)}>
              <option value="design">Design</option>
              <option value="execution">Execution</option>
              <option value="impact">Impact</option>
            </select>
          </label>
          <label>
            Written grounds
            <textarea value={grounds} onChange={(event) => setGrounds(event.target.value)} required />
          </label>
          <button className="button" type="submit" disabled={submitting}>
            {submitting ? "Submitting..." : "Submit Appeal"}
          </button>
        </form>
      )}
      {status.isCaptain && status.result && !status.appeal && !status.appealOpen && (
        <p><span>Appeal window</span><strong>
          Closed {status.appealWindowEndsAt ? formatDate(status.appealWindowEndsAt) : ""}
        </strong></p>
      )}
    </article>
  );
}

function OrganizerDashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("/api/dashboard/organizer")
      .then((result) => active && setData(result))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, []);

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Organizer area</span><h1>Organizer Dashboard</h1></div>
      </div>
      <Alert error={error} />
      {loading ? <Loading /> : data ? (
        <>
          <div className="dashboard-summary">
            <div className="summary-card"><span>Current Festival Time</span><strong>{formatDate(data.festivalClock)}</strong></div>
            <div className="summary-card"><span>Organizer</span><strong>{data.organizer.name}</strong></div>
          </div>
          <div className="section-heading"><h2>Owned Event Counts</h2></div>
          <div className="count-grid">
            {Object.entries(data.counts).map(([key, value]) => (
              <div className="count-card" key={key}>
                <span>{key === "total" ? "Total" : key}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <OrganizerAttendance />
          <OrganizerCompetitionResults />
        </>
      ) : <EmptyState text="Organizer dashboard is not available." />}
    </section>
  );
}

function OrganizerAttendance() {
  const [events, setEvents] = useState([]);
  const [festivalClock, setFestivalClock] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([api("/api/events/my-events"), api("/api/home")])
      .then(([eventData, home]) => {
        if (!active) return;
        const clock = home.festival.festivalClock;
        setEvents(eventData.events.filter((event) =>
          event.isPublished &&
          !event.cancelledAt &&
          event.schedule?.venue &&
          new Date(clock) >= new Date(event.closingTime)
        ));
        setFestivalClock(clock);
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  return (
    <div>
      <div className="section-heading"><h2>Attendance Management</h2></div>
      <Alert error={error} />
      {loading ? <Loading /> : events.length === 0 ? (
        <EmptyState text="No scheduled events have closed registration yet." />
      ) : (
        <div className="card-grid">
          {events.map((event) => (
            <AttendanceEditor key={event._id} event={event} festivalClock={festivalClock} />
          ))}
        </div>
      )}
    </div>
  );
}

function AttendanceEditor({ event, festivalClock }) {
  const [attendance, setAttendance] = useState(undefined);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const registrationClosed = festivalClock && new Date(festivalClock) >= new Date(event.closingTime);

  async function load() {
    setError("");
    try {
      const result = await api(`/api/events/${event._id}/attendance`);
      setAttendance(result.attendance);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, [event._id]);

  async function open() {
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/events/${event._id}/attendance`, { method: "POST", body: "{}" });
      setSuccess("Attendance opened and roster fixed.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function setDecision(entryId, memberId, present) {
    setAttendance((current) => ({
      ...current,
      entries: current.entries.map((entry) => String(entry.entry) === String(entryId)
        ? {
            ...entry,
            members: entry.members.map((member) =>
              String(member.user?._id || member.user) === String(memberId)
                ? { ...member, present }
                : member
            )
          }
        : entry)
    }));
  }

  async function save(finalize) {
    const decisions = attendance.entries.flatMap((entry) =>
      entry.members
        .filter((member) => member.present !== null)
        .map((member) => ({
          entryId: entry.entry,
          memberId: member.user?._id || member.user,
          present: member.present
        }))
    );
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/events/${event._id}/attendance`, {
        method: "PUT",
        body: JSON.stringify({ decisions, finalize })
      });
      setSuccess(finalize ? "Attendance finalized and locked." : "Attendance decisions saved.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article className="event-card">
      <span className="event-code">{event.eventCode}</span>
      <h3>{event.title}</h3>
      <p><span>Registration closes</span><strong>{formatDate(event.closingTime)}</strong></p>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : !attendance ? (
        <button
          className="button"
          type="button"
          disabled={submitting || !registrationClosed || !event.schedule?.venue}
          onClick={open}
        >
          Open Attendance
        </button>
      ) : (
        <>
          <p><span>Session</span><strong>
            Day {attendance.scheduleSnapshot.day} · {attendance.scheduleSnapshot.venueName} · {formatDate(attendance.scheduleSnapshot.startsAt)}
          </strong></p>
          <p><span>Status</span><strong>{attendance.finalizedAt ? "Final" : "In progress"}</strong></p>
          {attendance.entries.map((entry) => (
            <div className="attendance-entry" key={entry.entry}>
              <strong>{entry.teamName || "Workshop entry"}</strong>
              {entry.members.map((member) => {
                const memberId = member.user?._id || member.user;
                return (
                  <label key={memberId}>
                    {member.user?.name || member.user?.email || String(memberId)}
                    <select
                      disabled={Boolean(attendance.finalizedAt)}
                      value={member.present === null ? "" : member.present ? "present" : "absent"}
                      onChange={(change) => setDecision(
                        entry.entry,
                        memberId,
                        change.target.value === ""
                          ? null
                          : change.target.value === "present"
                      )}
                    >
                      <option value="">Choose</option>
                      <option value="present">Present</option>
                      <option value="absent">Absent</option>
                    </select>
                  </label>
                );
              })}
            </div>
          ))}
          {!attendance.finalizedAt && (
            <div className="card-actions">
              <button className="button secondary-button" type="button" disabled={submitting} onClick={() => save(false)}>Save Attendance</button>
              <button className="button" type="button" disabled={submitting} onClick={() => save(true)}>Finalize Attendance</button>
            </div>
          )}
        </>
      )}
    </article>
  );
}

function OrganizerCompetitionResults() {
  const [events, setEvents] = useState([]);
  const [published, setPublished] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api("/api/events/my-events");
      const competitions = result.events.filter((event) =>
        event.format === "Competition" && event.isPublished && !event.cancelledAt
      );
      const versions = await Promise.all(competitions.map(async (event) => {
        const data = await api(`/api/competitions/${event._id}/results/versions`);
        return [event._id, data.versions];
      }));
      setEvents(competitions);
      setPublished(Object.fromEntries(versions));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function publish(event) {
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      const result = await api(`/api/competitions/${event._id}/publish`, {
        method: "POST",
        body: "{}"
      });
      setSuccess(`Results published as version ${result.ranking.version}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="section-heading"><h2>Competition Results</h2></div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : events.length === 0 ? (
        <EmptyState text="No published competitions are available." />
      ) : (
        <div className="card-grid">
          {events.map((event) => {
            const versions = published[event._id] || [];
            return (
              <article className="event-card" key={event._id}>
                <span className="event-code">{event.eventCode}</span>
                <h3>{event.title}</h3>
                {versions.length ? (
                  <>
                    <p><span>Latest version</span><strong>{versions[0].version}</strong></p>
                    <Link to="/results">Browse published results</Link>
                  </>
                ) : (
                  <button className="button" type="button" disabled={submitting} onClick={() => publish(event)}>
                    Publish Results
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function JudgeDashboard() {
  const [competitions, setCompetitions] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadAssignments() {
    setError("");
    try {
      const result = await api("/api/competitions/judge/assignments");
      setCompetitions(result.competitions);
      setSelectedId((current) =>
        result.competitions.some((event) => String(event._id) === String(current))
          ? current
          : result.competitions[0]?._id || ""
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadAssignments(); }, []);

  useEffect(() => {
    if (!selectedId) {
      setWorkspace(null);
      return;
    }
    let active = true;
    setLoading(true);
    api(`/api/competitions/${selectedId}/judging`)
      .then((result) => active && setWorkspace(result))
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [selectedId]);

  async function refreshWorkspace() {
    await loadAssignments();
    if (!selectedId) return;
    try {
      setWorkspace(await api(`/api/competitions/${selectedId}/judging`));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Judge area</span><h1>Judge Dashboard</h1></div>
      </div>
      <Alert error={error} />
      {loading && competitions.length === 0 ? <Loading /> : competitions.length === 0 ? (
        <EmptyState text="No competitions are assigned to your judge account." />
      ) : (
        <>
          <label>
            Assigned competition
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
              {competitions.map((event) => (
                <option value={event._id} key={event._id}>{event.eventCode} · {event.title}</option>
              ))}
            </select>
          </label>
          {loading ? <Loading /> : workspace && (
            <>
              <article className="event-card">
                <h2>{workspace.event.title}</h2>
                <p><span>Session</span><strong>
                  Day {workspace.event.schedule.day} · {workspace.event.schedule.venue?.name || "Venue"} · {formatDate(workspace.event.schedule.startsAt)}
                </strong></p>
                <p><span>Attendance</span><strong>{workspace.attendanceFinalized ? "Finalized" : "Not finalized"}</strong></p>
              </article>
              {!workspace.attendanceFinalized ? (
                <EmptyState text="Evaluation opens after attendance is finalized." />
              ) : workspace.resultsPublished ? (
                <EmptyState text="Results are published; evaluation edits are locked." />
              ) : workspace.eligibleTeams.length === 0 ? (
                <EmptyState text="No teams have qualified for scoring." />
              ) : (
                <div className="card-grid">
                  {workspace.eligibleTeams.map((team) => (
                    <JudgeEvaluationForm
                      key={team.entryId}
                      eventId={selectedId}
                      team={team}
                      onUpdated={refreshWorkspace}
                    />
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function JudgeEvaluationForm({ eventId, team, onUpdated }) {
  const lastSubmission = team.ownEvaluation?.submissions?.at(-1);
  const source = team.ownEvaluation?.draft || lastSubmission || {};
  const [scores, setScores] = useState({
    design: source.design ?? "",
    execution: source.execution ?? "",
    impact: source.impact ?? ""
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  function updateScore(criterion, value) {
    setScores((current) => ({ ...current, [criterion]: value }));
  }

  async function submit(isDraft) {
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const normalized = Object.fromEntries(
        Object.entries(scores)
          .filter(([, value]) => value !== "")
          .map(([criterion, value]) => [criterion, Number(value)])
      );
      await api(`/api/competitions/${eventId}/entries/${team.entryId}/${isDraft ? "draft" : "submission"}`, {
        method: "PUT",
        body: JSON.stringify(isDraft
          ? { scores: normalized }
          : { scores: normalized, requestId: crypto.randomUUID() })
      });
      setSuccess(isDraft ? "Private draft saved." : "Evaluation submitted.");
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <article className="event-card">
      <h3>{team.teamName}</h3>
      <p><span>Roster submitted</span><strong>{formatDate(team.submittedAt)}</strong></p>
      {lastSubmission && (
        <p><span>Your submitted versions</span><strong>{team.ownEvaluation.submissions.length}</strong></p>
      )}
      <Alert error={error} success={success} />
      <div className="form-grid">
        {["design", "execution", "impact"].map((criterion) => (
          <label key={criterion}>
            {criterion[0].toUpperCase() + criterion.slice(1)} (0–100)
            <input
              type="number"
              min="0"
              max="100"
              step="1"
              value={scores[criterion]}
              onChange={(event) => updateScore(criterion, event.target.value)}
            />
          </label>
        ))}
      </div>
      <div className="card-actions">
        <button className="button secondary-button" type="button" disabled={submitting} onClick={() => submit(true)}>Save Draft</button>
        <button className="button" type="button" disabled={submitting} onClick={() => submit(false)}>Submit Scores</button>
      </div>
    </article>
  );
}

function PublicResults() {
  const [events, setEvents] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [versions, setVersions] = useState([]);
  const [selectedVersion, setSelectedVersion] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api("/api/events")
      .then((data) => {
        if (!active) return;
        const competitions = data.events.filter((event) =>
          event.format === "Competition" && event.isPublished && !event.cancelledAt
        );
        setEvents(competitions);
        setSelectedId(competitions[0]?._id || "");
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setVersions([]);
      setResult(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    api(`/api/competitions/${selectedId}/results/versions`)
      .then(async (versionData) => {
        if (!active) return;
        setVersions(versionData.versions);
        const latestVersion = versionData.versions[0];
        if (!latestVersion) {
          setSelectedVersion("");
          setResult(null);
          return;
        }
        const resultData = await api(`/api/competitions/${selectedId}/results?version=${latestVersion.version}`);
        if (!active) return;
        setSelectedVersion(String(resultData.version));
        setResult(resultData);
      })
      .catch((err) => {
        if (!active) return;
        setVersions([]);
        setResult(null);
        setError(err.message);
      })
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [selectedId]);

  async function loadVersion(version) {
    setSelectedVersion(version);
    setLoading(true);
    setError("");
    try {
      setResult(await api(`/api/competitions/${selectedId}/results?version=${version}`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <div className="page-heading"><div><span className="eyebrow">Public results</span><h1>Competition Rankings</h1></div></div>
      <Alert error={error} />
      {loading && events.length === 0 ? <Loading /> : events.length === 0 ? (
        <EmptyState text="No published competitions are available." />
      ) : (
        <>
          <div className="form-grid">
            <label>
              Competition
              <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
                {events.map((event) => <option value={event._id} key={event._id}>{event.eventCode} · {event.title}</option>)}
              </select>
            </label>
            {versions.length > 0 && (
              <label>
                Ranking version
                <select value={selectedVersion} onChange={(event) => loadVersion(event.target.value)}>
                  {versions.map((version) => (
                    <option value={version.version} key={version.version}>Version {version.version} · {formatDate(version.publishedAt)}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {loading ? <Loading /> : result ? (
            <>
              <p>{result.event.eventCode} · Version {result.version} · Published {formatDate(result.publishedAt)}</p>
              {result.rankings.length === 0 ? <EmptyState text="No rankings have been published." /> : (
                <div className="event-card">
                  <div className="table-wrap">
                    <table>
                      <thead><tr><th>Rank</th><th>Team</th><th>Design</th><th>Execution</th><th>Impact</th><th>Total</th></tr></thead>
                      <tbody>
                        {result.rankings.map((row) => (
                          <tr key={row.entryId}>
                            <td>{row.rank}</td><td>{row.teamName}</td>
                            <td>{row.scores.design.toFixed(2)}</td>
                            <td>{row.scores.execution.toFixed(2)}</td>
                            <td>{row.scores.impact.toFixed(2)}</td>
                            <td>{row.total.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          ) : !loading && <EmptyState text="Results have not been published for this competition." />}
        </>
      )}
    </section>
  );
}

function ScheduleEditor({ event, onSaved, onClose }) {
  const [venues, setVenues] = useState([]);
  const [judges, setJudges] = useState([]);
  const [form, setForm] = useState({
    day: event.schedule?.day || 1,
    venueId: event.schedule?.venue?._id || event.schedule?.venue || "",
    startsAt: toPakistanInput(event.schedule?.startsAt),
    endsAt: toPakistanInput(event.schedule?.endsAt),
    judgeIds: (event.schedule?.judges || []).map((judge) => String(judge._id || judge))
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    let active = true;
    const requests = [api("/api/venues")];
    if (event.format === "Competition") requests.push(api("/api/judge/list"));
    Promise.all(requests)
      .then(([venueResult, judgeResult]) => {
        if (!active) return;
        setVenues(venueResult.venues);
        setJudges(judgeResult?.judges || []);
      })
      .catch((err) => active && setError(err.message))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [event.format]);

  async function save(eventSubmit) {
    eventSubmit.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const result = await api(`/api/events/${event._id}/schedule`, {
        method: "PUT",
        body: JSON.stringify({
          day: Number(form.day),
          venueId: form.venueId,
          startsAt: `${form.startsAt}:00+05:00`,
          endsAt: `${form.endsAt}:00+05:00`,
          judgeIds: form.judgeIds,
          expectedVersion: event.scheduleVersion || 0
        })
      });
      setSuccess(`Schedule saved (version ${result.scheduleVersion}).`);
      await onSaved();
    } catch (err) {
      const details = (err.conflicts || []).map((conflict) =>
        `${conflict.type} conflict: ${conflict.eventCode}, day ${conflict.day}, ${formatDate(conflict.startsAt)}`
      );
      setError([err.message, ...details].join(" "));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="form-panel">
      <div className="section-heading">
        <h2>{event.schedule?.venue ? "Move" : "Schedule"} {event.eventCode}</h2>
        <button className="button secondary-button" type="button" onClick={onClose}>Close</button>
      </div>
      <Alert error={error} success={success} />
      {!event.isPublished ? (
        <EmptyState text="Publish this event before assigning its festival session." />
      ) : loading ? <Loading /> : (
        <form className="form-grid" onSubmit={save}>
          <label>
            Festival day
            <select value={form.day} onChange={(change) => setForm({ ...form, day: change.target.value })}>
              <option value="1">Day 1</option>
              <option value="2">Day 2</option>
              <option value="3">Day 3</option>
            </select>
          </label>
          <label>
            Venue
            <select value={form.venueId} onChange={(change) => setForm({ ...form, venueId: change.target.value })} required>
              <option value="">Select a venue</option>
              {venues.map((venue) => (
                <option value={venue._id} key={venue._id}>
                  {venue.code} — {venue.name} ({venue.seatCapacity} seats)
                </option>
              ))}
            </select>
          </label>
          <label>Starts at (PKT)<input type="datetime-local" value={form.startsAt} onChange={(change) => setForm({ ...form, startsAt: change.target.value })} required /></label>
          <label>Ends at (PKT)<input type="datetime-local" value={form.endsAt} onChange={(change) => setForm({ ...form, endsAt: change.target.value })} required /></label>
          {event.format === "Competition" && (
            <label>
              Assign exactly three judges
              <select
                multiple
                value={form.judgeIds}
                onChange={(change) => setForm({
                  ...form,
                  judgeIds: Array.from(change.target.selectedOptions, (option) => option.value)
                })}
                required
              >
                {judges.map((judge) => (
                  <option value={judge._id} key={judge._id}>{judge.name} ({judge.email})</option>
                ))}
              </select>
            </label>
          )}
          <button className="button form-submit" type="submit" disabled={submitting || !event.isPublished}>
            {submitting ? "Saving..." : "Save Schedule"}
          </button>
        </form>
      )}
    </div>
  );
}

function ManageEvents() {
  const emptyForm = {
    eventCode: "",
    title: "",
    description: "",
    format: "Workshop",
    capacity: 1,
    fee: 0,
    openingTime: "",
    closingTime: ""
  };
  const [events, setEvents] = useState([]);
  const [festivalClock, setFestivalClock] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [claims, setClaims] = useState(null);
  const [schedulingEvent, setSchedulingEvent] = useState(null);
  const [withdrawalReasons, setWithdrawalReasons] = useState({});
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load(query = "") {
    setLoading(true);
    setError("");
    try {
      const [eventData, dashboardData] = await Promise.all([
        api(`/api/events/my-events${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ""}`),
        api("/api/dashboard/organizer")
      ]);
      setEvents(eventData.events);
      setFestivalClock(dashboardData.festivalClock);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function createEvent(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api("/api/events", {
        method: "POST",
        body: JSON.stringify({
          ...form,
          eventCode: form.eventCode.trim().toUpperCase(),
          title: form.title.trim(),
          description: form.description.trim(),
          capacity: Number(form.capacity),
          fee: Number(form.fee),
          openingTime: `${form.openingTime}:00+05:00`,
          closingTime: `${form.closingTime}:00+05:00`
        })
      });
      setForm(emptyForm);
      setSuccess("Event created successfully.");
      await load(search);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function beginEdit(event) {
    setEditing(event);
    setSuccess("");
    setError("");
    setForm({
      eventCode: event.eventCode,
      title: event.title,
      description: event.description,
      format: event.format,
      capacity: event.capacity,
      fee: event.fee,
      openingTime: toPakistanInput(event.openingTime),
      closingTime: toPakistanInput(event.closingTime)
    });
  }

  async function saveEvent(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const isOpenAfterOpening =
        editing.isPublished &&
        festivalClock &&
        new Date(festivalClock) >= new Date(editing.openingTime);

      const body = isOpenAfterOpening
        ? { title: form.title.trim(), description: form.description.trim() }
        : {
            title: form.title.trim(),
            description: form.description.trim(),
            format: form.format,
            capacity: Number(form.capacity),
            fee: Number(form.fee),
            openingTime: `${form.openingTime}:00+05:00`,
            closingTime: `${form.closingTime}:00+05:00`
          };

      await api(`/api/events/${editing._id}`, {
        method: "PUT",
        body: JSON.stringify(body)
      });
      setEditing(null);
      setForm(emptyForm);
      setSuccess("Save successful.");
      await load(search);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function publishEvent(event) {
    if (!window.confirm(`Publish ${event.eventCode}?`)) return;
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/events/${event._id}/publish`, {
        method: "PUT",
        body: "{}"
      });
      setSuccess("Publish successful.");
      await load(search);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function unpublishEvent(event) {
    if (!window.confirm(`Unpublish ${event.eventCode}?`)) return;
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/events/${event._id}/unpublish`, {
        method: "PUT",
        body: "{}"
      });
      setSuccess("Unpublish successful.");
      await load(search);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function inspectRegistrations(event) {
    setError("");
    setSuccess("");
    try {
      const result = await api(
        `/api/registrations/organizer/events/${event._id}/claims`
      );
      setClaims(result);
    } catch (err) {
      setError(err.message);
    }
  }

  async function withdrawOwnedEntry(entry) {
    const reason = withdrawalReasons[entry._id]?.trim();
    if (!reason) {
      setError("A withdrawal reason is required.");
      return;
    }
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/registrations/${entry._id}/withdraw`, {
        method: "PUT",
        body: JSON.stringify({ reason })
      });
      const refreshed = await api(
        `/api/registrations/organizer/events/${claims.event._id}/claims`
      );
      setClaims(refreshed);
      setSuccess("Entry withdrawn.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const publishedAndOpened =
    editing &&
    editing.isPublished &&
    festivalClock &&
    new Date(festivalClock) >= new Date(editing.openingTime);

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Organizer area</span><h1>Manage Events</h1></div>
      </div>
      <Alert error={error} success={success} />
      <div className="search-row">
        <label>
          Search owned events
          <input
            value={search}
            placeholder="Title or event code"
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && load(search)}
          />
        </label>
        <button className="button secondary-button" type="button" onClick={() => load(search)}>Search</button>
      </div>
      {loading ? <Loading /> : (
        <>
          {events.length === 0 ? (
            <EmptyState text="No owned events match this search." />
          ) : (
            <div className="card-grid">
              {events.map((event) => (
                <div className="event-card" key={event._id}>
                  <div className="event-card-top">
                    <span className="event-code">{event.eventCode}</span>
                    <span className={`state-chip state-${event.state.toLowerCase()}`}>{event.state}</span>
                  </div>
                  <h3>{event.title}</h3>
                  <p><span>Format</span><strong>{event.format}</strong></p>
                  <p><span>Closing</span><strong>{formatDate(event.closingTime)}</strong></p>
                  {event.cancelledAt ? (
                    <p><span>Cancellation</span><strong>{event.cancellationReason}</strong></p>
                  ) : (
                    <div className="card-actions">
                      <button className="button secondary-button" type="button" onClick={() => beginEdit(event)}>Edit</button>
                      {event.isPublished ? (
                        <button className="button danger-button" type="button" disabled={submitting} onClick={() => unpublishEvent(event)}>Unpublish</button>
                      ) : (
                        <button className="button" type="button" disabled={submitting} onClick={() => publishEvent(event)}>Publish</button>
                      )}
                    </div>
                  )}
                  <button className="button secondary-button" type="button" onClick={() => inspectRegistrations(event)}>
                    Inspect Registrations
                  </button>
                  {!event.cancelledAt && !event.attendanceOpenedAt && (
                    <button className="button secondary-button" type="button" onClick={() => setSchedulingEvent(event)}>
                      {event.schedule?.venue ? "Move Session" : "Assign Session"}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {editing ? (
        <div className="form-panel">
          <div className="section-heading">
            <h2>Edit {editing.eventCode}</h2>
            {publishedAndOpened && <span className="restriction-note">Only title and description can be changed after opening.</span>}
          </div>
          <form className="form-grid" onSubmit={saveEvent}>
            <label>Title<input name="title" value={form.title} onChange={change} required /></label>
            <label>Description<textarea name="description" value={form.description} onChange={change} required /></label>
            {!publishedAndOpened && (
              <>
                <label>Event Code<input value={form.eventCode} disabled /></label>
                <label>Format<select name="format" value={form.format} onChange={change}><option>Workshop</option><option>Competition</option></select></label>
                <label>Capacity<input name="capacity" type="number" min="1" max="22" value={form.capacity} onChange={change} required /></label>
                <label>Fee<input name="fee" type="number" min="0" max="5000" value={form.fee} onChange={change} required /></label>
                <label>Opening Time<input name="openingTime" type="datetime-local" value={form.openingTime} onChange={change} required /></label>
                <label>Closing Time<input name="closingTime" type="datetime-local" value={form.closingTime} onChange={change} required /></label>
              </>
            )}
            <div className="form-actions">
              <button className="button" type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save"}</button>
              <button className="button secondary-button" type="button" onClick={() => { setEditing(null); setForm(emptyForm); }}>Cancel</button>
            </div>
          </form>
        </div>
      ) : (
        <div className="form-panel">
          <div className="section-heading"><h2>Create Event</h2></div>
          <form className="form-grid" onSubmit={createEvent}>
            <label>Event Code<input name="eventCode" value={form.eventCode} onChange={change} pattern="[A-Za-z0-9]+" required /></label>
            <label>Title<input name="title" value={form.title} onChange={change} required /></label>
            <label>Description<textarea name="description" value={form.description} onChange={change} required /></label>
            <label>Format<select name="format" value={form.format} onChange={change}><option>Workshop</option><option>Competition</option></select></label>
            <label>Capacity<input name="capacity" type="number" min="1" max="22" value={form.capacity} onChange={change} required /></label>
            <label>Fee<input name="fee" type="number" min="0" max="5000" value={form.fee} onChange={change} required /></label>
            <label>Opening Time<input name="openingTime" type="datetime-local" value={form.openingTime} onChange={change} required /></label>
            <label>Closing Time<input name="closingTime" type="datetime-local" value={form.closingTime} onChange={change} required /></label>
            <button className="button form-submit" type="submit" disabled={submitting}>{submitting ? "Creating..." : "Create Event"}</button>
          </form>
        </div>
      )}
      {claims && (
        <div className="form-panel">
          <div className="section-heading">
            <h2>{claims.event.eventCode} — Registration Claims</h2>
            <button className="button secondary-button" type="button" onClick={() => setClaims(null)}>Close</button>
          </div>
          <div className="dashboard-summary">
            <div className="summary-card"><span>Capacity</span><strong>{claims.capacity}</strong></div>
            <div className="summary-card"><span>Occupancy</span><strong>{claims.occupancy}</strong></div>
            <div className="summary-card"><span>Vacancies</span><strong>{claims.vacancies}</strong></div>
            <div className="summary-card"><span>Queue Size</span><strong>{claims.queueSize}</strong></div>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Entry</th><th>Status</th><th>Priority Division</th><th>Captain / Entrant</th><th>Roster</th><th>Blocking Members</th><th>Owner actions</th></tr></thead>
              <tbody>
                {claims.entries.map((entry) => (
                  <tr key={entry._id}>
                    <td>{entry._id}</td>
                    <td>{entry.status}</td>
                    <td>{entry.divisionAtSubmission}</td>
                    <td>{entry.captain?.name || entry.members?.[0]?.user?.name || "-"}</td>
                    <td>{entry.members?.map((member) => member.user?.name).filter(Boolean).join(", ") || "-"}</td>
                    <td>{claims.claims.find((claim) => claim._id === entry._id)?.blockedMembers.map((member) => `${member.user.name} (${member.confirmedEntries}/4)`).join(", ") || "-"}</td>
                    <td>
                      {["confirmed", "waiting"].includes(entry.status) &&
                        claims.festivalClock &&
                        new Date(claims.festivalClock) < new Date(claims.event.closingTime) && (
                          <>
                            <input
                              aria-label={`Withdrawal reason for ${entry._id}`}
                              value={withdrawalReasons[entry._id] || ""}
                              onChange={(event) => setWithdrawalReasons({ ...withdrawalReasons, [entry._id]: event.target.value })}
                              placeholder="Reason"
                            />
                            <button
                              className="button danger-button"
                              type="button"
                              disabled={submitting || !(withdrawalReasons[entry._id] || "").trim()}
                              onClick={() => withdrawOwnedEntry(entry)}
                            >
                              Withdraw Entry
                            </button>
                          </>
                        )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {schedulingEvent && (
        <ScheduleEditor
          event={schedulingEvent}
          onClose={() => setSchedulingEvent(null)}
          onSaved={async () => {
            await load(search);
            setSchedulingEvent(null);
          }}
        />
      )}
    </section>
  );
}

function AdminDashboard() {
  const [data, setData] = useState(null);
  const [festival, setFestival] = useState({ title: "", firstDate: "", festivalClock: "" });
  const [clock, setClock] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api("/api/dashboard/admin");
      setData(result);
      if (result.festival) {
        setFestival({
          title: result.festival.title || "",
          firstDate: toPakistanInput(result.festival.firstDate).slice(0, 10),
          festivalClock: toPakistanInput(result.festival.festivalClock)
        });
        setClock(toPakistanInput(result.festival.festivalClock));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function configure(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api("/api/festival/configure", {
        method: "POST",
        body: JSON.stringify({
          title: festival.title.trim(),
          firstDate: `${festival.firstDate}T00:00:00+05:00`,
          festivalClock: `${festival.festivalClock}:00+05:00`
        })
      });
      setSuccess("Festival configured successfully.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAdvanceClock(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api("/api/festival/advance-clock", {
        method: "PUT",
        body: JSON.stringify({ newTime: `${clock}:00+05:00` })
      });
      setSuccess("Advance Clock successful.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div className="page-heading">
        <div><span className="eyebrow">Administration</span><h1>Admin Dashboard</h1></div>
      </div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : data ? (
        <>
          {data.festival?.isConfigured && (
            <div className="dashboard-summary">
              <div className="summary-card"><span>Festival</span><strong>{data.festival.title}</strong></div>
              <div className="summary-card"><span>Festival Dates</span><strong>{formatFestivalDates(data.festival.firstDate)}</strong></div>
              <div className="summary-card"><span>Stored Festival Time</span><strong>{formatDate(data.festival.festivalClock)}</strong></div>
              <div className="summary-card"><span>Festival Dates Locked</span><strong>{data.festival.datesLocked ? "Yes" : "No"}</strong></div>
            </div>
          )}
          <div className="section-heading"><h2>Account Totals</h2></div>
          <div className="count-grid">
            {Object.entries(data.userCounts).map(([key, value]) => (
              <div className="count-card" key={key}><span>{key}</span><strong>{value}</strong></div>
            ))}
          </div>
          <div className="section-heading"><h2>Festival-wide Event Totals</h2></div>
          <div className="count-grid">
            {Object.entries(data.eventCounts).map(([key, value]) => (
              <div className="count-card" key={key}><span>{key}</span><strong>{value}</strong></div>
            ))}
          </div>
          <AdminEventManagement onUpdated={load} />
          <AdminVenues />
          <AdminFinance />
          <AdminAppeals />
        </>
      ) : <EmptyState text="Admin dashboard is not available." />}
      <div className="admin-panels">
        <div className="form-panel">
          <div className="section-heading"><h2>Configure Festival</h2></div>
          <form onSubmit={configure}>
            <label>Title<input value={festival.title} onChange={(event) => setFestival({ ...festival, title: event.target.value })} required /></label>
            <label>First Date<input type="date" value={festival.firstDate} onChange={(event) => setFestival({ ...festival, firstDate: event.target.value })} required /></label>
            <label>Festival Clock<input type="datetime-local" value={festival.festivalClock} onChange={(event) => setFestival({ ...festival, festivalClock: event.target.value })} required /></label>
            <button className="button" type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save"}</button>
          </form>
        </div>
        <div className="form-panel">
          <div className="section-heading"><h2>Advance Clock</h2></div>
          <form onSubmit={handleAdvanceClock}>
            <label>New Festival Time<input type="datetime-local" value={clock} onChange={(event) => setClock(event.target.value)} required /></label>
            <button className="button" type="submit" disabled={submitting}>{submitting ? "Advancing..." : "Advance Clock"}</button>
          </form>
        </div>
      </div>
    </section>
  );
}

function AdminEventManagement({ onUpdated }) {
  const [events, setEvents] = useState([]);
  const [festivalClock, setFestivalClock] = useState(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [eventData, dashboardData] = await Promise.all([
        api("/api/events/admin/all"),
        api("/api/dashboard/admin")
      ]);
      setEvents(eventData.events);
      setFestivalClock(dashboardData.festival?.festivalClock || null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function runAction(event, action) {
    if (!window.confirm(`${action} ${event.eventCode}?`)) return;
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/events/${event._id}/${action.toLowerCase()}`, {
        method: "PUT",
        body: "{}"
      });
      setSuccess(`${action} successful.`);
      await load();
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelPublishedEvent(event) {
    const reason = window.prompt(`Why are you cancelling ${event.eventCode}?`)?.trim();
    if (!reason) return;
    if (!window.confirm(`Cancel ${event.eventCode}? This cannot be undone.`)) return;
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/events/${event._id}/cancel`, {
        method: "PUT",
        body: JSON.stringify({ reason })
      });
      setSuccess("Event cancelled.");
      await load();
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  function beginEdit(event) {
    setEditing(event);
    setForm({
      title: event.title,
      description: event.description,
      format: event.format,
      capacity: event.capacity,
      fee: event.fee,
      openingTime: toPakistanInput(event.openingTime),
      closingTime: toPakistanInput(event.closingTime)
    });
    setError("");
    setSuccess("");
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      const opened =
        editing.isPublished &&
        festivalClock &&
        new Date(festivalClock) >= new Date(editing.openingTime);
      const body = opened
        ? { title: form.title.trim(), description: form.description.trim() }
        : {
            title: form.title.trim(),
            description: form.description.trim(),
            format: form.format,
            capacity: Number(form.capacity),
            fee: Number(form.fee),
            openingTime: `${form.openingTime}:00+05:00`,
            closingTime: `${form.closingTime}:00+05:00`
          };

      await api(`/api/events/${editing._id}`, {
        method: "PUT",
        body: JSON.stringify(body)
      });
      setEditing(null);
      setForm(null);
      setSuccess("Save successful.");
      await load();
      await onUpdated();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const visibleEvents = events.filter((event) => {
    const query = search.trim().toLowerCase();
    return !query ||
      event.title.toLowerCase().includes(query) ||
      event.eventCode.toLowerCase().includes(query);
  });

  return (
    <div className="admin-events-panel">
      <div className="section-heading"><h2>Manage All Events</h2></div>
      <Alert error={error} success={success} />
      <div className="search-row">
        <label>Search all events<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Title or event code" /></label>
      </div>
      {loading ? <Loading /> : visibleEvents.length === 0 ? <EmptyState text="No events match this search." /> : (
        <div className="card-grid">
          {visibleEvents.map((event) => (
            <div className="event-card" key={event._id}>
              <div className="event-card-top">
                <span className="event-code">{event.eventCode}</span>
                <span className={`state-chip state-${event.state.toLowerCase()}`}>{event.state}</span>
              </div>
              <h3>{event.title}</h3>
              <p><span>Organizer</span><strong>{event.organizer?.name || "Unknown"}</strong></p>
              <p><span>Format</span><strong>{event.format}</strong></p>
              <p><span>Closing</span><strong>{formatDate(event.closingTime)}</strong></p>
              {event.cancelledAt ? (
                <p><span>Cancellation</span><strong>{event.cancellationReason}</strong></p>
              ) : (
                <>
                  <div className="card-actions">
                    <button className="button secondary-button" type="button" onClick={() => beginEdit(event)}>Edit</button>
                    {event.isPublished ? (
                      <button className="button danger-button" type="button" disabled={submitting} onClick={() => runAction(event, "Unpublish")}>Unpublish</button>
                    ) : (
                      <button className="button" type="button" disabled={submitting} onClick={() => runAction(event, "Publish")}>Publish</button>
                    )}
                  </div>
                  {event.isPublished && (
                    <button className="button danger-button" type="button" disabled={submitting} onClick={() => cancelPublishedEvent(event)}>
                      Cancel Event
                    </button>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {editing && form && (
        <div className="form-panel">
          <div className="section-heading"><h3>Edit {editing.eventCode}</h3></div>
          <form className="form-grid" onSubmit={save}>
            <label>Title<input value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} required /></label>
            <label>Description<textarea value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} required /></label>
            {!(editing.isPublished && festivalClock && new Date(festivalClock) >= new Date(editing.openingTime)) && (
              <>
                <label>Format<select value={form.format} onChange={(event) => setForm({ ...form, format: event.target.value })}><option>Workshop</option><option>Competition</option></select></label>
                <label>Capacity<input type="number" min="1" max="22" value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} required /></label>
                <label>Fee<input type="number" min="0" max="5000" value={form.fee} onChange={(event) => setForm({ ...form, fee: event.target.value })} required /></label>
                <label>Opening Time<input type="datetime-local" value={form.openingTime} onChange={(event) => setForm({ ...form, openingTime: event.target.value })} required /></label>
                <label>Closing Time<input type="datetime-local" value={form.closingTime} onChange={(event) => setForm({ ...form, closingTime: event.target.value })} required /></label>
              </>
            )}
            <div className="form-actions">
              <button className="button" type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save"}</button>
              <button className="button secondary-button" type="button" onClick={() => { setEditing(null); setForm(null); }}>Cancel</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function AdminVenues() {
  const emptyForm = { code: "", name: "", seatCapacity: 1 };
  const [venues, setVenues] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api("/api/venues");
      setVenues(result.venues);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function edit(venue) {
    setEditingId(venue._id);
    setForm({
      code: venue.code,
      name: venue.name,
      seatCapacity: venue.seatCapacity
    });
  }

  async function save(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(editingId ? `/api/venues/${editingId}` : "/api/venues", {
        method: editingId ? "PUT" : "POST",
        body: JSON.stringify({
          ...form,
          code: form.code.trim(),
          name: form.name.trim(),
          seatCapacity: Number(form.seatCapacity)
        })
      });
      setForm(emptyForm);
      setEditingId(null);
      setSuccess(editingId ? "Venue updated." : "Venue created.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function remove(venue) {
    if (!window.confirm(`Delete venue ${venue.code}?`)) return;
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/venues/${venue._id}`, { method: "DELETE" });
      setSuccess("Venue deleted.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="admin-events-panel">
      <div className="section-heading"><h2>Manage Venues</h2></div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : venues.length === 0 ? (
        <EmptyState text="No venues have been configured." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Code</th><th>Name</th><th>Seats</th><th>Actions</th></tr></thead>
            <tbody>
              {venues.map((venue) => (
                <tr key={venue._id}>
                  <td>{venue.code}</td>
                  <td>{venue.name}</td>
                  <td>{venue.seatCapacity}</td>
                  <td>
                    <button className="button secondary-button" type="button" onClick={() => edit(venue)}>Edit</button>
                    <button className="button danger-button" type="button" disabled={submitting} onClick={() => remove(venue)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="form-panel">
        <div className="section-heading"><h3>{editingId ? "Edit Venue" : "Add Venue"}</h3></div>
        <form className="form-grid" onSubmit={save}>
          <label>Venue code<input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} required /></label>
          <label>Venue name<input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
          <label>Seat capacity<input type="number" min="1" step="1" value={form.seatCapacity} onChange={(event) => setForm({ ...form, seatCapacity: event.target.value })} required /></label>
          <div className="form-actions">
            <button className="button" type="submit" disabled={submitting}>{submitting ? "Saving..." : "Save Venue"}</button>
            {editingId && <button className="button secondary-button" type="button" onClick={() => { setEditingId(null); setForm(emptyForm); }}>Cancel</button>}
          </div>
        </form>
      </div>
    </div>
  );
}

function AdminAppeals() {
  const [appeals, setAppeals] = useState([]);
  const [decisions, setDecisions] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const result = await api("/api/competitions/appeals/pending");
      setAppeals(result.appeals);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function decide(appeal) {
    const form = decisions[appeal._id] || {};
    if (!form.reason?.trim()) {
      setError("A written decision reason is required.");
      return;
    }
    if (!appeal.currentRankingVersion) {
      setError("A current ranking is required before deciding this appeal.");
      return;
    }
    if (Number(form.reviewedVersion) !== appeal.currentRankingVersion) {
      setError("Review the current ranking version before deciding this appeal.");
      return;
    }
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await api(`/api/competitions/appeals/${appeal._id}/decision`, {
        method: "PUT",
        body: JSON.stringify({
          decision: form.decision || "rejected",
          reason: form.reason.trim(),
          certifiedScore: form.certifiedScore === "" ? undefined : Number(form.certifiedScore),
          reviewedVersion: Number(form.reviewedVersion)
        })
      });
      setSuccess("Appeal decision saved.");
      await load();
    } catch (err) {
      setError(err.message);
      await load();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="section-heading"><h2>Competition Appeals</h2></div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : appeals.length === 0 ? (
        <EmptyState text="No pending competition appeals." />
      ) : (
        <div className="card-grid">
          {appeals.map((appeal) => {
            const form = decisions[appeal._id] || {
              decision: "rejected",
              reason: "",
              certifiedScore: "",
              reviewedVersion: ""
            };
            const currentScore = appeal.currentTeam?.unrounded?.[appeal.criterion];
            return (
              <article className="event-card" key={appeal._id}>
                <span className="event-code">{appeal.event.eventCode}</span>
                <h3>{appeal.event.title} · {appeal.entry?.teamName || "Team"}</h3>
                <p><span>Captain</span><strong>{appeal.captain?.name}</strong></p>
                <p><span>Appealed criterion</span><strong>{appeal.criterion}</strong></p>
                <p><span>Grounds</span><strong>{appeal.grounds}</strong></p>
                <p><span>Current rank / score</span><strong>
                  #{appeal.currentTeam?.rank ?? "-"} / {currentScore ?? "-"} (ranking version {appeal.currentRankingVersion ?? "-"})
                </strong></p>
                <label>
                  <input
                    type="checkbox"
                    checked={Number(form.reviewedVersion) === appeal.currentRankingVersion && Boolean(appeal.currentRankingVersion)}
                    onChange={(event) => setDecisions({
                      ...decisions,
                      [appeal._id]: {
                        ...form,
                        reviewedVersion: event.target.checked
                          ? appeal.currentRankingVersion
                          : ""
                      }
                    })}
                  />
                  I reviewed the current ranking version
                </label>
                <label>
                  Decision
                  <select
                    value={form.decision}
                    onChange={(event) => setDecisions({
                      ...decisions,
                      [appeal._id]: { ...form, decision: event.target.value }
                    })}
                  >
                    <option value="rejected">Reject</option>
                    <option value="accepted">Accept</option>
                  </select>
                </label>
                {form.decision === "accepted" && (
                  <label>
                    Certified whole score (different from current average)
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="1"
                      value={form.certifiedScore}
                      onChange={(event) => setDecisions({
                        ...decisions,
                        [appeal._id]: { ...form, certifiedScore: event.target.value }
                      })}
                    />
                  </label>
                )}
                <label>
                  Written decision reason
                  <textarea
                    value={form.reason}
                    onChange={(event) => setDecisions({
                      ...decisions,
                      [appeal._id]: { ...form, reason: event.target.value }
                    })}
                    required
                  />
                </label>
                <button className="button" type="button" disabled={submitting} onClick={() => decide(appeal)}>
                  Save Decision
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function AdminFinance() {
  const [payments, setPayments] = useState([]);
  const [events, setEvents] = useState([]);
  const [reasons, setReasons] = useState({});
  const [entryId, setEntryId] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [history, setHistory] = useState(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [transactionId, setTransactionId] = useState("");
  const [reportEventId, setReportEventId] = useState("");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      const [paymentResult, eventResult] = await Promise.all([
        api("/api/finance/admin/payments/pending"),
        api("/api/events/admin/all")
      ]);
      setPayments(paymentResult.payments);
      setEvents(eventResult.events);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  async function decide(payment, decision) {
    const reason = reasons[payment._id]?.trim() || "";
    if (decision === "reject" && !reason) {
      setError("Enter a reason before rejecting a payment.");
      return;
    }
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/finance/admin/payments/${payment._id}/decision`, {
        method: "PUT",
        body: JSON.stringify({ decision, reason })
      });
      setSuccess(`Payment ${decision === "verify" ? "verified" : "rejected"}.`);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function findHistory(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (!entryId.trim() && !paymentReference.trim()) {
      setError("Enter an entry ID or payment reference.");
      return;
    }
    try {
      const params = new URLSearchParams(
        entryId.trim()
          ? { entryId: entryId.trim() }
          : { reference: paymentReference.trim() }
      );
      const result = await api(`/api/finance/admin/history?${params}`);
      setHistory(result);
      if (!entryId.trim() && result.invoices[0]?.entry) {
        setEntryId(String(result.invoices[0].entry));
      }
    } catch (err) {
      setError(err.message);
      setHistory(null);
    }
  }

  async function payRefund(event) {
    event.preventDefault();
    if (!history?.invoices?.[0]) {
      setError("Load a valid entry statement first.");
      return;
    }
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api(`/api/finance/admin/entries/${encodeURIComponent(entryId.trim())}/refunds`, {
        method: "POST",
        body: JSON.stringify({
          amount: Number(refundAmount),
          transactionId: transactionId.trim()
        })
      });
      setSuccess("Refund installment recorded.");
      setRefundAmount("");
      setTransactionId("");
      await findHistory(new Event("submit"));
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function loadReport(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const selectedEvent = events.find((item) => String(item._id) === reportEventId);
    if (!selectedEvent?.organizer?._id) {
      setError("Select an event with an assigned organizer.");
      return;
    }
    try {
      const params = new URLSearchParams({
        eventId: selectedEvent._id,
        organizerId: selectedEvent.organizer._id
      });
      setReport(await api(`/api/finance/admin/report?${params}`));
    } catch (err) {
      setError(err.message);
      setReport(null);
    }
  }

  const invoice = history?.invoices?.[0];
  const refundDue = invoice
    ? Math.max(0, invoice.refundEntitlement - invoice.refundsPaid)
    : 0;

  return (
    <div className="admin-events-panel">
      <div className="section-heading"><h2>Payments, Refunds and Reports</h2></div>
      <Alert error={error} success={success} />
      {loading ? <Loading /> : (
        <div className="form-panel">
          <h3>Pending payment submissions</h3>
          {payments.length === 0 ? <EmptyState text="No payments are awaiting review." /> : (
            <div className="card-grid">
              {payments.map((payment) => (
                <article className="event-card" key={payment._id}>
                  <span className="event-code">{payment.entry?.event?.eventCode}</span>
                  <h4>{payment.entry?.event?.title}</h4>
                  <p><span>Entrant / captain</span><strong>{payment.entry?.captain?.name || payment.submittedBy?.name}</strong></p>
                  <p><span>Reference</span><strong>{payment.reference}</strong></p>
                  <p><span>Amount</span><strong>PKR {payment.amount}</strong></p>
                  <label>
                    Rejection reason (required to reject)
                    <input
                      value={reasons[payment._id] || ""}
                      onChange={(event) => setReasons({ ...reasons, [payment._id]: event.target.value })}
                    />
                  </label>
                  <div className="card-actions">
                    <button className="button" type="button" disabled={submitting} onClick={() => decide(payment, "verify")}>Verify</button>
                    <button className="button danger-button" type="button" disabled={submitting || !(reasons[payment._id] || "").trim()} onClick={() => decide(payment, "reject")}>Reject</button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="form-panel">
        <h3>Refund installments and entry history</h3>
        <form className="form-grid" onSubmit={findHistory}>
          <label>Entry ID<input value={entryId} onChange={(event) => setEntryId(event.target.value)} /></label>
          <label>Payment reference<input value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} /></label>
          <button className="button" type="submit">Find statement</button>
        </form>
        {invoice && (
          <>
            <p>
              Refund due: PKR {refundDue} · Paid: PKR {invoice.refundsPaid} · Entitlement: PKR {invoice.refundEntitlement}
            </p>
            <form className="form-grid" onSubmit={payRefund}>
              <label>Installment amount<input type="number" min="1" max={refundDue} value={refundAmount} onChange={(event) => setRefundAmount(event.target.value)} required /></label>
              <label>Unique transaction ID<input value={transactionId} onChange={(event) => setTransactionId(event.target.value)} required /></label>
              <button className="button" type="submit" disabled={submitting || refundDue === 0}>Record refund</button>
            </form>
            <div className="table-wrap">
              <table>
                <thead><tr><th>Payment reference</th><th>Status</th><th>Prior state</th><th>Amount</th><th>Rejection reason</th></tr></thead>
                <tbody>{history.payments.map((payment) => (
                  <tr key={payment._id}>
                    <td>{payment.reference}</td>
                    <td>{payment.status}</td>
                    <td>{payment.statusBeforeCancellation || "-"}</td>
                    <td>PKR {payment.amount}</td>
                    <td>{payment.rejectionReason || "-"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </>
        )}
      </div>
      <div className="form-panel">
        <h3>Organizer and event report</h3>
        <form className="form-grid" onSubmit={loadReport}>
          <label>
            Event
            <select value={reportEventId} onChange={(event) => setReportEventId(event.target.value)} required>
              <option value="">Select an event</option>
              {events.map((item) => (
                <option value={item._id} key={item._id}>
                  {item.eventCode} — {item.title} ({item.organizer?.name || "No organizer"})
                </option>
              ))}
            </select>
          </label>
          <button className="button" type="submit">Generate report</button>
        </form>
        {report && (
          <div className="dashboard-summary">
            {Object.entries(report.entries).map(([status, count]) => (
              <div className="summary-card" key={status}><span>{status}</span><strong>{count}</strong></div>
            ))}
            <div className="summary-card"><span>Verified receipts</span><strong>PKR {report.verifiedReceipts}</strong></div>
            <div className="summary-card"><span>Refunds paid</span><strong>PKR {report.refundsPaid}</strong></div>
            <div className="summary-card"><span>Refunds outstanding</span><strong>PKR {report.refundsOutstanding}</strong></div>
            <div className="summary-card"><span>Net retained</span><strong>PKR {report.netCashRetained}</strong></div>
          </div>
        )}
      </div>
    </div>
  );
}

function AuditTrail() {
  const [events, setEvents] = useState([]);
  const [filters, setFilters] = useState({ eventId: "", action: "", actorRole: "" });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api("/api/events/admin/all")
      .then((result) => setEvents(result.events || []))
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ page: String(page) });
    if (filters.eventId) params.set("eventId", filters.eventId);
    if (filters.action) params.set("action", filters.action);
    if (filters.actorRole) params.set("actorRole", filters.actorRole);
    api(`/api/audit?${params}`)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, page]);

  function updateFilter(name, value) {
    setFilters({ ...filters, [name]: value });
    setPage(1);
  }

  return (
    <section>
      <h1>Audit Trail</h1>
      <p>Allocations, payments, cancellations and rulings, with the actor, festival time and values before and after.</p>
      <Alert error={error} />
      <div className="filters">
        <label>
          Event
          <select value={filters.eventId} onChange={(event) => updateFilter("eventId", event.target.value)}>
            <option value="">All events</option>
            {events.map((event) => (
              <option key={event._id} value={event._id}>{event.eventCode} - {event.title}</option>
            ))}
          </select>
        </label>
        <label>
          Action
          <select value={filters.action} onChange={(event) => updateFilter("action", event.target.value)}>
            <option value="">All actions</option>
            {(data?.availableActions || []).map((action) => (
              <option key={action} value={action}>{action}</option>
            ))}
          </select>
        </label>
        <label>
          Actor
          <select value={filters.actorRole} onChange={(event) => updateFilter("actorRole", event.target.value)}>
            <option value="">Everyone</option>
            <option value="system">System</option>
            <option value="admin">Admin</option>
            <option value="organizer">Organizer</option>
            <option value="judge">Judge</option>
            <option value="participant">Participant</option>
          </select>
        </label>
        <button type="button" onClick={() => { setFilters({ eventId: "", action: "", actorRole: "" }); setPage(1); }}>
          Clear Filters
        </button>
      </div>

      {loading ? <Loading /> : (
        <>
          <p>{data?.total ?? 0} records</p>
          {data?.entries.length === 0 && <p>No audit records match these filters.</p>}
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Festival time</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>Actor</th>
                  <th>Before</th>
                  <th>After</th>
                </tr>
              </thead>
              <tbody>
                {(data?.entries || []).map((entry) => (
                  <tr key={entry.id}>
                    <td>{formatDate(entry.festivalAt)}</td>
                    <td>{entry.action}</td>
                    <td>{entry.entityType}</td>
                    <td>{entry.actor.name}{entry.actor.role !== "system" ? ` (${entry.actor.role})` : ""}</td>
                    <td><pre className="audit-json">{JSON.stringify(entry.before, null, 1) ?? "-"}</pre></td>
                    <td><pre className="audit-json">{JSON.stringify(entry.after, null, 1) ?? "-"}</pre></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="pagination">
            <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <span>Page {data?.page || 1} of {data?.totalPages || 1}</span>
            <button type="button" disabled={page >= (data?.totalPages || 1)} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </>
      )}
    </section>
  );
}

function Users() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "organizer" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function load(query = search, selectedRole = role) {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set("search", query.trim());
      if (selectedRole) params.set("role", selectedRole);
      const data = await api(`/api/users${params.toString() ? `?${params}` : ""}`);
      setUsers(data.users);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load("", "");
  }, []);

  function change(event) {
    setForm({ ...form, [event.target.name]: event.target.value });
  }

  async function createUser(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSubmitting(true);
    try {
      await api("/api/users/create", {
        method: "POST",
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role
        })
      });
      setForm({ name: "", email: "", password: "", role: "organizer" });
      setSuccess("Create User successful.");
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div className="page-heading"><div><span className="eyebrow">Administration</span><h1>Users</h1></div></div>
      <Alert error={error} success={success} />
      <div className="filter-panel user-filter-panel">
        <label>Name or Email<input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label>
          Role
          <select value={role} onChange={(event) => { setRole(event.target.value); load(search, event.target.value); }}>
            <option value="">All Roles</option>
            <option value="participant">Participant</option>
            <option value="organizer">Organizer</option>
            <option value="judge">Judge</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        <button className="button secondary-button filter-clear" type="button" onClick={() => load(search, role)}>Search</button>
      </div>
      {loading ? <Loading /> : users.length === 0 ? <EmptyState text="No users match the selected filters." /> : (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Name</th><th>Email</th><th>Role</th></tr></thead>
            <tbody>{users.map((item) => (
              <tr key={item._id}><td><strong>{item.name}</strong></td><td>{item.email}</td><td><span className="role-chip">{item.role}</span></td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <div className="form-panel">
        <div className="section-heading"><h2>Create User</h2></div>
        <form className="form-grid" onSubmit={createUser}>
          <label>Name<input name="name" value={form.name} onChange={change} required /></label>
          <label>Email<input name="email" type="email" value={form.email} onChange={change} required /></label>
          <label>Password<input name="password" type="password" minLength="6" value={form.password} onChange={change} required /></label>
          <label>Role<select name="role" value={form.role} onChange={change}><option value="organizer">Organizer</option><option value="judge">Judge</option></select></label>
          <button className="button form-submit" type="submit" disabled={submitting}>{submitting ? "Creating..." : "Create User"}</button>
        </form>
      </div>
    </section>
  );
}
