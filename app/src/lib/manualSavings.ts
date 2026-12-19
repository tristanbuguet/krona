/**
 * Comptes d'épargne saisis à la main (Livret A…) : la banque ne les expose pas, mais les virements
 * entre ce livret et le compte courant passent sur le compte courant. Le solde part du dernier solde
 * saisi, puis chaque virement repéré le fait évoluer :
 * - débit du compte courant vers le livret (montant négatif) : le livret monte ;
 * - crédit du compte courant depuis le livret (montant positif) : le livret baisse.
 * Les intérêts sont versés sur le livret lui-même : ils n'apparaissent pas ici, on recale le solde.
 */

export interface ManualSavingsAccount {
  id: string;
  name: string;
  /** Solde saisi, en euros. */
  balance: number;
  /** Date de ce solde (AAAA-MM-JJ) : les virements de ce jour sont supposés déjà compris. */
  balanceDate: string;
  /** Mots du libellé qui désignent ce livret dans les opérations du compte courant. */
  keywords: string[];
}

interface SavingsTx {
  id: string;
  name: string;
  amount: number;
  date: string;
  rawName?: string;
  rawLabel?: string;
  counterpartyName?: string;
  accountId?: string;
  bankAccountHash?: string;
  bankAccountUid?: string;
}

export interface SavingsMovement {
  id: string;
  date: string;
  label: string;
  /** Effet sur le livret : positif = versement, négatif = retrait. */
  amount: number;
}

const round2 = (value: number) => Math.round(value * 100) / 100;

function toWordSpace(value: string): string {
  const words = value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();
  return words ? ` ${words} ` : " ";
}

/**
 * Libellé BoursoBank, côté compte courant, d'un virement vers un autre compte BoursoBank du même
 * titulaire (« Vir Virement Depuis Boursobank Buguet ») : il ne nomme pas le livret.
 */
export const BOURSOBANK_OUTGOING_TRANSFER_KEYWORD = "Virement depuis BoursoBank";

/**
 * Mots-clés par défaut : le nom du livret (« Virement depuis Livret Bourso+ » au retour vers le
 * compte courant) et, pour un livret BoursoBank, le libellé des versements vers le livret.
 */
export function defaultSavingsKeywords(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const isBoursoBank = /bourso/i.test(trimmed);
  return isBoursoBank ? [trimmed, BOURSOBANK_OUTGOING_TRANSFER_KEYWORD] : [trimmed];
}

function isInterestLabel(haystack: string): boolean {
  return /\s(interets?|remuneration)\s/.test(haystack);
}

/** Opérations du compte courant qui sont des virements avec ce livret, triées par date. */
export function findSavingsMovements(
  account: ManualSavingsAccount,
  transactions: readonly SavingsTx[],
  savingsAccountIds: ReadonlySet<string> = new Set()
): SavingsMovement[] {
  const keywords = account.keywords.map(toWordSpace).filter((k) => k.trim().length > 0);
  if (keywords.length === 0) return [];
  const movements: SavingsMovement[] = [];
  for (const tx of transactions) {
    if (!Number.isFinite(tx.amount) || tx.amount === 0) continue;
    // Une opération lue sur un livret relié à la banque n'est pas un mouvement du compte courant.
    const accId = tx.accountId || tx.bankAccountHash || tx.bankAccountUid;
    if (accId && savingsAccountIds.has(accId)) continue;
    const haystack = toWordSpace(
      `${tx.name || ""} ${tx.rawName || ""} ${tx.rawLabel || ""} ${tx.counterpartyName || ""}`
    );
    if (isInterestLabel(haystack)) continue;
    if (!keywords.some((k) => haystack.includes(k))) continue;
    movements.push({ id: tx.id, date: tx.date.slice(0, 10), label: tx.name, amount: round2(-tx.amount) });
  }
  return movements.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Solde du livret à une date (fin de journée) : le solde saisi, plus les virements entre la date
 * du solde et cette date (ou moins ceux-ci si la date est antérieure au solde saisi).
 */
export function savingsBalanceAt(
  account: ManualSavingsAccount,
  movements: readonly SavingsMovement[],
  dateIso: string
): number {
  const anchor = account.balanceDate;
  let balance = account.balance;
  for (const mv of movements) {
    if (dateIso >= anchor) {
      if (mv.date > anchor && mv.date <= dateIso) balance += mv.amount;
    } else if (mv.date > dateIso && mv.date <= anchor) {
      balance -= mv.amount;
    }
  }
  return round2(balance);
}

export interface ManualSavingsSnapshot {
  id: string;
  name: string;
  balance: number;
  /** Virements repérés depuis le solde saisi. */
  movementsSinceAnchor: SavingsMovement[];
}

export function computeManualSavings(
  accounts: readonly ManualSavingsAccount[],
  transactions: readonly SavingsTx[],
  dateIso: string,
  savingsAccountIds: ReadonlySet<string> = new Set()
): ManualSavingsSnapshot[] {
  return accounts.map((account) => {
    const movements = findSavingsMovements(account, transactions, savingsAccountIds);
    return {
      id: account.id,
      name: account.name,
      balance: savingsBalanceAt(account, movements, dateIso),
      movementsSinceAnchor: movements.filter((m) => m.date > account.balanceDate && m.date <= dateIso),
    };
  });
}

/** Validation des comptes stockés dans les paramètres. */
export function sanitizeManualSavings(raw: unknown): ManualSavingsAccount[] {
  if (!Array.isArray(raw)) return [];
  const out: ManualSavingsAccount[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    const balance = typeof obj.balance === "number" && Number.isFinite(obj.balance) ? round2(obj.balance) : null;
    const balanceDate =
      typeof obj.balanceDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(obj.balanceDate) ? obj.balanceDate : null;
    if (typeof obj.id !== "string" || !name || balance === null || !balanceDate) continue;
    const keywords = Array.isArray(obj.keywords)
      ? Array.from(
          new Set(
            obj.keywords
              .filter((k): k is string => typeof k === "string")
              .map((k) => k.trim())
              .filter((k) => k.length > 0)
          )
        )
      : defaultSavingsKeywords(name);
    out.push({ id: obj.id, name, balance, balanceDate, keywords });
  }
  return out;
}
