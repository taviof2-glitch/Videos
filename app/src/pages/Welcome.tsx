import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BUSINESS_TYPES, createBusiness } from '../data/business'
import appIcon from '../assets/app-icon.svg'

export default function Welcome() {
  const [name, setName] = useState('')
  const [category, setCategory] = useState(BUSINESS_TYPES[0])
  const [phone, setPhone] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  // El candado va en una referencia: dos toques seguidos llegan antes de que la pantalla se vuelva a dibujar.
  const creating = useRef(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    // Un segundo toque mientras se guarda creaba dos negocios.
    if (creating.current) return
    creating.current = true
    setBusy(true)
    try {
      await createBusiness({ name, category, phone: phone.trim() })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el negocio')
      creating.current = false
      setBusy(false)
    }
  }

  return (
    <main className="welcome">
      <img src={appIcon} alt="" className="welcome-icon" width={76} height={76} />
      <h1>Bienvenido a Houselite</h1>
      <p className="muted">Registra ventas, gastos, deudas e inventario de tu negocio. Funciona sin internet.</p>
      <form onSubmit={submit} className="card form">
        <label>
          Nombre del negocio *
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ej. Carpintería López" autoFocus />
        </label>
        <label>
          Tipo de negocio
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {BUSINESS_TYPES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Teléfono (opcional)
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="10 dígitos" />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Creando…' : 'Empezar'}</button>
      </form>
      {import.meta.env.VITE_SYNC !== 'off' && (
        <p className="muted center">
          ¿Ya usas Houselite en otro teléfono? <Link to="/cuenta">Entra con tu cuenta</Link> y descarga tus datos.
        </p>
      )}
    </main>
  )
}
