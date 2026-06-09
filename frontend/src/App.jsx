import { AnimatePresence, motion } from 'framer-motion'
import { useStore } from './store/index.js'
import AuthPage from './pages/AuthPage.jsx'
import MainApp  from './pages/MainApp.jsx'

export default function App() {
  const user = useStore(s => s.user)
  return (
    <AnimatePresence mode="wait">
      {user ? (
        <motion.div key="app" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:.25 }} style={{ height:'100%' }}>
          <MainApp />
        </motion.div>
      ) : (
        <motion.div key="auth" initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }} transition={{ duration:.25 }} style={{ height:'100%' }}>
          <AuthPage />
        </motion.div>
      )}
    </AnimatePresence>
  )
}
