// All scientific constants and assumptions live here so they are easy to audit.
// Every number is tagged: 'reference' (published value), 'derived' (arithmetic on published values)
// or 'assumption' (a documented modelling choice; shown to the user and, where sensible, editable).

export const REFERENCES = [
  { id: 'efsa2010', text: 'EFSA Panel on Dietetic Products, Nutrition and Allergies (NDA). Scientific Opinion on Dietary Reference Values for water. EFSA Journal 2010;8(3):1459.', url: 'https://www.efsa.europa.eu/en/press/news/nda100326' },
  { id: 'iom2005', text: 'Institute of Medicine. Dietary Reference Intakes for Water, Potassium, Sodium, Chloride, and Sulfate. National Academies Press, 2005.', url: 'https://www.nationalacademies.org/news/report-sets-dietary-intake-levels-for-water-salt-and-potassium-to-maintain-health-and-reduce-chronic-disease-risk' },
  { id: 'armstrong2018', text: 'Armstrong LE, Johnson EC. Water intake, water balance, and the elusive daily water requirement. Nutrients 2018;10(12):1928.' },
  { id: 'yamada2022', text: 'Yamada Y, et al. Variation in human water turnover associated with environmental and lifestyle factors. Science 2022;378:909–915.' },
  { id: 'nrc1989', text: 'National Research Council. Recommended Dietary Allowances, 10th ed. National Academies Press, 1989 (about 1 mL of water per kcal of energy expenditure).' },
  { id: 'acsm2007', text: 'Sawka MN, et al. American College of Sports Medicine position stand: Exercise and fluid replacement. Med Sci Sports Exerc 2007;39(2):377–390.', url: 'https://pubmed.ncbi.nlm.nih.gov/17277604/' },
  { id: 'nata2017', text: 'McDermott BP, et al. National Athletic Trainers\' Association position statement: Fluid replacement for the physically active. J Athl Train 2017;52(9):877–895.', url: 'https://pubmed.ncbi.nlm.nih.gov/28985128/' },
  { id: 'ehsc2015', text: 'Hew-Butler T, et al. Statement of the Third International Exercise-Associated Hyponatremia Consensus Development Conference, Carlsbad, California, 2015. Clin J Sport Med 2015;25(4):303–320.' },
  { id: 'cheuvront2014', text: 'Cheuvront SN, Kenefick RW. Dehydration: physiology, assessment, and performance effects. Compr Physiol 2014;4(1):257–285 (body-mass change as a measure of acute fluid loss; about 1 kg ≈ 1 L).' },
  { id: 'baker2017', text: 'Baker LB. Sweating rate and sweat sodium concentration in athletes: a review of methodology and intra/interindividual variability. Sports Med 2017;47(Suppl 1):111–128.' },
  { id: 'baker2016', text: 'Baker LB, et al. Normative data for regional sweat sodium concentration and whole-body sweating rate in athletes. J Sports Sci 2016;34(4):358–368.' },
  { id: 'gagnon2013', text: 'Gagnon D, Jay O, Kenny GP. The evaporative requirement for heat balance determines whole-body sweat rate during exercise under conditions permitting full evaporation. J Physiol 2013;591(11):2925–2935.' },
  { id: 'greenleaf1992', text: 'Greenleaf JE. Problem: thirst, drinking behavior, and involuntary dehydration. Med Sci Sports Exerc 1992;24(6):645–656.' },
  { id: 'ainsworth2011', text: 'Ainsworth BE, et al. 2011 Compendium of Physical Activities: a second update of codes and MET values. Med Sci Sports Exerc 2011;43(8):1575–1581.' },
  { id: 'maughan2016', text: 'Maughan RJ, et al. A randomized trial to assess the potential of different beverages to affect hydration status: development of a beverage hydration index. Am J Clin Nutr 2016;103(3):717–723.' },
  { id: 'dubois1916', text: 'Du Bois D, Du Bois EF. A formula to estimate the approximate surface area if height and weight be known. Arch Intern Med 1916;17:863–871.' }
];

// ---- Baseline (total water, i.e. drinking water + other beverages + water in food) ----
export const EFSA_AI_ML = { female: 2000, male: 2500 };           // reference: EFSA 2010, adults
export const EFSA_AI_ML_UNSPECIFIED = (EFSA_AI_ML.female + EFSA_AI_ML.male) / 2; // derived
// Approximate EFSA reference adult body weights (assumption: used only to scale for body size)
export const REF_WEIGHT_KG = { female: 58.5, male: 68.1, unspecified: 63.3 };
export const SIZE_EXPONENT = 0.75;                                 // assumption: metabolic (allometric) scaling
export const SIZE_FACTOR_MIN = 0.85;                               // assumption: cap, AI is a population value
export const SIZE_FACTOR_MAX = 1.15;

// Daily-life activity level (outside planned exercise). EFSA's AI assumes a physical activity level (PAL) of 1.6.
// Extra water for higher PALs is derived: (PAL-1.6) x ~1,500 kcal basal x ~1 mL/kcal (NRC 1989) x 0.5 (conservative; assumption).
export const ACTIVITY_LEVELS = [
  { id: 'sedentary', label: 'Mostly sitting', hint: 'Desk work, little walking', addMl: 0 },
  { id: 'light', label: 'Light', hint: 'Some walking or standing', addMl: 0 },
  { id: 'moderate', label: 'Moderate', hint: 'On your feet much of the day', addMl: 0 },
  { id: 'active', label: 'Active', hint: 'Physically demanding days', addMl: 150 },
  { id: 'veryActive', label: 'Very active', hint: 'Heavy manual work all day', addMl: 300 }
];

// Planned exercise already assumed inside the reference value (assumption, editable in settings).
export const EXERCISE_SWEAT_IN_REFERENCE_ML = 250;
export const TYPICAL_SESSION_SWEAT_ML = 500;   // assumption: ~45 min moderate session, used for habit estimate
export const MAX_SESSIONS_PER_WEEK = 7;

export const WORK_ENVIRONMENTS = [
  { id: 'indoor', label: 'Mostly indoors' },
  { id: 'mixed', label: 'Indoors and outdoors' },
  { id: 'outdoor', label: 'Mostly outdoors' }
];

// ---- Sweat model (heat balance) ----
export const KCAL_PER_H_TO_W = 1.163;
export const LATENT_HEAT_KJ_PER_L = 2426;      // reference: latent heat of vaporisation of sweat near skin temperature
export const SKIN_TEMP_C = 35;                 // assumption: mean skin temperature during exercise
export const H_DRY = { indoor: 6, outdoor: 7 }; // assumption: clothed dry heat transfer coefficient, W/m²/K
export const RESP_HEAT_FRACTION = 0.08;        // assumption: respiratory heat loss as a share of metabolic heat
// Evaporative capacity: he = Lewis relation (16.5 x hc), hc = 8.3 v^0.6, clothing permeability index 0.4,
// relative air speed v = max(0.3, 0.35 x MET) m/s because moving creates airflow (all assumptions).
export const EVAP_COEFF_BASE = 55;             // = 16.5 x 8.3 x 0.4, W/m²/kPa at v = 1 m/s
export const AIR_SPEED_PER_MET = 0.35;
export const MIN_AIR_SPEED = 0.3;
export const MIN_ENV_RATE_LH = 0.05;           // heat effects smaller than 50 mL/h are below the model's uncertainty and ignored
export const REFERENCE_CONDITIONS = { tempC: 22, rh: 50 };
export const MAX_SWEAT_RATE_LH = 2.0;          // upper bound; typical athlete range is ~0.5–2.0 L/h (Baker 2017)

// Intensity → MET (rounded from the 2011 Compendium), mechanical efficiency (share of energy that leaves as external work)
export const ACTIVITY_TYPES = [
  { id: 'walking', label: 'Walking', met: { light: 2.8, moderate: 3.8, vigorous: 5.0 }, eff: 0 },
  { id: 'running', label: 'Running', met: { light: 7.0, moderate: 9.8, vigorous: 12.3 }, eff: 0 },
  { id: 'cycling', label: 'Cycling', met: { light: 4.0, moderate: 8.0, vigorous: 10.0 }, eff: 0.2 },
  { id: 'swimming', label: 'Swimming', met: { light: 4.8, moderate: 5.8, vigorous: 9.8 }, eff: 0, immersed: true,
    fixedRateLh: { light: 0.15, moderate: 0.3, vigorous: 0.45 } },
  { id: 'tennis', label: 'Tennis', met: { light: 5.0, moderate: 7.3, vigorous: 8.0 }, eff: 0 },
  { id: 'gym', label: 'Gym workout', met: { light: 3.5, moderate: 5.0, vigorous: 6.0 }, eff: 0 },
  { id: 'custom', label: 'Other (custom)', met: { light: 3.0, moderate: 5.5, vigorous: 8.0 }, eff: 0, custom: true }
];
export const INTENSITIES = [
  { id: 'light', label: 'Light', hint: 'Can talk easily' },
  { id: 'moderate', label: 'Moderate', hint: 'Can talk in short sentences' },
  { id: 'vigorous', label: 'Vigorous', hint: 'Hard to talk' }
];
// Outdoor, non-exercise exposure is modelled as light activity.
export const EXPOSURE_MET = 2.0;

// ---- Target engine defaults ----
export const DEFAULT_CALC_PREFS = {
  scaleBySize: true,
  customBaselineMl: null,        // user override of the calculated baseline
  addFraction: 0.75,             // share of estimated extra sweat loss added to the target (Greenleaf 1992: voluntary intake tends to replace roughly two-thirds)
  maxExtraMl: 2000,              // safety cap on all adjustments combined
  exerciseAllowanceMl: null      // null = derive from profile
};
export const ABS_TARGET_MIN_ML = 800;
export const ABS_TARGET_MAX_ML = 6000;

// ---- Logging safety guards ----
export const SINGLE_ENTRY_WARN_ML = 1500;
export const HOURLY_WARN_ML = 1000;
