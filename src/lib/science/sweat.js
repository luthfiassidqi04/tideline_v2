import {
  KCAL_PER_H_TO_W, LATENT_HEAT_KJ_PER_L, SKIN_TEMP_C, H_DRY, RESP_HEAT_FRACTION, EVAP_COEFF_BASE,
  AIR_SPEED_PER_MET, MIN_AIR_SPEED, MIN_ENV_RATE_LH,
  REFERENCE_CONDITIONS, MAX_SWEAT_RATE_LH, ACTIVITY_TYPES, EXPOSURE_MET
} from './constants.js';

/** Body surface area in m² (Du Bois & Du Bois 1916). */
export function bsaDuBois(weightKg, heightCm) {
  return 0.007184 * Math.pow(weightKg, 0.425) * Math.pow(heightCm, 0.725);
}

/** Saturation vapour pressure of water in kPa (Magnus/Tetens). */
export function satVapourPressureKPa(tempC) {
  return 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

/**
 * Whole-body sweat rate from a simple heat balance (Gagnon et al. 2013):
 *   evaporative requirement = metabolic heat − dry heat exchange − respiratory heat loss
 *   sweat rate ≈ evaporative requirement ÷ latent heat of vaporisation
 * Humidity is not used to inflate the estimate; it only sets the maximum evaporative capacity, and when the
 * requirement exceeds it we flag the estimate as a lower bound (sweat that drips off is not extra cooling).
 */
export function sweatRateLh({ met, efficiency = 0, weightKg, heightCm, tempC, rh, outdoor = false }) {
  const area = bsaDuBois(weightKg, heightCm);
  const metabolicW = met * weightKg * KCAL_PER_H_TO_W;
  const heatW = metabolicW * (1 - efficiency);
  const dryW = (outdoor ? H_DRY.outdoor : H_DRY.indoor) * area * (SKIN_TEMP_C - tempC); // negative when hotter than skin
  const respW = RESP_HEAT_FRACTION * metabolicW;
  const ereqW = Math.max(0, heatW - dryW - respW);
  const pa = (Math.min(100, Math.max(0, rh)) / 100) * satVapourPressureKPa(tempC);
  const airSpeed = Math.max(MIN_AIR_SPEED, AIR_SPEED_PER_MET * met);
  const emaxW = EVAP_COEFF_BASE * Math.pow(airSpeed, 0.6) * area * Math.max(0, satVapourPressureKPa(SKIN_TEMP_C) - pa);
  const rawLh = (ereqW * 3.6) / LATENT_HEAT_KJ_PER_L; // W → kJ/h → L/h
  const capped = rawLh > MAX_SWEAT_RATE_LH;
  return {
    rateLh: Math.min(MAX_SWEAT_RATE_LH, rawLh),
    ereqW, emaxW, areaM2: area,
    evapLimited: ereqW > emaxW && ereqW > 0,
    capped
  };
}

export function metFor(activity) {
  const type = ACTIVITY_TYPES.find(t => t.id === activity.type) || ACTIVITY_TYPES[ACTIVITY_TYPES.length - 1];
  if (type.custom && Number(activity.customMet) > 0) return Number(activity.customMet);
  return type.met[activity.intensity] ?? type.met.moderate;
}

export function durationMin(a) { return Math.max(0, (a.endTs - a.startTs) / 60000); }

/**
 * Estimate sweat loss for one activity. Priority: measured → user estimate → population model.
 * Returns sweatMl plus the part that would occur in reference conditions (refMl) and the extra due to the
 * logged environment (envMl) so the two can be shown separately without double counting.
 */
export function estimateActivitySweat(activity, body) {
  const mins = durationMin(activity);
  const hours = mins / 60;
  const flags = [];
  const m = activity.measured;
  if (m && Number.isFinite(m.preKg) && Number.isFinite(m.postKg) && m.preKg > 0 && m.postKg > 0) {
    const loss = (m.preKg - m.postKg) * 1000 + (m.fluidMl || 0) - (m.urineMl || 0);
    const sweatMl = Math.max(0, Math.round(loss));
    return {
      source: 'measured', confidence: 'measured', sweatMl, refMl: sweatMl, envMl: 0,
      rateLh: hours > 0 ? sweatMl / 1000 / hours : null, flags,
      explain: `(${m.preKg} − ${m.postKg}) kg × 1000 + ${m.fluidMl || 0} mL drunk − ${m.urineMl || 0} mL urine = ${sweatMl} mL (1 kg ≈ 1 L).`
    };
  }
  const est = activity.estimate;
  if (est && (Number(est.totalMl) > 0 || Number(est.rateLh) > 0)) {
    const sweatMl = Number(est.totalMl) > 0 ? Math.round(est.totalMl) : Math.round(est.rateLh * hours * 1000);
    return {
      source: 'estimated', confidence: 'your estimate', sweatMl, refMl: sweatMl, envMl: 0,
      rateLh: hours > 0 ? sweatMl / 1000 / hours : null, flags,
      explain: Number(est.totalMl) > 0 ? `Your estimate: ${sweatMl} mL.` : `Your estimate: ${est.rateLh} L/h × ${hours.toFixed(2)} h = ${sweatMl} mL.`
    };
  }

  // Population model
  const type = ACTIVITY_TYPES.find(t => t.id === activity.type);
  if (type?.immersed) {
    const rate = type.fixedRateLh[activity.intensity] ?? type.fixedRateLh.moderate;
    const sweatMl = Math.round(rate * hours * 1000);
    flags.push('immersed');
    return {
      source: 'modelled', confidence: 'population assumption (low)', sweatMl, refMl: sweatMl, envMl: 0, rateLh: rate, flags,
      explain: `Swimming: water cools the body, so the heat model is not used. Assumed ${rate} L/h × ${hours.toFixed(2)} h.`
    };
  }
  const outdoor = activity.environment === 'outdoor';
  const haveTemp = Number.isFinite(activity.tempC);
  const tempC = haveTemp ? activity.tempC : REFERENCE_CONDITIONS.tempC;
  const rh = Number.isFinite(activity.rh) ? activity.rh : REFERENCE_CONDITIONS.rh;
  const common = {
    met: metFor(activity), efficiency: type?.eff || 0, weightKg: body.weightKg, heightCm: body.heightCm, outdoor
  };
  const actual = sweatRateLh({ ...common, tempC, rh });
  const ref = sweatRateLh({ ...common, tempC: REFERENCE_CONDITIONS.tempC, rh: REFERENCE_CONDITIONS.rh });
  const sweatMl = Math.round(actual.rateLh * hours * 1000);
  const refMl = Math.min(sweatMl, Math.round(ref.rateLh * hours * 1000));
  if (actual.evapLimited) flags.push('evaporationLimited');
  if (actual.capped) flags.push('capped');
  if (!haveTemp) flags.push('noTemperature');
  return {
    source: 'modelled', confidence: 'population model (moderate–low)', sweatMl, refMl, envMl: Math.max(0, sweatMl - refMl),
    rateLh: actual.rateLh, flags,
    explain: `Heat balance at ${tempC}°C, ${Math.round(rh)}% humidity: ~${actual.rateLh.toFixed(2)} L/h × ${hours.toFixed(2)} h.`
  };
}

/** Extra sweat from time spent outdoors in heat (light activity), above what the same time would cause at 22 °C. */
export function estimateExposureSweat(exposure, body) {
  const hours = Math.max(0, (exposure.endTs - exposure.startTs) / 3600000);
  const common = { met: EXPOSURE_MET, efficiency: 0, weightKg: body.weightKg, heightCm: body.heightCm, outdoor: true };
  const actual = sweatRateLh({ ...common, tempC: exposure.tempC, rh: Number.isFinite(exposure.rh) ? exposure.rh : REFERENCE_CONDITIONS.rh });
  const ref = sweatRateLh({ ...common, tempC: REFERENCE_CONDITIONS.tempC, rh: REFERENCE_CONDITIONS.rh });
  let extraLh = Math.max(0, actual.rateLh - ref.rateLh);
  if (extraLh < MIN_ENV_RATE_LH) extraLh = 0;
  return { extraLh, hours, extraMl: Math.round(extraLh * hours * 1000), flags: actual.evapLimited ? ['evaporationLimited'] : [] };
}
