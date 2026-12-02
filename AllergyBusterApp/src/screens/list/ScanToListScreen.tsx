import React, {useCallback, useRef, useState} from 'react';
import {ActivityIndicator, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useIsFocused, useNavigation, useRoute} from '@react-navigation/native';
import {Camera, useCameraDevice, useCodeScanner} from 'react-native-vision-camera';
import {useQueryClient} from '@tanstack/react-query';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import {TrialLockedView} from '../../components/TrialLockedView';
import {useCameraPermission} from '../../hooks/useCameraPermission';
import {useAppState} from '../../hooks/useAppState';
import {useTrialStatus} from '../../hooks/useTrialStatus';
import {usePurchase} from '../../providers/PurchaseProvider';
import {useScanCount} from '../../providers/ScanCountProvider';
import {useAllergyProfile} from '../../providers/AllergyProfileProvider';
import {getProductByBarcode, hasIngredientData} from '../../services/productService';
import {getSavedProduct, saveProduct} from '../../storage/pantryStore';
import {recallsForGtin} from '../../storage/recallStore';
import {medicineCheckForScan} from '../../services/medicineScan';
import {addItem, getItems, setQuantity} from '../../storage/listStore';
import {ProductRecord} from '../../types/product';
import {assessForList, ListScanAssessment} from '../../utils/listScanCheck';
import {displayProductName, productListLabel} from '../../utils/productRecord';
import {borderRadius, colors, fontSizes, spacing} from '../../constants/theme';
import {ListStackScreenProps} from '../../navigation/navigationTypes';

type Props = ListStackScreenProps<'ScanToList'>;

type CardState =
  | {kind: 'looking'; barcode: string}
  | {kind: 'not_found'; barcode: string}
  | {kind: 'error'}
  | {kind: 'added'; record: ProductRecord; itemId: string; assessment: ListScanAssessment}
  | {kind: 'warn'; record: ProductRecord; assessment: ListScanAssessment}
  | {kind: 'undone'; name: string};

const REQUIRED_CONSECUTIVE_READS = 3;
// After a barcode is handled, ignore the same barcode for a while so holding
// the camera on one product doesn't add it again and again.
const SAME_CODE_COOLDOWN_MS = 4000;

/**
 * Scan to list (2.0 M14): continuous scanning that adds each product to one
 * shopping list. Products that trigger the user's warnings (allergens,
 * Avoid / Needs review, Recheck needed) are not added without a choice.
 */
export function ScanToListScreen() {
  const {params} = useRoute<Props['route']>();
  const navigation = useNavigation<Props['navigation']>();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const {trialExpired} = useTrialStatus();
  const {isPurchased} = usePurchase();
  const {increment} = useScanCount();
  const {profile} = useAllergyProfile();
  const isFocused = useIsFocused();
  const appState = useAppState();
  const {status, requestPermission, openSettings} = useCameraPermission();
  const device = useCameraDevice('back');
  const [card, setCard] = useState<CardState | null>(null);
  const [addedCount, setAddedCount] = useState(0);

  const busy = useRef(false);
  const pending = useRef<{value: string; count: number} | null>(null);
  const lastHandled = useRef<{value: string; at: number} | null>(null);

  const refresh = useCallback(
    () => Promise.all([qc.invalidateQueries({queryKey: ['lists']}), qc.invalidateQueries({queryKey: ['pantry']})]),
    [qc],
  );

  const addToList = useCallback(
    async (record: ProductRecord, assessment: ListScanAssessment) => {
      await saveProduct(record);
      const itemId = await addItem(params.listId, {gtin: record.gtin, label: productListLabel(record.name, record.brand)});
      setAddedCount(n => n + 1);
      setCard({kind: 'added', record, itemId, assessment});
      await refresh();
    },
    [params.listId, refresh],
  );

  const handleBarcode = useCallback(
    async (barcode: string) => {
      busy.current = true;
      setCard({kind: 'looking', barcode});
      try {
        const record = await getProductByBarcode(barcode);
        if (!record || !record.gtin) {
          setCard({kind: 'not_found', barcode});
          return;
        }
        if (hasIngredientData(record)) {
          increment(); // same free-scan rule as the Scan tab
        }
        const saved = await getSavedProduct(record.gtin);
        const assessment = assessForList(
          record,
          profile.allergens,
          saved ? {status: saved.approval?.status ?? null, recheckNeeded: saved.recheckNeeded} : null,
          {
            recalls: await recallsForGtin(record.gtin).catch(() => []),
            ...(await medicineCheckForScan(record.gtin)),
          },
        );
        if (assessment.verdict === 'warn') {
          setCard({kind: 'warn', record, assessment});
        } else {
          await addToList(record, assessment);
        }
      } catch {
        setCard({kind: 'error'});
      } finally {
        lastHandled.current = {value: barcode, at: Date.now()};
        busy.current = false;
      }
    },
    [addToList, increment, profile.allergens],
  );

  const codeScanner = useCodeScanner({
    codeTypes: ['ean-13', 'ean-8', 'upc-a', 'upc-e'],
    onCodeScanned: useCallback(
      codes => {
        const value = codes[0]?.value;
        if (busy.current || !value) {
          return;
        }
        const last = lastHandled.current;
        if (last && last.value === value && Date.now() - last.at < SAME_CODE_COOLDOWN_MS) {
          return;
        }
        pending.current = pending.current?.value === value ? {value, count: pending.current.count + 1} : {value, count: 1};
        if (pending.current.count < REQUIRED_CONSECUTIVE_READS) {
          return;
        }
        pending.current = null;
        handleBarcode(value);
      },
      [handleBarcode],
    ),
  });

  const undo = async (itemId: string, name: string) => {
    const item = (await getItems(params.listId)).find(i => i.id === itemId);
    if (item) {
      await setQuantity(itemId, item.quantity - 1); // removes it at 0
    }
    setAddedCount(n => Math.max(0, n - 1));
    setCard({kind: 'undone', name});
    await refresh();
  };

  if (trialExpired && !isPurchased) {
    return <TrialLockedView />;
  }
  if (status === 'loading') {
    return <View style={styles.centered} />;
  }
  if (status === 'denied' || status === 'blocked') {
    return (
      <View style={styles.centered}>
        <Text style={styles.permissionTitle}>Camera access needed</Text>
        <Text style={styles.permissionBody}>AllergyBuster needs the camera to scan products onto your list.</Text>
        <TouchableOpacity
          style={styles.button}
          onPress={status === 'denied' ? requestPermission : openSettings}
          accessibilityRole="button">
          <Text style={styles.buttonText}>{status === 'denied' ? 'Continue' : 'Open Settings'}</Text>
        </TouchableOpacity>
      </View>
    );
  }
  if (!device) {
    return (
      <View style={styles.centered}>
        <Text style={styles.permissionBody}>No camera found on this device.</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isFocused && status === 'granted' && appState === 'active'}
        codeScanner={codeScanner}
        accessibilityLabel="Camera viewfinder"
      />

      <View style={[styles.topBar, {paddingTop: insets.top + spacing.sm}]}>
        <Text style={styles.topTitle} numberOfLines={1}>Scanning to "{params.listName}"</Text>
        <Text style={styles.topCount}>{addedCount} added</Text>
      </View>

      <View style={styles.frame} pointerEvents="none" />

      <View style={[styles.bottom, {paddingBottom: insets.bottom + spacing.md}]}>
        {card ? <ResultCard card={card} onAdd={addToList} onDismiss={() => setCard(null)} onUndo={undo} /> : (
          <Text style={styles.hint}>Point at a barcode. Each product is checked and added to this list.</Text>
        )}
        <TouchableOpacity style={styles.done} onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.doneText}>Done</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function ResultCard({
  card,
  onAdd,
  onDismiss,
  onUndo,
}: {
  card: CardState;
  onAdd: (r: ProductRecord, a: ListScanAssessment) => void;
  onDismiss: () => void;
  onUndo: (itemId: string, name: string) => void;
}) {
  switch (card.kind) {
    case 'looking':
      return (
        <View style={[styles.card, styles.row]}>
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.cardText}>  Looking up {card.barcode}…</Text>
        </View>
      );
    case 'not_found':
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Product not found</Text>
          <Text style={styles.cardText}>Barcode {card.barcode} isn't in our databases. Add it to the list by name instead.</Text>
        </View>
      );
    case 'error':
      return (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Couldn't look that up</Text>
          <Text style={styles.cardText}>Check your connection and scan again.</Text>
        </View>
      );
    case 'undone':
      return (
        <View style={styles.card}>
          <Text style={styles.cardText}>Removed {card.name} from the list.</Text>
        </View>
      );
    case 'added': {
      const name = displayProductName(card.record.name, card.record.brand);
      const note = card.assessment.verdict === 'add_with_note';
      return (
        <View style={[styles.card, note ? styles.cardNote : styles.cardOk]}>
          <Text style={styles.cardTitle}>✓ Added: {name}</Text>
          {note ? card.assessment.reasons.map(r => <Text key={r} style={styles.cardText}>{r}</Text>) : null}
          {card.assessment.disclaimer ? <Text style={styles.disclaimer}>{card.assessment.disclaimer}</Text> : null}
          <TouchableOpacity onPress={() => onUndo(card.itemId, name)} accessibilityRole="button" style={styles.linkBtn}>
            <Text style={styles.link}>Undo</Text>
          </TouchableOpacity>
        </View>
      );
    }
    case 'warn': {
      const name = displayProductName(card.record.name, card.record.brand);
      return (
        <View style={[styles.card, styles.cardWarn]}>
          <Text style={styles.cardTitle}>⚠ {name}</Text>
          {card.assessment.reasons.map(r => (
            <Text key={r} style={styles.warnText}>• {r}</Text>
          ))}
          {card.assessment.disclaimer ? <Text style={styles.disclaimer}>{card.assessment.disclaimer}</Text> : null}
          <View style={styles.rowButtons}>
            <TouchableOpacity style={styles.skip} onPress={onDismiss} accessibilityRole="button">
              <Text style={styles.skipText}>Skip</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.addAnyway} onPress={() => onAdd(card.record, card.assessment)} accessibilityRole="button">
              <Text style={styles.addAnywayText}>Add anyway</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
  }
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.black},
  centered: {flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl, backgroundColor: colors.background},
  permissionTitle: {fontSize: fontSizes.xl, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.sm, textAlign: 'center'},
  permissionBody: {fontSize: fontSizes.md, color: colors.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: spacing.lg},
  button: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.md, paddingHorizontal: spacing.xl},
  buttonText: {color: colors.white, fontSize: fontSizes.md, fontWeight: '600'},
  topBar: {position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: spacing.md, paddingBottom: spacing.sm, flexDirection: 'row', alignItems: 'center'},
  topTitle: {flex: 1, color: colors.white, fontWeight: '700', fontSize: fontSizes.md},
  topCount: {color: colors.white, fontSize: fontSizes.sm, opacity: 0.85},
  frame: {position: 'absolute', top: '30%', left: '12%', right: '12%', height: 150, borderWidth: 2, borderColor: colors.white, borderRadius: borderRadius.lg, opacity: 0.8},
  bottom: {position: 'absolute', left: 0, right: 0, bottom: 0, padding: spacing.md},
  hint: {color: colors.white, textAlign: 'center', marginBottom: spacing.md, fontSize: fontSizes.sm, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: borderRadius.md, padding: spacing.sm},
  card: {backgroundColor: colors.surface, borderRadius: borderRadius.lg, padding: spacing.md, marginBottom: spacing.md, borderLeftWidth: 5, borderLeftColor: colors.border},
  cardOk: {borderLeftColor: colors.primary},
  cardNote: {borderLeftColor: colors.warning},
  cardWarn: {borderLeftColor: colors.danger},
  disclaimer: {fontSize: fontSizes.xs, color: colors.textSecondary, marginTop: spacing.xs, fontStyle: 'italic'},
  row: {flexDirection: 'row', alignItems: 'center'},
  cardTitle: {fontSize: fontSizes.md, fontWeight: '800', color: colors.textPrimary, marginBottom: 2},
  cardText: {fontSize: fontSizes.sm, color: colors.textSecondary, lineHeight: 18},
  warnText: {fontSize: fontSizes.sm, color: colors.danger, fontWeight: '600', lineHeight: 19},
  linkBtn: {alignSelf: 'flex-start', marginTop: spacing.xs},
  link: {color: colors.primary, fontWeight: '700'},
  rowButtons: {flexDirection: 'row', marginTop: spacing.sm},
  skip: {flex: 1, borderWidth: 1, borderColor: colors.border, borderRadius: borderRadius.md, paddingVertical: spacing.sm, alignItems: 'center', marginRight: spacing.sm},
  skipText: {fontWeight: '700', color: colors.textPrimary},
  addAnyway: {flex: 1, borderWidth: 1, borderColor: colors.danger, borderRadius: borderRadius.md, paddingVertical: spacing.sm, alignItems: 'center'},
  addAnywayText: {fontWeight: '700', color: colors.danger},
  done: {backgroundColor: colors.primary, borderRadius: borderRadius.lg, paddingVertical: spacing.md, alignItems: 'center'},
  doneText: {color: colors.white, fontWeight: '800', fontSize: fontSizes.md},
});
