/**
 * Projection du solde en fin de mois (F1) :
 * solde actuel + revenus encore attendus − charges fixes restantes
 * − dépense variable moyenne par jour × jours restants.
 */
export interface EndOfMonthInput {
  balanceNow: number;
  /** Revenus attendus d'ici la fin du mois (ex. salaire pas encore tombé). */
  expectedIncome: number;
  remainingFixedCharges: number;
  /** Dépenses du mois hors charges fixes déjà payées. */
  variableSpentToDate: number;
  elapsedDays: number;
  daysInMonth: number;
}

export interface EndOfMonthProjection {
  projected: number;
  variableDaily: number;
  remainingDays: number;
  projectedVariable: number;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function projectEndOfMonth(input: EndOfMonthInput): EndOfMonthProjection {
  const elapsed = Math.max(1, Math.min(input.elapsedDays, input.daysInMonth));
  const remainingDays = Math.max(0, input.daysInMonth - elapsed);
  const variableDaily = Math.max(0, input.variableSpentToDate) / elapsed;
  const projectedVariable = variableDaily * remainingDays;
  return {
    projected: round2(
      input.balanceNow +
        Math.max(0, input.expectedIncome) -
        Math.max(0, input.remainingFixedCharges) -
        projectedVariable
    ),
    variableDaily: round2(variableDaily),
    remainingDays,
    projectedVariable: round2(projectedVariable),
  };
}

/**
 * Trajectoire du solde jour par jour : réelle jusqu'à aujourd'hui (reconstruite à rebours
 * depuis le solde actuel), puis droite jusqu'à la projection.
 */
export function buildBalanceTrajectory(
  balanceNow: number,
  dailyNet: readonly number[],
  elapsedDays: number,
  daysInMonth: number,
  projected: number | null
): { actual: number[]; projected: number[] } {
  const elapsed = Math.max(1, Math.min(elapsedDays, daysInMonth));
  const actual = new Array<number>(elapsed).fill(0);
  let running = balanceNow;
  for (let day = elapsed; day >= 1; day--) {
    actual[day - 1] = round2(running);
    running -= dailyNet[day - 1] ?? 0;
  }
  const future: number[] = [];
  if (projected !== null && elapsed < daysInMonth) {
    const steps = daysInMonth - elapsed;
    for (let i = 0; i <= steps; i++) {
      future.push(round2(balanceNow + ((projected - balanceNow) * i) / steps));
    }
  }
  return { actual, projected: future };
}
