import React, {useEffect, useMemo, useState} from 'react';
import {KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {useListActions, useSavedProducts} from '../hooks/usePantry';
import {productListLabel} from '../utils/productRecord';
import {matchItems, parseSpokenList} from '../utils/voiceList';

interface Props {
  listId: string | null;
  listName: string;
  onClose: () => void;
}

/**
 * Voice list building (2.0 M17): say or type several items at once. Speech
 * uses the keyboard's own dictation (microphone key), so no extra
 * permissions; the sentence is parsed on the device and the user confirms
 * each item before it's added. Items match approved products when clear.
 */
export function VoiceAddSheet({listId, listName, onClose}: Props) {
  const [text, setText] = useState('');
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const {data: approved = []} = useSavedProducts({status: 'approved'});
  const {addMany} = useListActions();

  useEffect(() => {
    setText('');
    setSkipped(new Set());
  }, [listId]);

  const products = useMemo(() => approved.map(p => ({gtin: p.gtin, label: productListLabel(p.name, p.brand)})), [approved]);
  const items = useMemo(() => matchItems(parseSpokenList(text, products.map(p => p.label)), products), [text, products]);
  const chosen = items.filter((_, i) => !skipped.has(i));

  const toggle = (i: number) =>
    setSkipped(prev => {
      const next = new Set(prev);
      if (next.has(i)) {
        next.delete(i);
      } else {
        next.add(i);
      }
      return next;
    });

  const add = async () => {
    if (!listId || !chosen.length) {
      return;
    }
    await addMany.mutateAsync([
      listId,
      chosen.map(it => (it.match ? {gtin: it.match.gtin, label: it.match.label, quantity: it.quantity} : {label: it.label, quantity: it.quantity})),
    ]);
    onClose();
  };

  return (
    <Modal visible={!!listId} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Text style={styles.title}>Add several items to "{listName}"</Text>
          <Text style={styles.hint}>
            Tap the 🎤 on your keyboard and say, for example: "milk, a dozen eggs and two boxes of Cheerios".
          </Text>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={t => {
              setText(t);
              setSkipped(new Set());
            }}
            placeholder="Say or type your items"
            multiline
            autoFocus
            accessibilityLabel="Items to add"
          />
          <ScrollView style={styles.preview} keyboardShouldPersistTaps="handled">
            {items.map((it, i) => {
              const off = skipped.has(i);
              return (
                <TouchableOpacity
                  key={`${i}-${it.label}`}
                  style={styles.row}
                  onPress={() => toggle(i)}
                  accessibilityRole="checkbox"
                  accessibilityState={{checked: !off}}>
                  <Text style={styles.check}>{off ? '☐' : '☑'}</Text>
                  <View style={styles.rowText}>
                    <Text style={[styles.label, off && styles.off]}>
                      {it.quantity > 1 ? `${it.quantity} × ` : ''}
                      {it.match ? it.match.label : it.label}
                    </Text>
                    <Text style={styles.sub}>{it.match ? '✓ Your approved product' : 'Free-text item'}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <View style={styles.buttons}>
            <TouchableOpacity style={styles.cancel} onPress={onClose} accessibilityRole="button">
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.addBtn, !chosen.length && styles.disabled]}
              onPress={add}
              disabled={!chosen.length || addMany.isPending}
              accessibilityRole="button">
              <Text style={styles.addText}>
                {chosen.length ? `Add ${chosen.length} item${chosen.length === 1 ? '' : 's'}` : 'Add'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: {flex: 1},
  backdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.4)'},
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.lg,
    borderTopRightRadius: borderRadius.lg,
    padding: spacing.md,
    maxHeight: '80%',
  },
  title: {fontSize: fontSizes.lg, fontWeight: '700', color: colors.textPrimary},
  hint: {fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: spacing.xs, marginBottom: spacing.sm},
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    minHeight: 70,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  preview: {marginTop: spacing.sm, maxHeight: 260},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs},
  check: {fontSize: fontSizes.lg, marginRight: spacing.sm, color: colors.primary},
  rowText: {flex: 1},
  label: {fontSize: fontSizes.md, color: colors.textPrimary},
  off: {color: colors.textSecondary, textDecorationLine: 'line-through'},
  sub: {fontSize: fontSizes.xs, color: colors.textSecondary},
  buttons: {flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.md},
  cancel: {paddingVertical: spacing.sm, paddingHorizontal: spacing.md},
  cancelText: {color: colors.textSecondary, fontSize: fontSizes.md},
  addBtn: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg},
  addText: {color: colors.white, fontWeight: '700', fontSize: fontSizes.md},
  disabled: {opacity: 0.5},
});
