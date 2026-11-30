// Evaluation set for voice note -> work order extraction.
// Each case: a transcript as a technician might say it (messy on purpose) and the fields a correct extraction holds.
// Only fields listed under `expect` are scored; leave a field out when the transcript does not state it.
// Add a case for every real-world miss; never delete a case to make the suite pass.
import type { WheelPosition } from '../domain/types';

export interface ExpectedWheel {
  position?: WheelPosition;
  installedSize?: string;
  torqueFtLb?: number;
  removedTread32?: number;
  action?: 'replace' | 'repair' | 'inspect' | 'rotate';
  casingOk?: boolean;
}

export interface EvalCase {
  id: string;
  lang: 'en' | 'fr';
  note: string;            // why this case exists
  transcript: string;
  expect: { unit?: string; roadCall?: boolean; labourHours?: number; wheels?: ExpectedWheel[] };
}

const steer = (side: 'left' | 'right'): WheelPosition => ({ axle: 'steer', side });
const drive = (side: 'left' | 'right', pos?: 'inner' | 'outer'): WheelPosition => (pos ? { axle: 'drive', side, pos } : { axle: 'drive', side });
const trailer = (side: 'left' | 'right', pos?: 'inner' | 'outer'): WheelPosition => (pos ? { axle: 'trailer', side, pos } : { axle: 'trailer', side });

export const CASES: EvalCase[] = [
  { id: 'en-basic-steer', lang: 'en', note: 'baseline', transcript: 'Unit 4521, steer left. Came off at 6/32, casing looks good. Put on a new 11R22.5, torqued to 450. Road call, hour and a half.',
    expect: { unit: '4521', roadCall: true, labourHours: 1.5, wheels: [{ position: steer('left'), removedTread32: 6, casingOk: true, installedSize: '11R22.5', torqueFtLb: 450, action: 'replace' }] } },
  { id: 'en-drive-outer', lang: 'en', note: 'dual position', transcript: 'Truck T-214. Drive right outer blew out. New 295/75R22.5 on, torqued to 475 star pattern. About two hours.',
    expect: { unit: 'T-214', labourHours: 2, wheels: [{ position: drive('right', 'outer'), installedSize: '295/75R22.5', torqueFtLb: 475, action: 'replace' }] } },
  { id: 'en-trailer-inner', lang: 'en', note: 'trailer inner dual', transcript: 'Unit 5310 trailer left inner, put on an 11R24.5, torqued to 500. Service call.',
    expect: { unit: '5310', roadCall: true, wheels: [{ position: trailer('left', 'inner'), installedSize: '11R24.5', torqueFtLb: 500 }] } },
  { id: 'en-repair', lang: 'en', note: 'repair, no new tire', transcript: 'Unit 330, drive left outer had a nail, patched it and torqued to 475. Half an hour.',
    expect: { unit: '330', labourHours: 0.5, wheels: [{ position: drive('left', 'outer'), action: 'repair', torqueFtLb: 475 }] } },
  { id: 'en-two-wheels', lang: 'en', note: 'two positions in one note', transcript: 'Unit 77. Steer right came off at 5/32, new 11R22.5 on, torqued to 475. Steer left also replaced with 11R22.5, torqued to 475.',
    expect: { unit: '77', wheels: [{ position: steer('right'), removedTread32: 5, installedSize: '11R22.5', torqueFtLb: 475 }, { position: steer('left'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'en-filler-words', lang: 'en', note: 'filler and noise words', transcript: 'Uh okay so unit 912, um, the steer, right side, uh, new 11R22.5 went on, torqued to, uh, 475. Yeah.',
    expect: { unit: '912', wheels: [{ position: steer('right'), installedSize: '11R22.5' }] } },
  { id: 'en-torque-words', lang: 'en', note: 'torque said in words: must NOT guess a number', transcript: 'Unit 401, drive left outer, new 11R22.5, torqued to four seventy five.',
    expect: { unit: '401', wheels: [{ position: drive('left', 'outer'), installedSize: '11R22.5' }] } },
  { id: 'en-low-torque-misheard', lang: 'en', note: 'ASR heard 45: extractor must keep 45 exactly so the spec check flags it', transcript: 'Unit 215, steer left, new 11R22.5 torqued to 45.',
    expect: { unit: '215', wheels: [{ position: steer('left'), installedSize: '11R22.5', torqueFtLb: 45 }] } },
  { id: 'en-driver-side', lang: 'en', note: 'driver side = left', transcript: 'Unit 600, drive axle driver side inner, swapped it for an 11R22.5, torqued to 475.',
    expect: { unit: '600', wheels: [{ position: drive('left', 'inner'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'en-passenger-side', lang: 'en', note: 'passenger side = right', transcript: 'Unit 601. Steer passenger side, new 315/80R22.5, torqued to 500.',
    expect: { unit: '601', wheels: [{ position: steer('right'), installedSize: '315/80R22.5', torqueFtLb: 500 }] } },
  { id: 'en-no-unit', lang: 'en', note: 'unit missing: must be flagged, not invented', transcript: 'Steer left, new 11R22.5, torqued to 475. Road call.',
    expect: { roadCall: true, wheels: [{ position: steer('left'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'en-decimal-hours', lang: 'en', note: 'decimal hours', transcript: 'Unit 88, trailer right outer, new 11R22.5, torqued to 475. 2.5 hours.',
    expect: { unit: '88', labourHours: 2.5, wheels: [{ position: trailer('right', 'outer'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'fr-basic', lang: 'fr', note: 'baseline French', transcript: 'Unité 4521, directrice gauche. Sortie à 6/32, carcasse correcte. Pneu neuf 11R22.5, serré à 450. Appel de service, une heure et demie.',
    expect: { unit: '4521', roadCall: true, labourHours: 1.5, wheels: [{ position: steer('left'), removedTread32: 6, casingOk: true, installedSize: '11R22.5', torqueFtLb: 450 }] } },
  { id: 'fr-motrice', lang: 'fr', note: 'drive in French', transcript: 'Camion 7788, motrice droite extérieure, pneu 11R22.5 posé, serré à 475. Deux heures.',
    expect: { unit: '7788', labourHours: 2, wheels: [{ position: drive('right', 'outer'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'fr-remorque', lang: 'fr', note: 'trailer in French', transcript: 'Unité 5502, remorque gauche intérieure, réparation, serré à 475.',
    expect: { unit: '5502', wheels: [{ position: trailer('left', 'inner'), action: 'repair', torqueFtLb: 475 }] } },
  { id: 'fr-codeswitch', lang: 'fr', note: 'French with English terms', transcript: 'Unité 3301, steer droite, j\'ai mis un 11R22.5, torqued à 475. Road call.',
    expect: { unit: '3301', roadCall: true, wheels: [{ position: steer('right'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'fr-demi-heure', lang: 'fr', note: 'half hour in French', transcript: 'Unité 41, directrice droite, réparé, serré à 475. Une demi-heure.',
    expect: { unit: '41', labourHours: 0.5, wheels: [{ position: steer('right'), action: 'repair', torqueFtLb: 475 }] } },
  { id: 'en-size-comma', lang: 'en', note: 'size spoken with comma decimal', transcript: 'Unit 920, steer left, new 11R22,5 torqued to 475.',
    expect: { unit: '920', wheels: [{ position: steer('left'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'en-tread-only', lang: 'en', note: 'inspection reading only', transcript: 'Unit 230, drive left inner is down to 4/32, recommend replacing next visit.',
    expect: { unit: '230', wheels: [{ position: drive('left', 'inner'), removedTread32: 4 }] } },
  { id: 'en-unit-prefix', lang: 'en', note: 'letter prefix unit', transcript: 'Tractor MH-341, steer right flat, new 11R22.5, torqued to 475. Road call.',
    expect: { unit: 'MH-341', roadCall: true, wheels: [{ position: steer('right'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'en-high-torque', lang: 'en', note: 'over-torque must be kept exactly for the spec check', transcript: 'Unit 515, steer left, new 11R22.5, torqued to 600.',
    expect: { unit: '515', wheels: [{ position: steer('left'), installedSize: '11R22.5', torqueFtLb: 600 }] } },
  { id: 'en-roadside', lang: 'en', note: 'roadside = road call', transcript: 'Roadside on the 401, unit 214, drive right outer, new 11R22.5, torqued to 475.',
    expect: { unit: '214', roadCall: true, wheels: [{ position: drive('right', 'outer'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
  { id: 'en-three-hours', lang: 'en', note: 'hours in words', transcript: 'Unit 61, trailer left outer and inner, both replaced with 11R22.5, torqued to 475. Three hours.',
    expect: { unit: '61', labourHours: 3 } },
  { id: 'en-casing-scrap', lang: 'en', note: 'scrap casing must not be marked ok', transcript: 'Unit 77, steer left, casing is scrap, sidewall damage. New 11R22.5, torqued to 475.',
    expect: { unit: '77', wheels: [{ position: steer('left'), installedSize: '11R22.5', torqueFtLb: 475 }] } },
];
