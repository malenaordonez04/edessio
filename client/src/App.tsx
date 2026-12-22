import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import RegisterPage from './pages/RegisterPage';
import LoginPage from './pages/LoginPage';
import Navbar from './components/Navbar';
import ProtectedRoute from './components/ProtectedRoute';
import AdminRoute from './components/AdminRoute';
import ProfilePage from './pages/ProfilePage';
import AdminPage from './pages/AdminPage';
import FindTutorList from './pages/FindTutorPage';
import TutorProfilePage from './pages/TutorProfilePage';
import HomePage from "./pages/HomePage";
import NotFoundPage from './pages/NotFoundPage';
import Footer from './components/Footer';

function App() {
  return (
    <Router>
      <div className='min-h-screen flex flex-col'>
        <Navbar />
        <main className='flex-grow'>
          <Routes>
            <Route path='/register' element={<RegisterPage />} />
            <Route path='/login' element={<LoginPage />} />
            <Route path='/find-tutor' element={<FindTutorList />} />
            <Route path='/tutor/:id' element={<TutorProfilePage />} />
            <Route path='/' element={<HomePage />} />

            {/* Rutas protegidas para cualquier usuario logueado */}
            <Route element={<ProtectedRoute />}>
              <Route path='/profile' element={<ProfilePage />} />
            </Route>

            {/* Rutas exclusivas para administradores */}
            <Route element={<AdminRoute />}>
              <Route path='/admin' element={<AdminPage />} />
            </Route>

            {/* Pantalla 404 para rutas inexistentes */}
            <Route path='*' element={<NotFoundPage />} />
          </Routes>
        </main>
        <Footer />
      </div>
    </Router>
  );
}

export default App;