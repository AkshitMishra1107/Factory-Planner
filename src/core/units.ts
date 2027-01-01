export function parseLength(input: string, defaultUnit: 'mm' | 'm' | 'ft' = 'mm'): number {
  const text = input.trim().toLowerCase().replace(/[′']/g, 'ft ').replace(/[″"]/g, 'in ').replace(/,/g, '')
  if (!text) throw new Error('Enter a distance, such as 2500 mm or 8ft 2in.')
  const factor: Record<string, number> = { mm: 1, cm: 10, m: 1000, ft: 304.8, in: 25.4 }
  if (/^\d+(?:\.\d+)?$/.test(text)) return checked(Number(text) * factor[defaultUnit])
  const pattern = /(\d+(?:\.\d+)?)(?:\s+)?(mm|cm|ft|in|m)\b/g
  let total = 0
  let consumed = ''
  for (const match of text.matchAll(pattern)) { total += Number(match[1]) * factor[match[2]]; consumed += match[0] }
  if (!consumed || text.replace(pattern, '').trim()) throw new Error('Use mm, cm, m, ft or in. For example: 8ft 2in.')
  return checked(total)
}
function checked(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > 10_000_000) throw new Error('Distance must be between 0 and 10,000 m.')
  return Math.round(value)
}
export const formatLength = (mm: number, unit: 'metric' | 'imperial' = 'metric'): string => {
  if (unit === 'imperial') {
    const inches = Math.round(mm / 25.4 * 10) / 10
    const feet = Math.floor(inches / 12)
    return `${feet}′ ${+(inches - feet * 12).toFixed(1)}″`
  }
  return mm >= 1000 ? `${+(mm / 1000).toFixed(3)} m` : `${Math.round(mm)} mm`
}
