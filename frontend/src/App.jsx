import { Navigate, Route, Routes } from 'react-router-dom'
import { useApp } from './context/AppContext'
import { homeFor } from './data/utils'
import Layout from './components/Layout'
import Login from './pages/Login'
import Signup from './pages/Signup'
import Home from './pages/Home'
import Dashboard from './pages/Dashboard'
import Opportunities from './pages/Opportunities'
import OpportunityForm from './pages/OpportunityForm'
import ResumeMatcher from './pages/ResumeMatcher'
import AtsChecker from './pages/AtsChecker'
import ScreeningQuestions from './pages/ScreeningQuestions'
import ResumeDatabase from './pages/ResumeDatabase'
import CandidateEvaluation from './pages/CandidateEvaluation'
import EvaluationForm from './pages/EvaluationForm'
import Offers from './pages/Offers'
import Assignments from './pages/Assignments'
import Team from './pages/Team'
import MyInterviews from './pages/MyInterviews'
import PanelInterview from './pages/PanelInterview'
import SuperAdmin from './pages/SuperAdmin'

// roles = who may open the page; everybody else is sent to their own home page
function Guard({ roles, children }) {
  const { user } = useApp()
  if (!user) return <Navigate to="/login" replace />
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />
  return children
}
function Public({ children }) {
  const { user } = useApp()
  return user ? <Navigate to={homeFor(user.role)} replace /> : children
}

const STAFF = ['admin', 'hr']
const staff = (page) => <Guard roles={STAFF}>{page}</Guard>

export default function App() {
  const { booting } = useApp()
  if (booting) return <div className="flex h-screen items-center justify-center text-sm text-muted">Loading TalentOS…</div>
  return (
    <Routes>
      <Route path="/login" element={<Public><Login /></Public>} />
      <Route path="/signup" element={<Public><Signup /></Public>} />
      <Route element={<Guard><Layout /></Guard>}>
        {/* Admin + HR */}
        <Route path="/" element={staff(<Home />)} />
        <Route path="/dashboard" element={staff(<Dashboard />)} />
        <Route path="/opportunities" element={staff(<Opportunities />)} />
        <Route path="/opportunities/new" element={staff(<OpportunityForm />)} />
        <Route path="/opportunities/:id/edit" element={staff(<OpportunityForm />)} />
        <Route path="/resume-matcher" element={staff(<ResumeMatcher />)} />
        <Route path="/ats-score" element={staff(<AtsChecker />)} />
        <Route path="/screening-questions" element={staff(<ScreeningQuestions />)} />
        <Route path="/resume-database" element={staff(<ResumeDatabase />)} />
        <Route path="/candidate-evaluation" element={staff(<CandidateEvaluation />)} />
        <Route path="/candidate-evaluation/:section" element={staff(<CandidateEvaluation />)} />
        <Route path="/candidate-evaluation/:section/:appId" element={staff(<EvaluationForm />)} />
        <Route path="/assignments" element={staff(<Assignments />)} />
        <Route path="/offers" element={staff(<Offers />)} />
        {/* Admin only */}
        <Route path="/team" element={<Guard roles={['admin']}><Team /></Guard>} />
        {/* Panelist */}
        <Route path="/my-interviews" element={<Guard roles={['panelist']}><MyInterviews /></Guard>} />
        <Route path="/my-interviews/:id" element={<Guard roles={['panelist']}><PanelInterview /></Guard>} />
        {/* Super Admin */}
        <Route path="/super-admin" element={<Guard roles={['super_admin']}><SuperAdmin /></Guard>} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
