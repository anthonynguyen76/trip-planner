import { APIProvider } from '@vis.gl/react-google-maps'
import type { Session } from '@supabase/supabase-js'
import { useEffect, useState } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { TripList } from './components/TripList'
import { TripPage } from './components/TripPage'
import { env, missingEnv } from './lib/env'
import { signInWithGoogle, supabase } from './lib/supabase'

function SetupNeeded({ missing }: { missing: string[] }) {
  return (
    <div className="center-page">
      <h1>Setup is not complete</h1>
      <p>These settings are missing:</p>
      <ul>
        {missing.map((m) => (
          <li key={m}>
            <code>{m}</code>
          </li>
        ))}
      </ul>
      <p>Follow docs/SETUP.md. For local use, put the values in a file named .env.local.</p>
    </div>
  )
}

function Login() {
  const [err, setErr] = useState<string | null>(null)
  return (
    <div className="center-page login">
      <h1>Trip planner</h1>
      <p>Plan places, hotels and days with your group, on one map.</p>
      <button className="primary big" onClick={() => signInWithGoogle().catch((e) => setErr(e.message))}>
        Sign in with Google
      </button>
      {err && <p className="err">{err}</p>}
    </div>
  )
}

export default function App() {
  const missing = missingEnv()
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    if (missing.length) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (missing.length) return <SetupNeeded missing={missing} />
  if (session === undefined) return <div className="center-page muted">Loading…</div>
  if (!session) return <Login />
  const email = session.user.email ?? ''

  return (
    <APIProvider apiKey={env.mapsKey!} language="en">
      <Routes>
        <Route path="/" element={<TripList myEmail={email} />} />
        <Route path="/trip/:id" element={<TripPage myEmail={email} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </APIProvider>
  )
}
