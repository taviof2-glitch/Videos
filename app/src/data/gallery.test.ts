import { describe, expect, it } from 'vitest'
import { categoryOf, socialText } from './galleryCats'

describe('galería', () => {
  it('reconoce el tipo de mueble por el título', () => {
    expect(categoryOf('Closet de recámara')).toBe('closet')
    expect(categoryOf('Clóset infantil')).toBe('closet')
    expect(categoryOf('Cocina integral')).toBe('cocina')
    expect(categoryOf('Mueble de TV negro')).toBe('tv')
    expect(categoryOf('Repisa')).toBe('otro')
    expect(socialText({ title: 'Closet', category: 'closet', business: 'House Lite', phone: '378 123 4567' })).toContain('#closet')
  })
  it('el texto para redes no promete melamina ni herrajes en puertas y otros trabajos', () => {
    const de = (category: string) => socialText({ title: 'Trabajo', category, business: 'House Lite' })
    expect(de('cocina')).toContain('herrajes de cierre suave')
    expect(de('puerta')).toContain('con su marco')
    for (const c of ['puerta', 'otro']) expect(de(c)).not.toMatch(/melamina|herrajes/)
  })
})
