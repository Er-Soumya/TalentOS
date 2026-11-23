import { Navigate, Route, Routes } from 'react-router-dom'
import { useApp } from './context/AppContext'
import { homeFor } from './data/utils'
import Layout from './components/Layout'
import Login from './pages/Login'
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
import PanelHome from './pages/PanelHome'
import PanelDashboard from './pages/PanelDashboard'
import PanelFulfilment from './pages/PanelFulfilment'
import PanelAts from './pages/PanelAts'
import MyInterviews from './pages/MyInterviews'
import PanelInterview from './pages/PanelInterview'
import SuperOverview from './pages/SuperOverview'
import SuperAdmin from './pages/SuperAdmin'
import SuperUsers from './pages/SuperUsers'
import SuperAudit from './pages/SuperAudit'
import SuperSystem from './pages/SuperSystem'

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

const g = (roles, page) => <Guard roles={roles}>{page}</Guard>
const BOTH = ['admin', 'hr']   // Admin + HR
const HR = ['hr']              // HR only
const ADMIN = ['admin']
const PANEL = ['panelist']
const SUPER = ['super_admin']

export default function App() {
  const { booting } = useApp()
  if (booting) return <div className="flex h-screen items-center justify-center text-sm text-muted">Loading TalentOS…</div>
  return (
    <Routes>
      <Route path="/login" element={<Public><Login /></Public>} />
      <Route element={<Guard><Layout /></Guard>}>
        {/* Admin + HR (an HR sees only their own work, the Admin sees everyone's) */}
        <Route path="/" element={g(BOTH, <Home />)} />
        <Route path="/dashboard" element={g(BOTH, <Dashboard />)} />
        <Route path="/opportunities" element={g(BOTH, <Opportunities />)} />
        <Route path="/opportunities/new" element={g(BOTH, <OpportunityForm />)} />
        <Route path="/opportunities/:id/edit" element={g(BOTH, <OpportunityForm />)} />
        <Route path="/assignments" element={g(BOTH, <Assignments />)} />
        <Route path="/offers" element={g(BOTH, <Offers />)} />
        {/* HR only */}
        <Route path="/resume-matcher" element={g(HR, <ResumeMatcher />)} />
        <Route path="/ats-score" element={g(HR, <AtsChecker />)} />
        <Route path="/screening-questions" element={g(HR, <ScreeningQuestions />)} />
        <Route path="/resume-database" element={g(HR, <ResumeDatabase />)} />
        <Route path="/candidate-evaluation" element={g(HR, <CandidateEvaluation />)} />
        <Route path="/candidate-evaluation/:section" element={g(HR, <CandidateEvaluation />)} />
        <Route path="/candidate-evaluation/:section/:appId" element={g(HR, <EvaluationForm />)} />
        {/* Admin only */}
        <Route path="/team" element={g(ADMIN, <Team />)} />
        {/* Panelist */}
        <Route path="/panel" element={g(PANEL, <PanelHome />)} />
        <Route path="/panel/dashboard" element={g(PANEL, <PanelDashboard />)} />
        <Route path="/panel/fulfilment" element={g(PANEL, <PanelFulfilment />)} />
        <Route path="/panel/ats" element={g(PANEL, <PanelAts />)} />
        <Route path="/my-interviews" element={g(PANEL, <MyInterviews />)} />
        <Route path="/my-interviews/:id" element={g(PANEL, <PanelInterview />)} />
        {/* Super Admin */}
        <Route path="/super-admin" element={g(SUPER, <SuperOverview />)} />
        <Route path="/super-admin/organizations" element={g(SUPER, <SuperAdmin />)} />
        <Route path="/super-admin/users" element={g(SUPER, <SuperUsers />)} />
        <Route path="/super-admin/audit" element={g(SUPER, <SuperAudit />)} />
        <Route path="/super-admin/system" element={g(SUPER, <SuperSystem />)} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
