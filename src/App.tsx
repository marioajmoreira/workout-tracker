import { useEffect, useState } from 'react'
import { HashRouter, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { seedIfEmpty } from './data/repo'
import { startSyncTriggers } from './sync/controller'
import { db } from './data/db'
import { keepAwake } from './player/output'
import { SyncPill } from './ui/SyncPill'
import { DraftProvider } from './ui/common'
import { CombineScreen } from './ui/CombineScreen'
import { EquipmentScreen } from './ui/EquipmentScreen'
import { ExerciseEditScreen } from './ui/ExerciseEditScreen'
import { ExerciseScreen } from './ui/ExerciseScreen'
import { BodyEntryScreen, BodyScreen, MeasureGuideScreen } from './ui/BodyScreen'
import { HealthScreen } from './ui/HealthScreen'
import { HealthSessionScreen } from './ui/HealthSessionScreen'
import { HistoryScreen, SessionDetailScreen } from './ui/HistoryScreen'
import { HomeScreen } from './ui/HomeScreen'
import { LibraryScreen } from './ui/LibraryScreen'
import { PlayerScreen } from './ui/PlayerScreen'
import { PlaylistScreen } from './ui/PlaylistScreen'
import { SettingsScreen } from './ui/SettingsScreen'
import { StatsScreen } from './ui/StatsScreen'

function Header() {
  return (
    <header className="sticky top-0 z-10 flex justify-between items-center px-5 py-3 bg-stone-100/95 backdrop-blur border-b border-stone-200">
      <span className="font-display font-bold">Workout</span>
      <SyncPill />
    </header>
  )
}

const tabs = [
  { to: '/', label: 'Workout', end: true },
  { to: '/library', label: 'Library' },
  { to: '/health', label: 'Health' },
  { to: '/stats', label: 'Stats' },
  { to: '/settings', label: 'Settings' },
]

function BottomNav() {
  return (
    <nav aria-label="Main" className="fixed bottom-0 inset-x-0 z-10 grid grid-cols-5 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)]">
      {tabs.map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          end={t.end}
          className={({ isActive }) => `min-h-16 grid place-items-center text-sm ${isActive ? 'font-bold text-coral-deep' : 'text-stone-600'}`}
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
    seedIfEmpty().finally(() => {
      setReady(true)
      startSyncTriggers()
      void db.kv.get('keepAwakeAlways').then((r) => r?.value === true && keepAwake(true, 'app'))
    })
  }, [])
  if (!ready) return null
  return (
    <HashRouter>
      <DraftProvider>
        <Shell />
      </DraftProvider>
    </HashRouter>
  )
}

function Shell() {
  // The workout player is full screen: no header, no bottom navigation.
  const path = useLocation().pathname
  const playing = path.startsWith('/play/') || path === '/health/session'
  return (
    <>
      {!playing && <Header />}
      <Routes>
        <Route path="/" element={<HomeScreen />} />
        <Route path="/library" element={<LibraryScreen />} />
        <Route path="/playlist" element={<PlaylistScreen />} />
        <Route path="/play/:routineId" element={<PlayerScreen />} />
        <Route path="/exercise/combine" element={<CombineScreen />} />
        <Route path="/exercise/new" element={<ExerciseEditScreen />} />
        <Route path="/exercise/:id/edit" element={<ExerciseEditScreen />} />
        <Route path="/exercise/:id" element={<ExerciseScreen />} />
        <Route path="/equipment" element={<EquipmentScreen />} />
        <Route path="/history" element={<HistoryScreen />} />
        <Route path="/history/:id" element={<SessionDetailScreen />} />
        <Route path="/health" element={<HealthScreen />} />
        <Route path="/health/session" element={<HealthSessionScreen />} />
        <Route path="/health/body" element={<BodyScreen />} />
        <Route path="/health/body/guide" element={<MeasureGuideScreen />} />
        <Route path="/health/body/:id" element={<BodyEntryScreen />} />
        <Route path="/settings" element={<SettingsScreen />} />
        <Route path="/stats" element={<StatsScreen />} />
      </Routes>
      {!playing && <BottomNav />}
    </>
  )
}
