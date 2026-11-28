/**
 * Deterministic demo script. These phrases are played as simulated input so
 * the full workflow can be shown without a microphone.
 */
export interface DemoPhrase {
  id: string
  label: string
  text: string
}

export const DEMO_SCRIPT: DemoPhrase[] = [
  { id: 'initial', label: 'Initial order', text: 'Asha tai ka blouse. Bust chhattis, kamar tees, sleeve sawa paanch.' },
  { id: 'correction', label: 'Correction', text: 'Sleeve saadhe paanch kar do.' },
  { id: 'ambiguous', label: 'Ambiguous', text: 'Paanch kar do.' },
  { id: 'remaining', label: 'Remaining', text: 'Hip unchaalis, shoulder chaudah, length pandrah, armhole saadhe solah.' },
  { id: 'confirm', label: 'Confirm', text: 'Theek hai, save karo.' },
]

/** One spoken value per point for the optional guided pass. */
export const GUIDED_SCRIPT: DemoPhrase[] = [
  { id: 'guided-bust', label: 'Bust', text: 'Chhattis.' },
  { id: 'guided-waist', label: 'Waist', text: 'Tees.' },
  { id: 'guided-hip', label: 'Hip', text: 'Unchaalis.' },
  { id: 'guided-shoulder', label: 'Shoulder', text: 'Chaudah.' },
  { id: 'guided-sleeve', label: 'Sleeve', text: 'Saadhe paanch.' },
  { id: 'guided-length', label: 'Length', text: 'Pandrah.' },
  { id: 'guided-armhole', label: 'Armhole', text: 'Saadhe solah.' },
]

/** Spoken answer to a clarification question. */
export const DEMO_ANSWER: DemoPhrase = { id: 'answer', label: 'Answer', text: 'Sleeve.' }
