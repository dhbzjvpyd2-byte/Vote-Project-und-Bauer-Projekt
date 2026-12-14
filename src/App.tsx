import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import ConnectionBanner from './components/ConnectionBanner';
import Logo from './components/Logo';
import NameModal from './components/NameModal';
import PasswordModal from './components/PasswordModal';
import Welcome from './components/Welcome';
import { AppProvider, useApp } from './lib/AppContext';
import CreateRoom from './pages/CreateRoom';
import Home from './pages/Home';
import JoinRoom from './pages/JoinRoom';
import Present from './pages/Present';
import Profile from './pages/Profile';
import Shop from './pages/Shop';
import StudentRoom from './pages/StudentRoom';
import TeacherRoom from './pages/TeacherRoom';

function Shell() {
  const { player, profileLoading, profileError, retryProfile } = useApp();
  const location = useLocation();
  const isPresentation = /^\/lehrer\/[^/]+\/praesentation\/?$/.test(location.pathname);
  const isLiveRoom = /^\/(lehrer|schueler)\/[^/]+/.test(location.pathname);

  if (!isPresentation && profileLoading) {
    return (
      <div className="welcome profile-loading">
        <div className="profile-loading-card">
          <Logo link={false} />
          <span className="spinner" aria-hidden="true" />
          <h1>Dein Profil wird geladen …</h1>
          <p className="muted">Einen kleinen Moment bitte.</p>
        </div>
      </div>
    );
  }

  if (!isPresentation && !player && profileError) {
    return (
      <div className="welcome profile-loading">
        <div className="profile-loading-card">
          <Logo link={false} />
          <span className="error-emoji" aria-hidden="true">
            🔌
          </span>
          <h1>Profil nicht erreichbar</h1>
          <p>{profileError}</p>
          <button type="button" className="btn btn-primary" onClick={() => void retryProfile()}>
            Noch einmal versuchen
          </button>
          <Link className="text-btn" to="/" onClick={() => window.location.reload()}>
            Seite neu laden
          </Link>
        </div>
      </div>
    );
  }

  if (!player && !isPresentation) {
    return <Welcome />;
  }

  return (
    <>
      <ConnectionBanner />
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/erstellen" element={<CreateRoom />} />
        <Route path="/create" element={<Navigate to="/erstellen" replace />} />
        <Route path="/beitreten" element={<JoinRoom />} />
        <Route path="/join" element={<Navigate to="/beitreten" replace />} />
        <Route path="/profil" element={<Profile />} />
        <Route path="/shop" element={<Shop />} />
        <Route path="/lehrer/:code" element={<TeacherRoom />} />
        <Route path="/lehrer/:code/praesentation" element={<Present />} />
        <Route path="/schueler/:code" element={<StudentRoom />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {player ? <NameModal /> : null}
      {!isPresentation && !isLiveRoom ? <PasswordModal /> : null}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Shell />
      </AppProvider>
    </BrowserRouter>
  );
}
