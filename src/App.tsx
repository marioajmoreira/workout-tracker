import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import { seedIfEmpty } from './data/repo'
import { DraftProvider } from './ui/common'
import { CombineScreen } from './ui/CombineScreen'
import { EquipmentScreen } from './ui/EquipmentScreen'
import { ExerciseEditScreen } from './ui/ExerciseEditScreen'
import { ExerciseScreen } from './ui/ExerciseScreen'
import { HomeScreen } from './ui/HomeScreen'
import { LibraryScreen } from './ui/LibraryScreen'
import { PlaylistScreen } from './ui/PlaylistScreen'
import { SettingsScreen } from './ui/SettingsScreen'

function Header() {
  return (
    <header className="sticky top-0 z-10 flex justify-between items-center px-5 py-3 bg-slate-950/95 backdrop-blur border-b border-slate-900">
      <span className="font-display font-bold">Workout</span>
      <span className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-900 text-xs font-semibold text-slate-300">
        <span className="w-2 h-2 rounded-full bg-slate-500" />
        Local only
      </span>
    </header>
  )
}

const tabs = [
  { to: '/', label: 'Workout', end: true },
  { to: '/library', label: 'Library' },
  { to: '/stats', label: 'Stats' },
  { to: '/settings', label: 'Settings' },
]

function BottomNav() {
  return (
    <nav aria-label="Main" className="fixed bottom-0 inset-x-0 z-10 grid grid-cols-4 border-t border-slate-800 bg-slate-950 pb-[env(safe-area-inset-bottom)]">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) => `min-h-16 grid place-items-center text-sm ${isActive ? 'font-bold text-orange-300' : 'text-slate-400'}`}
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}

export default function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    seedIfEmpty().finally(() => setReady(true))
  }, [])
  if (!ready) return null
  return (
    <HashRouter>
      <DraftProvider>
        <Header />
        <Routes>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/library" element={<LibraryScreen />} />
          <Route path="/playlist" element={<PlaylistScreen />} />
          <Route path="/exercise/combine" element={<CombineScreen />} />
          <Route path="/exercise/new" element={<ExerciseEditScreen />} />
          <Route path="/exercise/:id/edit" element={<ExerciseEditScreen />} />
          <Route path="/exercise/:id" element={<ExerciseScreen />} />
          <Route path="/equipment" element={<EquipmentScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="/stats" element={<div className="p-5 text-slate-400">The weekly dashboard arrives in milestone 6.</div>} />
        </Routes>
        <BottomNav />
      </DraftProvider>
    </HashRouter>
  )
}
