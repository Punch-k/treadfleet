// Structured torque specs (replaces "search the manufacturer PDFs" with an exact lookup).
// Values are the commonly published TMC RP 237 / wheel-maker ranges for commercial disc wheels, oiled threads.
// Each row cites its source; verify against the wheel manufacturer's current chart before production use.

export type MountSystem = 'hub-piloted-m22' | 'stud-piloted-3/4' | 'stud-piloted-1-1/8';

export interface TorqueSpec {
  system: MountSystem;
  label: string;
  minFtLb: number;
  maxFtLb: number;
  source: string;
}

export const TORQUE_SPECS: TorqueSpec[] = [
  { system: 'hub-piloted-m22', label: 'Hub-piloted, M22 x 1.5 flange nuts', minFtLb: 450, maxFtLb: 500, source: 'TMC RP 237 (verify with wheel manufacturer)' },
  { system: 'stud-piloted-3/4', label: 'Stud-piloted, 3/4"-16 ball-seat nuts', minFtLb: 450, maxFtLb: 500, source: 'TMC RP 237 (verify with wheel manufacturer)' },
  { system: 'stud-piloted-1-1/8', label: 'Stud-piloted, 1-1/8"-16 outer nuts', minFtLb: 450, maxFtLb: 500, source: 'TMC RP 237 (verify with wheel manufacturer)' },
];

export type TorqueCheck = { status: 'ok' | 'low' | 'high' | 'unknown-system'; spec?: TorqueSpec; message: string };

/** Exact per-system check. Never changes the value; the technician confirms or corrects it. */
export function checkTorque(valueFtLb: number, system: MountSystem | undefined): TorqueCheck {
  const spec = TORQUE_SPECS.find(s => s.system === system);
  if (!spec) return { status: 'unknown-system', message: 'Wheel mounting system not set for this unit: confirm torque against the wheel chart.' };
  if (valueFtLb < spec.minFtLb) return { status: 'low', spec, message: `${valueFtLb} ft-lb is below ${spec.minFtLb}-${spec.maxFtLb} for ${spec.label}.` };
  if (valueFtLb > spec.maxFtLb) return { status: 'high', spec, message: `${valueFtLb} ft-lb is above ${spec.minFtLb}-${spec.maxFtLb} for ${spec.label}.` };
  return { status: 'ok', spec, message: `Within ${spec.minFtLb}-${spec.maxFtLb} ft-lb (${spec.label}).` };
}
