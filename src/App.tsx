import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { ProtokollBar } from './components/ProtokollBar'
import { DaronDock } from './story/DaronDock'
import { TeamIntro } from './story/TeamIntro'
import { AuthProvider } from './context/AuthContext'
import { I18nProvider } from './i18n/I18nContext'
import { Layout } from './components/Layout'
import { ProtectedRoute, PublicOnlyRoute } from './components/ProtectedRoute'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { CreateDialogPage } from './pages/CreateDialogPage'
import { DialogEditorPage } from './pages/DialogEditorPage'
import { SlideshowPage } from './pages/SlideshowPage'
import { ShareImportPage } from './pages/ShareImportPage'
import { StoryPlayerPage } from './story/StoryPlayerPage'
import { FilmStoryboardPage } from './story/FilmStoryboardPage'
import { FilmAudioPage } from './story/FilmAudioPage'
import { FilmAbnahmePage } from './story/FilmAbnahmePage'
import { FilmPracticePage, SharedPracticePage } from './story/FilmPracticePage'
import { SeriesBiblePage } from './story/SeriesBiblePage'
import { FilmStoryboardPrintPage } from './story/FilmStoryboardPrintPage'
import { FilmLibraryPage } from './story/FilmLibraryPage'
import { ClassesPage } from './pages/ClassesPage'
import { ProPage } from './pages/ProPage'
import { SsoPage } from './pages/SsoPage'
import { ExplorePage } from './pages/ExplorePage'
import { PublicWatchPage } from './pages/PublicWatchPage'
import { useAuth } from './context/AuthContext'

function FilmExportRedirect() {
  const { id } = useParams<{ id: string }>()
  return <Navigate to={id ? `/dialog/${id}/board` : '/'} replace />
}

function FilmPrintRedirect() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  return (
    <Navigate
      to={id ? `/dialog/${id}/board/druck${location.search}` : '/'}
      replace
    />
  )
}

function HomeSwitch() {
  const { user, loading } = useAuth()
  if (loading) return <p className="muted" style={{ padding: '2rem' }}>Laden …</p>
  if (!user) return <ExplorePage />
  return (
    <Layout>
      <DashboardPage />
    </Layout>
  )
}

function AppRoutes() {
  return (
    <Routes>
      <Route element={<PublicOnlyRoute />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>

      <Route path="/share/:token" element={<ShareImportPage />} />
      <Route path="/share/:token/slideshow" element={<SlideshowPage />} />
      <Route path="/share/:token/ueben" element={<SharedPracticePage />} />

      <Route path="/sso" element={<SsoPage />} />
      <Route path="/explore" element={<ExplorePage />} />
      <Route path="/explore/watch/:itemId" element={<PublicWatchPage />} />

      <Route path="/" element={<HomeSwitch />} />

      <Route element={<ProtectedRoute />}>
        <Route
          path="/classes"
          element={
            <Layout>
              <ClassesPage />
            </Layout>
          }
        />
        <Route
          path="/pro"
          element={
            <Layout>
              <ProPage />
            </Layout>
          }
        />
        <Route
          path="/create"
          element={
            <Layout>
              <CreateDialogPage />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id"
          element={
            <Layout>
              <DialogEditorPage />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/dialog"
          element={
            <Layout>
              <DialogEditorPage mode="dialog" />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/translate"
          element={
            <Layout>
              <DialogEditorPage mode="translate" />
            </Layout>
          }
        />
        <Route path="/dialog/:id/slideshow" element={<SlideshowPage />} />
        <Route
          path="/dialog/:id/board"
          element={
            <Layout>
              <FilmStoryboardPage />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/figuren"
          element={
            <Layout>
              <FilmStoryboardPage view="cast" />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/mimik"
          element={
            <Layout>
              <FilmStoryboardPage view="mimic" />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/audio"
          element={
            <Layout>
              <FilmAudioPage />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/ueben"
          element={
            <Layout>
              <FilmPracticePage />
            </Layout>
          }
        />
        <Route
          path="/dialog/:id/abnahme"
          element={
            <Layout>
              <FilmAbnahmePage />
            </Layout>
          }
        />
        <Route
          path="/serie/:folderId"
          element={
            <Layout>
              <SeriesBiblePage />
            </Layout>
          }
        />
        <Route path="/dialog/:id/druck" element={<FilmPrintRedirect />} />
        <Route
          path="/dialog/:id/board/druck"
          element={
            <Layout>
              <FilmStoryboardPrintPage />
            </Layout>
          }
        />
        <Route path="/dialog/:id/export" element={<FilmExportRedirect />} />
        <Route
          path="/library"
          element={
            <Layout>
              <FilmLibraryPage />
            </Layout>
          }
        />
        <Route
          path="/story"
          element={
            <Layout>
              <StoryPlayerPage />
            </Layout>
          }
        />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
          <ProtokollBar />
          <TeamIntro />
          <DaronDock />
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  )
}
