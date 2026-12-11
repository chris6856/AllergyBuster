/** A medicine in the user's profile (2.0 M19). Stored on the device only. */
export interface Medicine {
  id: string;
  /** What the user typed. */
  enteredName: string;
  /** Name shown in the app (the confirmed RxNorm name, or what was typed). */
  displayName: string;
  /** Confirmed RxNorm concept; null when the medicine wasn't recognised. */
  rxcui: string | null;
  /** Active ingredient names (lowercase), e.g. ["sertraline"]. */
  ingredients: string[];
  /** FDA Established Pharmacologic Classes, e.g. ["Serotonin Reuptake Inhibitor"]. */
  classes: string[];
  addedAt: string;
}

/** A search result the user picks from before a medicine is saved. */
export interface MedicineCandidate {
  rxcui: string;
  name: string;
  /** "suggested" when it came from a spelling suggestion, not the exact text. */
  match: 'exact' | 'suggested';
}
