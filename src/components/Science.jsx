import { REFERENCES, EFSA_AI_ML, EXERCISE_SWEAT_IN_REFERENCE_ML, DEFAULT_CALC_PREFS } from '../lib/science/constants.js';

export default function Science() {
  return (
    <div className="prose">
      <h3>What the number is</h3>
      <p>Your baseline starts from the European Food Safety Authority's reference for <b>total water</b>: {EFSA_AI_ML.female.toLocaleString()} mL a day for women and {EFSA_AI_ML.male.toLocaleString()} mL for men. "Total" includes plain water, other drinks and the water in food, which is exactly what you log here. It is an <i>adequate intake</i> for healthy adults in moderate temperatures at a moderate activity level — a population estimate, not a personal requirement. The US figures (2.7 L women, 3.7 L men, about 80% from drinks) are based on what people typically drink, so they run higher; we use the European reference.</p>
      <p>Because everything is logged as water, the app doesn't ask what you drank. Ordinary drinks hydrate in broadly similar ways, so counting the water content of each is a reasonable simplification.</p>

      <h3>Your baseline</h3>
      <ul>
        <li>Start from the reference for your sex (the average if you prefer not to say).</li>
        <li>Scale gently for body size (weight to the power 0.75, limited to ±15%).</li>
        <li>Add a little for physically demanding days, and for regular exercise beyond what the reference already assumes.</li>
        <li>Round to the nearest 50 mL. You can replace all of this with your own number in Settings.</li>
      </ul>
      <p>The size and activity steps are modelling assumptions, not published requirements. They are small, capped, and shown in your breakdown.</p>

      <h3>When the target changes</h3>
      <p><b>Exercise.</b> Sweat is the main extra loss. We estimate it three ways, best first: <i>measured</i> (weight before − after + drinks − urine, with about 1 kg ≈ 1 L), <i>your own estimate</i>, or a <i>population model</i>.</p>
      <p>The model is a heat balance: the heat your body must lose (from the activity's effort, your size and the air temperature) divided by the heat each litre of evaporating sweat carries away (about 2.43 MJ). It gives realistic ranges — roughly 0.2 L/h for brisk walking and 0.7–1.0 L/h for steady running in mild weather. Swimming uses low fixed rates because the water cools you.</p>
      <p><b>Heat.</b> Temperature only matters through that heat balance, and humidity only limits how well sweat can evaporate. When it does, we say so rather than inflating the number. Time outdoors in heat adds only what the same time would add on a mild 22 °C day, ignores effects below 50 mL/h, and never overlaps with a logged outdoor activity.</p>
      <p><b>What isn't counted.</b> Sleep and naps never change your target. Mild weather adds nothing. Estimates are lower bounds in very humid heat.</p>
      <p><b>No double counting.</b> Exercise only adds sweat above {EXERCISE_SWEAT_IN_REFERENCE_ML} mL a day (or more if you exercise often), because the reference already includes typical sweating. Then only {Math.round(DEFAULT_CALC_PREFS.addFraction * 100)}% of the extra is added, since people replace losses across the day, partly through food and lower urine output. All adjustments together are capped (2,000 mL by default).</p>

      <h3>Safety</h3>
      <ul>
        <li>You don't need to replace sweat all at once, and going over your target isn't better. Drink to thirst.</li>
        <li>Drinking far more than thirst asks for, especially during long exercise, can dangerously dilute blood sodium. The 2015 consensus on exercise-associated hyponatremia recommends drinking according to thirst during exercise.</li>
        <li>The app asks you to confirm very large single entries, or more than about a litre within an hour.</li>
        <li>Tideline doesn't diagnose dehydration or any condition. If you feel unwell, or have a medical condition or fluid advice from a clinician, follow that advice rather than this app.</li>
      </ul>

      <h3>References</h3>
      <ol className="refs">
        {REFERENCES.map(r => <li key={r.id}>{r.text}{r.url && <> <a href={r.url} target="_blank" rel="noopener noreferrer">Link</a></>}</li>)}
      </ol>
    </div>
  );
}
