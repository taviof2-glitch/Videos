import { describe, expect, it } from 'vitest'
import { renderPrompt } from '../../api/_render'

describe('imagen de cómo quedaría', () => {
  it('pide cambiar solo el mueble y limpia el texto', () => {
    const p = renderPrompt({ furniture: '  Cocina   en L\ncon alacenas ', color: 'Nogal', extra: '' })
    expect(p).toContain('Cocina en L con alacenas')
    expect(p).toContain('Nogal')
    expect(p).toContain('Keep everything else exactly the same')
    expect(p).not.toContain('Extra instructions')
    expect(renderPrompt({}).includes('mueble a la medida')).toBe(true)
  })
})
