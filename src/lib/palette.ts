/** Palette values for canvas drawing, mirroring the CSS custom properties. */
export const palette = {
  ivory: '#F5F1E8',
  forest: '#193C32',
  ink: '#202521',
  vermilion: '#D96B4B',
  sage: '#A8B8A5',
  tape: '#E6BD60',
}

export function cx(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(' ')
}
