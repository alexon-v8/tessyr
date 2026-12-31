export interface ActivityMeta {
  title: string;
  subject: string;
  category: 'game' | 'drill' | 'lab' | 'tool';
  estMinutes: number;
  difficulty: 1 | 2 | 3;
  summary: string;
  keyFormulas: string[];
  intuition: string[];
  quickCheck: string;
  creatorOnly?: boolean;
}

export const ACTIVITY_META: Record<string, ActivityMeta> = {
  'vector-breach': {
    title: 'Vector Breach',
    subject: 'Physics',
    category: 'game',
    estMinutes: 5,
    difficulty: 2,
    summary:
      'Break enemy shields by aiming projectile launches with exact velocity and angle decomposition.',
    keyFormulas: [
      'vx = v·cos(θ)',
      'vy = v·sin(θ)',
      'R = (v²·sin(2θ)) / g',
      'y = vy·t − ½g·t²',
    ],
    intuition: [
      'Horizontal and vertical motion are completely independent: gravity only pulls vertically.',
      'For the same speed, 45° maximizes horizontal range on level ground.',
      'Complementary angles (like 30° and 60°) land at the same range but with different flight times.',
    ],
    quickCheck:
      'If you double launch speed v while keeping the same angle θ, how does horizontal range R change?',
  },
  'formula-web': {
    title: 'Formula Web',
    subject: 'Physics & Math',
    category: 'drill',
    estMinutes: 4,
    difficulty: 2,
    summary:
      'Connect known variables to your target unknown by chaining the right algebraic and physics equations.',
    keyFormulas: [
      'v = u + at',
      'K = ½mv²',
      'U = mgh',
      'x = (−b ± √(b² − 4ac)) / (2a)',
    ],
    intuition: [
      'Start by listing what you know and circling the single variable you need to isolate.',
      'When time is missing from a motion problem, reach for v² = u² + 2as or Energy Conservation.',
      'Check units on both sides — mismatched dimensions immediately catch algebra slips.',
    ],
    quickCheck:
      'Which equation connects u, v, a, and displacement s without needing time t?',
  },
  'circuit-zero': {
    title: 'Circuit Zero',
    subject: 'Physics',
    category: 'lab',
    estMinutes: 6,
    difficulty: 2,
    summary:
      'Balance resistors and voltage rails in live DC circuits without blowing the fuse.',
    keyFormulas: [
      'V = I·R',
      'P = I·V = I²·R',
      'R_series = R1 + R2',
      '1/R_parallel = 1/R1 + 1/R2',
    ],
    intuition: [
      'Adding a resistor in parallel always lowers total equivalent resistance because current gets an extra path.',
      'Voltage is shared across series components, while current is shared across parallel branches.',
      'A direct wire across a battery (R → 0) causes a huge current spike and power surge.',
    ],
    quickCheck:
      'Two 10 Ω resistors are wired in parallel across a 10 V battery. What is the total current?',
  },
  'optics-bench': {
    title: 'Optics Bench',
    subject: 'Physics',
    category: 'lab',
    estMinutes: 5,
    difficulty: 2,
    summary:
      'Drag objects and focal lengths on a live thin-lens ray tracer to predict real and virtual images.',
    keyFormulas: [
      '1/f = 1/u + 1/v',
      'm = −v / u',
      'n₁·sin(θ₁) = n₂·sin(θ₂)',
    ],
    intuition: [
      'An object placed inside the focal length (u < f) of a converging lens produces an upright, magnified virtual image.',
      'At u = 2f, the image forms at v = 2f with exact same size (inverted).',
      'Rays entering a denser medium (higher n) bend toward the surface normal.',
    ],
    quickCheck:
      'If an object sits at u = 2f from a converging lens, where does the image form?',
  },
  'logic-siege': {
    title: 'Logic Siege',
    subject: 'Computer Science',
    category: 'game',
    estMinutes: 5,
    difficulty: 2,
    summary:
      'Defend the core by routing binary packet streams through AND, XOR, and NAND logic gates.',
    keyFormulas: [
      'AND: A & B',
      'OR: A | B',
      'XOR: A ^ B',
      '!(A & B) = !A | !B',
    ],
    intuition: [
      'XOR outputs 1 only when the two inputs differ — great for toggling bits with a key.',
      'NAND only outputs 0 when both inputs are 1, making it universal for building any gate.',
      "De Morgan's Laws let you flip AND/OR structures by inverting both inputs and outputs.",
    ],
    quickCheck:
      'What does (1 XOR 0) NAND 1 evaluate to?',
  },
  'stoich-core': {
    title: 'Stoich Core',
    subject: 'Chemistry',
    category: 'game',
    estMinutes: 6,
    difficulty: 3,
    summary:
      'Prevent reactor runaway by balancing chemical coefficients and identifying the limiting reagent.',
    keyFormulas: [
      'n = m / M',
      'Atoms_left = Atoms_right',
      'Yield = (Actual / Theoretical) × 100%',
    ],
    intuition: [
      'Balance elements that appear in only one reactant and one product first; save H and O for last.',
      'The limiting reagent is the reactant that runs out first based on mole ratios, not raw mass.',
      'Never change subscripts inside a chemical formula — only adjust coefficients in front.',
    ],
    quickCheck:
      'In 2H₂ + O₂ → 2H₂O, if you start with 3 mol H₂ and 2 mol O₂, which is the limiting reagent?',
  },
  'chrono-glitch': {
    title: 'Chrono Glitch',
    subject: 'Science & History',
    category: 'game',
    estMinutes: 4,
    difficulty: 1,
    summary:
      'Spot the out-of-order anomaly across historical timelines and biological pathways before time runs out.',
    keyFormulas: [
      'Cause → Mechanism → Effect',
      'Order events chronologically',
    ],
    intuition: [
      'Anchor on well-known milestone steps first, then check whether adjacent steps depend on each other.',
      'In biological pathways, verify energy inputs (like ATP) occur before downstream synthesis steps.',
      'Eliminate clearly misplaced extremes quickly so you can focus on subtle swaps.',
    ],
    quickCheck:
      'Which step in cellular respiration yields the majority of ATP: glycolysis or oxidative phosphorylation?',
  },
  'trap-pack-01': {
    title: 'Trap Pack 01',
    subject: 'Physics & Math',
    category: 'drill',
    estMinutes: 3,
    difficulty: 2,
    summary:
      'Fast recall gauntlet targeting common exam traps like sign flips, unit errors, and boundary cases.',
    keyFormulas: [
      'Check signs (+ / −)',
      'Convert units to SI (m, s, kg)',
      'Verify limiting cases',
    ],
    intuition: [
      'Pause for 2 seconds to check whether the question asks for speed (scalar) or velocity (vector).',
      'Watch negative signs inside parentheses: −(−b) becomes +b.',
      'Plugging in 0 or very large values quickly reveals if an answer makes physical sense.',
    ],
    quickCheck:
      'Does a ball thrown straight up have zero acceleration at its highest point?',
  },
  'error-ledger': {
    title: 'Error Ledger',
    subject: 'Study Skills',
    category: 'tool',
    estMinutes: 3,
    difficulty: 1,
    summary:
      'Log tricky mistakes with root-cause tags so you fix repeating patterns before exam day.',
    keyFormulas: [
      'Mistake → Root Cause → Fix Rule',
    ],
    intuition: [
      'Tagging errors as Sign Flip, Concept Gap, Misread, or Time Crunch turns vague frustration into concrete habits.',
      'Reviewing two open mistakes before practice prevents repeating the same slip.',
      'Mark an entry mastered only after solving a fresh problem of the same pattern cleanly.',
    ],
    quickCheck:
      'Which mistake pattern costs you the most marks right now: sign flips, misreads, or concept gaps?',
  },
  'omni-pulse': {
    title: 'Omni Pulse',
    subject: 'Focus',
    category: 'tool',
    estMinutes: 15,
    difficulty: 1,
    summary:
      'Offline exam split-timer paired with Web Audio brown noise and 40 Hz focus tones.',
    keyFormulas: [
      'Target pace = Total Time / Questions',
      '25 min focus / 5 min break',
    ],
    intuition: [
      'Brown noise masks sharp background distractions without distracting lyrics or beats.',
      'Tracking splits keeps you from spending 10 minutes stuck on a single 2-point problem.',
      'Short deliberate breaks consolidate recall better than nonstop cramming.',
    ],
    quickCheck:
      'In a 60-minute exam with 30 equal questions, what is your split target per question?',
  },
  'sdk-selftest': {
    title: 'SDK Self-Test',
    subject: 'Creator Tools',
    category: 'tool',
    estMinutes: 2,
    difficulty: 1,
    summary:
      'Developer diagnostic cartridge verifying HubSDK lifecycle, KV storage, and mastery submission.',
    keyFormulas: ['HubSDK.lifecycle.ready()', 'HubSDK.mastery.submitAttempt()'],
    intuition: [
      'Used in Creator Mode to verify sandbox iframe communication and persistence.',
      'Checks that solve timing meets anti-cheat thresholds and Merkle receipts append cleanly.',
    ],
    quickCheck: 'Which HubSDK call signals the host that the cartridge UI has finished loading?',
    creatorOnly: true,
  },
};

const FALLBACK_META: ActivityMeta = {
  title: 'Study Activity',
  subject: 'General',
  category: 'drill',
  estMinutes: 5,
  difficulty: 1,
  summary: 'Interactive offline study activity.',
  keyFormulas: [],
  intuition: ['Read the prompt carefully and verify units before submitting.'],
  quickCheck: 'What known values are given in the problem?',
};

export function getActivityMeta(cartridgeId: string): ActivityMeta {
  const key = cartridgeId.replace(/^devteam\./, '');
  return (
    ACTIVITY_META[key] ??
    ACTIVITY_META[cartridgeId] ?? {
      ...FALLBACK_META,
      title: key
        .split('-')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' '),
    }
  );
}
