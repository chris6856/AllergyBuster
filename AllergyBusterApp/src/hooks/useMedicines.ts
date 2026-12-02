import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {addMedicine, listMedicines, removeMedicine} from '../storage/medicineStore';
import {resolveMedicine} from '../services/rxnav';
import {MedicineCandidate} from '../types/medicine';

const KEY = ['medicines'] as const;

export function useMedicines() {
  return useQuery({queryKey: KEY, queryFn: listMedicines});
}

export function useMedicineActions() {
  const qc = useQueryClient();
  const done = () => qc.invalidateQueries({queryKey: KEY});

  /** Adds a confirmed RxNorm medicine (looks up its ingredients and classes). */
  const addConfirmed = useMutation({
    mutationFn: async ({candidate, entered}: {candidate: MedicineCandidate; entered: string}) => {
      const info = await resolveMedicine(candidate.rxcui);
      return addMedicine({
        enteredName: entered,
        displayName: info.name,
        rxcui: candidate.rxcui,
        ingredients: info.ingredients,
        classes: info.classes,
      });
    },
    onSettled: done,
  });

  /** Saves a name that couldn't be recognised: kept, but never interaction-checked. */
  const addUnrecognised = useMutation({
    mutationFn: (name: string) =>
      addMedicine({enteredName: name, displayName: name, rxcui: null, ingredients: [], classes: []}),
    onSettled: done,
  });

  const remove = useMutation({mutationFn: (id: string) => removeMedicine(id), onSettled: done});

  return {addConfirmed, addUnrecognised, remove};
}
