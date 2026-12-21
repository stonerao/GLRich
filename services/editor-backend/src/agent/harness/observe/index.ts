export { AgentTracer } from './trace';
export type { ToolSpan, TraceSummary, TracerOptions, TurnSpan } from './trace';

export {
  FAUX_FIXTURE_VERSION,
  FauxRecorder,
  createFauxProvider,
  createKeyedFauxProvider,
  fingerprintInput,
} from './faux-provider';
export type {
  FauxFixture,
  FauxProvider,
  FauxProviderOptions,
  KeyedFauxScript,
} from './faux-provider';

export {
  assertDeterministic,
  assertTrajectory,
  describeViolations,
  summarizeTrajectory,
} from './eval';
export type {
  TrajectoryExpectation,
  TrajectoryObservation,
  TrajectoryViolation,
} from './eval';
