import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { listEmployees, login, PIN_HELP, resetOwnerPin } from '../data/team'
import type { Business } from '../data/types'
import { accountError } from '../sync/backend'
import { signIn, useSyncStatus } from '../sync/runner'

/** Pantalla de entrada del aparato compartido: se elige quién es y se escribe su PIN (T13). */
export default function UserGate({ business }: { business: Business }) {
  const people = useLiveQuery(() => listEmployees(business.id, false), [business.id])
  const [chosen, setChosen] = useState<string>()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const who = people?.find((p) => p.id === chosen)
  // «Olvidé mi PIN» (solo el dueño): se comprueba con la contraseña de la cuenta y se pone un PIN nuevo.
  const sync = useSyncStatus()
  const email = sync.link?.email ?? sync.session?.email ?? ''
  const [forgot, setForgot] = useState(false)
  const [password, setPassword] = useState('')
  const [newPin, setNewPin] = useState('')
  const back = () => { setChosen(undefined); setForgot(false); setError(''); setPassword(''); setNewPin('') }

  async function reset(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await signIn(email, password)
    } catch (err) {
      setError(accountError(err))
      setBusy(false)
      return
    }
    try {
      await resetOwnerPin(business.id, newPin)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el PIN')
    }
    setBusy(false)
  }

  async function enter(e: React.FormEvent) {
    e.preventDefault()
    if (!chosen) return
    setBusy(true)
    setError('')
    try {
      await login(business.id, chosen, pin)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo entrar')
      setPin('')
    }
    setBusy(false)
  }

  return (
    <main className="welcome">
      <h1>{business.name}</h1>
      {!people ? (
        <p className="loading">Cargando…</p>
      ) : !who ? (
        <section className="card form">
          <h2>¿Quién eres?</h2>
          <div className="people">
            {people.map((p) => (
              <button key={p.id} type="button" className="btn ghost person" onClick={() => { setChosen(p.id); setPin(''); setError('') }}>
                <span className="avatar" aria-hidden>{p.name.slice(0, 1).toUpperCase()}</span>
                <span className="grow">{p.name}</span>
                {p.role === 'owner' && p.name !== 'Dueño' && <small className="muted">Dueño</small>}
              </button>
            ))}
          </div>
        </section>
      ) : forgot ? (
        email ? (
          <form onSubmit={reset} className="card form">
            <h2>Poner un PIN nuevo</h2>
            <p className="muted">Para comprobar que eres tú, escribe la contraseña de tu cuenta <strong>{email}</strong>. Se necesita internet.</p>
            <label>
              Contraseña de la cuenta
              <input type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <label>
              PIN nuevo
              <input type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} placeholder="4 a 6 números" />
              <small className="hint">{PIN_HELP}</small>
            </label>
            {error && <p className="notice bad" role="alert">{error}</p>}
            <button className="btn primary" type="submit" disabled={busy || !password || newPin.length < 4}>{busy ? 'Comprobando…' : 'Guardar PIN y entrar'}</button>
            <button className="btn ghost" type="button" onClick={() => { setForgot(false); setError('') }}>Volver</button>
          </form>
        ) : (
          <section className="card form">
            <h2>No se puede cambiar el PIN aquí</h2>
            <p className="muted">Este teléfono no tiene una cuenta conectada, así que la app no puede comprobar que eres el dueño. Pide ayuda a quien te instaló la app.</p>
            <button className="btn ghost" type="button" onClick={() => setForgot(false)}>Volver</button>
          </section>
        )
      ) : (
        <form onSubmit={enter} className="card form">
          <h2>Hola, {who.name}</h2>
          <label>
            Tu PIN
            <input type="password" inputMode="numeric" autoComplete="off" autoFocus maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} aria-label="PIN" />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy || pin.length < 4}>{busy ? 'Entrando…' : 'Entrar'}</button>
          <button className="btn ghost" type="button" onClick={back}>Cambiar de persona</button>
          {who.role === 'owner' && <button className="link-btn" type="button" onClick={() => { setForgot(true); setError(''); setPin('') }}>Olvidé mi PIN</button>}
        </form>
      )}
    </main>
  )
}
