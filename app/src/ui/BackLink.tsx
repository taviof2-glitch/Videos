import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useBack } from './from'

/** Flecha de regresar que vuelve a la pantalla desde la que se abrió esta (o a Balance). */
export default function BackLink({ fallback = '/balance' }: { fallback?: string }) {
  const { to } = useBack(fallback)
  return <Link to={to} className="back" aria-label="Volver"><ChevronLeft size={24} strokeWidth={2} aria-hidden /></Link>
}
