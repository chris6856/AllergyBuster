import React, {useEffect, useState} from 'react';
import {Modal, Pressable, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {Fulfilment, FULFILMENT_LABELS, ShoppingList, Store} from '../types/pantry';

interface Props {
  list: ShoppingList | null;
  stores: Store[];
  onSave: (storeId: string | null, fulfilment: Fulfilment) => void;
  onFindStores: () => void;
  onClose: () => void;
}

/**
 * Store and fulfilment for one list (2.0 M13/M15): which saved store it's
 * for (prices, sales, aisles, stock) and whether it's shopped in store, for
 * pickup or for delivery (used when sending the list to the store's cart).
 */
export function ListStoreSheet({list, stores, onSave, onFindStores, onClose}: Props) {
  const [storeId, setStoreId] = useState<string | null>(null);
  const [fulfilment, setFulfilment] = useState<Fulfilment>('in_store');

  useEffect(() => {
    setStoreId(list?.storeId ?? null);
    setFulfilment(list?.fulfilment ?? 'in_store');
  }, [list]);

  if (!list) {
    return null;
  }
  const options: {id: string | null; name: string; address?: string}[] = [
    ...stores.map(s => ({id: s.id, name: s.name, address: s.address})),
    {id: null, name: 'No store'},
  ];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Text style={styles.title}>Store for "{list.name}"</Text>
        {options.map(o => {
          const on = o.id === storeId;
          return (
            <TouchableOpacity
              key={o.id ?? 'none'}
              style={styles.option}
              onPress={() => setStoreId(o.id)}
              accessibilityRole="radio"
              accessibilityState={{selected: on}}>
              <Text style={styles.radio}>{on ? '◉' : '○'}</Text>
              <View style={styles.optionBody}>
                <Text style={styles.optionName}>{o.name}</Text>
                {o.address ? <Text style={styles.optionAddress}>{o.address}</Text> : null}
              </View>
            </TouchableOpacity>
          );
        })}
        <TouchableOpacity onPress={onFindStores} accessibilityRole="button" style={styles.find}>
          <Text style={styles.link}>{stores.length ? '+ Find another store' : '+ Find a store near you'}</Text>
        </TouchableOpacity>

        <Text style={styles.subTitle}>How you'll shop</Text>
        <View style={styles.chips}>
          {(Object.keys(FULFILMENT_LABELS) as Fulfilment[]).map(f => {
            const on = f === fulfilment;
            return (
              <TouchableOpacity
                key={f}
                style={[styles.chip, on && styles.chipOn]}
                onPress={() => setFulfilment(f)}
                accessibilityRole="radio"
                accessibilityState={{selected: on}}>
                <Text style={[styles.chipText, on && styles.chipTextOn]}>{FULFILMENT_LABELS[f]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.buttons}>
          <TouchableOpacity onPress={onClose} style={styles.cancel} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              onSave(storeId, fulfilment);
              onClose();
            }}
            style={styles.save}
            accessibilityRole="button">
            <Text style={styles.saveText}>Save</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.4)'},
  sheet: {backgroundColor: colors.surface, borderTopLeftRadius: borderRadius.lg, borderTopRightRadius: borderRadius.lg, padding: spacing.md},
  title: {fontSize: fontSizes.lg, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.sm},
  option: {flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs},
  radio: {fontSize: fontSizes.lg, color: colors.primary, marginRight: spacing.sm},
  optionBody: {flex: 1},
  optionName: {fontSize: fontSizes.md, color: colors.textPrimary},
  optionAddress: {fontSize: fontSizes.xs, color: colors.textSecondary},
  find: {paddingVertical: spacing.sm},
  link: {color: colors.primary, fontWeight: '700'},
  subTitle: {fontSize: fontSizes.sm, fontWeight: '700', color: colors.textSecondary, marginTop: spacing.sm, marginBottom: spacing.xs},
  chips: {flexDirection: 'row', flexWrap: 'wrap'},
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.full,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    marginRight: spacing.xs,
    marginBottom: spacing.xs,
  },
  chipOn: {backgroundColor: colors.primary, borderColor: colors.primary},
  chipText: {color: colors.textPrimary, fontWeight: '600'},
  chipTextOn: {color: colors.white},
  buttons: {flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.md},
  cancel: {paddingVertical: spacing.sm, paddingHorizontal: spacing.md},
  cancelText: {color: colors.textSecondary, fontSize: fontSizes.md},
  save: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg},
  saveText: {color: colors.white, fontWeight: '700', fontSize: fontSizes.md},
});
