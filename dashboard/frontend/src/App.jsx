import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import CompanyTab from './tabs/CompanyTab';
import LearningHub from './tabs/LearningHub';
import CVManager from './tabs/CVManager';
import DeploymentLab from './tabs/DeploymentLab';

export default function App() {
  return (
    <BrowserRouter>
      <div className="min-h-screen bg-slate-50">
        <Navbar />
        <main>
          <Routes>
            <Route path="/" element={<Navigate to="/company/anthropic" replace />} />
            <Route path="/company/:slug" element={<CompanyTab />} />
            <Route path="/learning" element={<LearningHub />} />
            <Route path="/cv"       element={<CVManager />} />
            <Route path="/deploy"   element={<DeploymentLab />} />
            <Route
              path="*"
              element={
                <section className="mx-auto max-w-7xl px-4 py-10">
                  <h2 className="text-xl font-semibold">404 — page not found</h2>
                </section>
              }
            />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
