export {
  scanReactTree,
  topologicalSortWithDepth,
  toManifest,
  formatMigrationTable,
  REACT_HOOKS,
  REACT_ECOSYSTEM_PACKAGES,
  type ScanResult,
  type ScannedFile,
  type ScanOptions,
  type MigrationHints,
  type ReactHook,
  type ReactEcosystemPackage,
} from "./scanner.js";

export {
  SOLID_2_BUILTIN_RULES,
  SOLID_1X_TRAPS,
  loadSolidSkills,
  getSolidRules,
  extractDiagnosticFixGuide,
  findSolid1xTraps,
  hasSingleArgCreateEffect,
  type LoadedSkills,
  type SolidRulesBundle,
  type TrapHit,
} from "./rules.js";

export {
  verifySolidProject,
  runRuntimeDiagnostics,
  parseTscOutput,
  parseEslintJson,
  extractDiagnosticCodes,
  type VerifyResult,
  type VerifyOptions,
  type RuntimeVerifyOptions,
  type TscError,
  type EslintError,
  type SolidRuntimeDiagnostic,
} from "./verifier.js";

export {
  runParityCheck,
  DEFAULT_VIEWPORTS,
  type ParityOptions,
  type ParityResult,
  type ParityViewport,
  type ViewportParityResult,
  type StyleMismatch,
} from "./parity.js";
