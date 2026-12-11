import type { MuscleGroup } from './types'

/**
 * The standard exercise list loaded on first start. Names live in the
 * translation files under `exercise.<key>`; the keys must never change,
 * because stored exercises refer to them.
 */
export const BUILTIN_EXERCISES: readonly { key: string; muscleGroup: MuscleGroup }[] = [
  // chest
  { key: 'benchPress', muscleGroup: 'chest' },
  { key: 'inclineBenchPress', muscleGroup: 'chest' },
  { key: 'dumbbellBenchPress', muscleGroup: 'chest' },
  { key: 'inclineDumbbellPress', muscleGroup: 'chest' },
  { key: 'dumbbellFly', muscleGroup: 'chest' },
  { key: 'cableCrossover', muscleGroup: 'chest' },
  { key: 'pecDeck', muscleGroup: 'chest' },
  // back
  { key: 'deadlift', muscleGroup: 'back' },
  { key: 'latPulldown', muscleGroup: 'back' },
  { key: 'barbellRow', muscleGroup: 'back' },
  { key: 'dumbbellRow', muscleGroup: 'back' },
  { key: 'seatedCableRow', muscleGroup: 'back' },
  { key: 'tBarRow', muscleGroup: 'back' },
  { key: 'shrug', muscleGroup: 'back' },
  // legs
  { key: 'squat', muscleGroup: 'legs' },
  { key: 'frontSquat', muscleGroup: 'legs' },
  { key: 'hackSquat', muscleGroup: 'legs' },
  { key: 'legPress', muscleGroup: 'legs' },
  { key: 'bulgarianSplitSquat', muscleGroup: 'legs' },
  { key: 'romanianDeadlift', muscleGroup: 'legs' },
  { key: 'legExtension', muscleGroup: 'legs' },
  { key: 'lyingLegCurl', muscleGroup: 'legs' },
  { key: 'seatedLegCurl', muscleGroup: 'legs' },
  { key: 'hipThrust', muscleGroup: 'legs' },
  { key: 'hipAbduction', muscleGroup: 'legs' },
  { key: 'hipAdduction', muscleGroup: 'legs' },
  { key: 'standingCalfRaise', muscleGroup: 'legs' },
  { key: 'seatedCalfRaise', muscleGroup: 'legs' },
  // shoulders
  { key: 'overheadPress', muscleGroup: 'shoulders' },
  { key: 'dumbbellShoulderPress', muscleGroup: 'shoulders' },
  { key: 'lateralRaise', muscleGroup: 'shoulders' },
  { key: 'frontRaise', muscleGroup: 'shoulders' },
  { key: 'rearDeltFly', muscleGroup: 'shoulders' },
  { key: 'uprightRow', muscleGroup: 'shoulders' },
  // arms
  { key: 'barbellCurl', muscleGroup: 'arms' },
  { key: 'alternatingDumbbellCurl', muscleGroup: 'arms' },
  { key: 'hammerCurl', muscleGroup: 'arms' },
  { key: 'preacherCurl', muscleGroup: 'arms' },
  { key: 'tricepsPushdown', muscleGroup: 'arms' },
  { key: 'skullCrusher', muscleGroup: 'arms' },
  { key: 'overheadTricepsExtension', muscleGroup: 'arms' },
  { key: 'closeGripBenchPress', muscleGroup: 'arms' },
  { key: 'ezBarCurl', muscleGroup: 'arms' },
  { key: 'machinePreacherCurl', muscleGroup: 'arms' },
  { key: 'cableHammerCurl', muscleGroup: 'arms' },
  { key: 'inclineDumbbellCurl', muscleGroup: 'arms' },
  { key: 'cableSkullCrusher', muscleGroup: 'arms' },
  { key: 'cableOverheadTricepsExtension', muscleGroup: 'arms' },
  { key: 'ropePushdown', muscleGroup: 'arms' },
  // core
  { key: 'cableCrunch', muscleGroup: 'core' },
]
