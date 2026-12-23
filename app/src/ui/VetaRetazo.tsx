/** Antes de usar un retazo con un material de veta: por dónde le corre la suya. */
export default function VetaRetazo({ medida, onResponde }: { /** «122 × 70 cm». */ medida: string; onResponde: (porLargo: boolean) => void }) {
  return (
    <div className="note-box warn" role="group" aria-label={`Veta del retazo de ${medida}`}>
      <span>Retazo de {medida}: ¿la veta va por el lado largo?</span>
      <div className="chips wrap">
        <button type="button" className="chip" onClick={() => onResponde(true)}>Sí, por el largo</button>
        <button type="button" className="chip" onClick={() => onResponde(false)}>No, por el corto</button>
      </div>
    </div>
  )
}
