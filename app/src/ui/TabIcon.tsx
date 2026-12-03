// Dibujos de la barra de abajo: sólidos, con un detalle que se pinta de dorado en la pestaña activa.
export type TabIconName = 'inicio' | 'balance' | 'deudas' | 'cotizador' | 'mas'

export default function TabIcon({ name }: { name: TabIconName }) {
  return (
    <svg className="tab-ic" viewBox="0 0 24 24" aria-hidden>
      {name === 'inicio' && <><path className="t1" d="M10.9 3.2a1.7 1.7 0 0 1 2.2 0l7.3 6.3c.4.3.6.8.6 1.3v8.5c0 1-.8 1.7-1.7 1.7H4.7c-1 0-1.7-.8-1.7-1.7v-8.5c0-.5.2-1 .6-1.3z" /><rect className="t2" x="9.4" y="13.6" width="5.2" height="7.4" rx="1.3" /></>}
      {name === 'balance' && <><rect className="t1" x="3.4" y="12.2" width="4.6" height="8.8" rx="1.6" /><rect className="t2" x="9.7" y="3" width="4.6" height="18" rx="1.6" /><rect className="t1" x="16" y="8" width="4.6" height="13" rx="1.6" /></>}
      {name === 'deudas' && <><path className="t1" d="M5.4 3.2h13.2c.9 0 1.6.7 1.6 1.6v15.4c0 .5-.6.8-1 .5l-1.7-1.3-1.9 1.4a.9.9 0 0 1-1 0L12.7 19.4l-1.9 1.4a.9.9 0 0 1-1 0L7.9 19.4l-1.7 1.3c-.4.3-1 0-1-.5V4.8c0-.9.7-1.6 1.6-1.6z" /><path className="t3" d="M8 8h8M8 11.7h8M8 15.4h4.4" /></>}
      {name === 'cotizador' && <><rect className="t1" x="4.6" y="2.6" width="14.8" height="18.8" rx="3.2" /><rect className="t2" x="7.3" y="5.4" width="9.4" height="4.2" rx="1.2" /><path className="t3 dots" d="M8.4 13.3h.01M12 13.3h.01M15.6 13.3h.01M8.4 17h.01M12 17h.01M15.6 17h.01" /></>}
      {name === 'mas' && <><rect className="t1" x="3.4" y="3.4" width="7.6" height="7.6" rx="2.3" /><rect className="t1" x="13" y="3.4" width="7.6" height="7.6" rx="2.3" /><rect className="t1" x="3.4" y="13" width="7.6" height="7.6" rx="2.3" /><rect className="t2" x="13" y="13" width="7.6" height="7.6" rx="2.3" /></>}
    </svg>
  )
}
