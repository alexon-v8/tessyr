import type { CartridgeManifest } from '../types/tessyr';
import { CIRCUIT_ZERO_MANIFEST } from './circuitZero';
import { ERROR_LEDGER_MANIFEST } from './errorLedger';
import { FORMULA_WEB_MANIFEST } from './formulaWeb';
import { SDK_SELFTEST_MANIFEST } from './sdkSelfTest';
import { VECTOR_BREACH_MANIFEST } from './vectorBreach';

export const STARTER_CARTRIDGES: CartridgeManifest[] = [
  SDK_SELFTEST_MANIFEST,
  VECTOR_BREACH_MANIFEST,
  FORMULA_WEB_MANIFEST,
  ERROR_LEDGER_MANIFEST,
  CIRCUIT_ZERO_MANIFEST,
];

export const CARTRIDGE_BY_ID: Record<string, CartridgeManifest> = Object.fromEntries(
  STARTER_CARTRIDGES.map((c) => [c.id, c]),
);

export function getCartridgeForNode(cartridgeId: string): CartridgeManifest | undefined {
  return CARTRIDGE_BY_ID[cartridgeId];
}
