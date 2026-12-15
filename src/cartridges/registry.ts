import type { CartridgeManifest } from '../types/tessyr';
import { CHRONO_GLITCH_MANIFEST } from './chronoGlitch';
import { CIRCUIT_ZERO_MANIFEST } from './circuitZero';
import { ERROR_LEDGER_MANIFEST } from './errorLedger';
import { FORMULA_WEB_MANIFEST } from './formulaWeb';
import { LOGIC_SIEGE_MANIFEST } from './logicSiege';
import { OMNI_PULSE_MANIFEST } from './omniPulse';
import { OPTICS_BENCH_MANIFEST } from './opticsBench';
import { SDK_SELFTEST_MANIFEST } from './sdkSelfTest';
import { STOICH_CORE_MANIFEST } from './stoichCore';
import { TRAP_PACK_01_MANIFEST } from './trapPack01';
import { VECTOR_BREACH_MANIFEST } from './vectorBreach';

export const STARTER_CARTRIDGES: CartridgeManifest[] = [
  SDK_SELFTEST_MANIFEST,
  VECTOR_BREACH_MANIFEST,
  FORMULA_WEB_MANIFEST,
  ERROR_LEDGER_MANIFEST,
  CIRCUIT_ZERO_MANIFEST,
  TRAP_PACK_01_MANIFEST,
  LOGIC_SIEGE_MANIFEST,
  STOICH_CORE_MANIFEST,
  CHRONO_GLITCH_MANIFEST,
  OMNI_PULSE_MANIFEST,
  OPTICS_BENCH_MANIFEST,
];

export const CARTRIDGE_BY_ID: Record<string, CartridgeManifest> = Object.fromEntries(
  STARTER_CARTRIDGES.map((c) => [c.id, c]),
);

export function getCartridgeForNode(cartridgeId: string): CartridgeManifest | undefined {
  return CARTRIDGE_BY_ID[cartridgeId];
}
