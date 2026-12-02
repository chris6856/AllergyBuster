import React, {useEffect, useState} from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';

export interface ListOptionsTarget {
  id: string;
  name: string;
  index: number;
  count: number;
}

type Mode = 'menu' | 'rename' | 'duplicate';

interface Props {
  target: ListOptionsTarget | null;
  onClose: () => void;
  onRename: (id: string, name: string) => void;
  onDuplicate: (id: string, name: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onDelete: (id: string, name: string) => void;
}

function SheetOption({label, onPress, destructive, disabled}: {label: string; onPress: () => void; destructive?: boolean; disabled?: boolean}) {
  return (
    <TouchableOpacity
      style={[styles.option, disabled && styles.optionDisabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{disabled}}>
      <Text style={[styles.optionText, destructive && styles.destructive]}>{label}</Text>
    </TouchableOpacity>
  );
}

/**
 * Options for one shopping list: rename, duplicate, move, delete.
 * A bottom sheet rather than Alert, because Android alerts show at most
 * three buttons and Alert.prompt is iOS-only.
 */
export function ListOptionsSheet({target, onClose, onRename, onDuplicate, onMove, onDelete}: Props) {
  const [mode, setMode] = useState<Mode>('menu');
  const [text, setText] = useState('');

  useEffect(() => {
    setMode('menu');
    setText('');
  }, [target]);

  if (!target) {
    return null;
  }

  const startName = (m: 'rename' | 'duplicate') => {
    setMode(m);
    setText(m === 'rename' ? target.name : `${target.name} copy`);
  };
  const submitName = () => {
    const name = text.trim();
    if (!name) {
      return;
    }
    if (mode === 'rename') {
      onRename(target.id, name);
    } else {
      onDuplicate(target.id, name);
    }
    onClose();
  };

  return (
    <Modal transparent animationType="slide" visible onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close list options" />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.sheetWrap}>
        <View style={styles.sheet}>
          <Text style={styles.title} numberOfLines={1}>{target.name}</Text>
          {mode === 'menu' ? (
            <>
              <SheetOption label="Rename" onPress={() => startName('rename')} />
              <SheetOption label="Duplicate" onPress={() => startName('duplicate')} />
              <SheetOption label="Move left" onPress={() => { onMove(target.id, -1); onClose(); }} disabled={target.index === 0} />
              <SheetOption label="Move right" onPress={() => { onMove(target.id, 1); onClose(); }} disabled={target.index >= target.count - 1} />
              <SheetOption
                label="Delete list"
                destructive
                disabled={target.count <= 1}
                onPress={() => { onDelete(target.id, target.name); onClose(); }}
              />
              <SheetOption label="Cancel" onPress={onClose} />
            </>
          ) : (
            <View>
              <Text style={styles.label}>{mode === 'rename' ? 'New name' : 'Name for the copy'}</Text>
              <TextInput
                autoFocus
                value={text}
                onChangeText={setText}
                onSubmitEditing={submitName}
                style={styles.input}
                maxLength={40}
                returnKeyType="done"
                selectTextOnFocus
              />
              <View style={styles.row}>
                <TouchableOpacity style={styles.secondary} onPress={() => setMode('menu')} accessibilityRole="button">
                  <Text style={styles.secondaryText}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primary, !text.trim() && styles.optionDisabled]}
                  onPress={submitName}
                  disabled={!text.trim()}
                  accessibilityRole="button">
                  <Text style={styles.primaryText}>{mode === 'rename' ? 'Rename' : 'Duplicate'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay},
  sheetWrap: {flex: 1, justifyContent: 'flex-end'},
  sheet: {backgroundColor: colors.surface, borderTopLeftRadius: borderRadius.xl, borderTopRightRadius: borderRadius.xl, padding: spacing.md, paddingBottom: spacing.xl},
  title: {fontSize: fontSizes.lg, fontWeight: '800', color: colors.textPrimary, marginBottom: spacing.sm, textAlign: 'center'},
  option: {paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: colors.border},
  optionDisabled: {opacity: 0.35},
  optionText: {fontSize: fontSizes.md, color: colors.textPrimary, textAlign: 'center', fontWeight: '600'},
  destructive: {color: colors.danger},
  label: {fontSize: fontSizes.sm, color: colors.textSecondary, marginBottom: spacing.xs},
  input: {borderWidth: 1, borderColor: colors.primary, borderRadius: borderRadius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSizes.md, color: colors.textPrimary},
  row: {flexDirection: 'row', marginTop: spacing.md},
  secondary: {flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: borderRadius.lg, borderWidth: 1, borderColor: colors.border, marginRight: spacing.sm},
  secondaryText: {color: colors.textPrimary, fontWeight: '700'},
  primary: {flex: 1, paddingVertical: spacing.sm, alignItems: 'center', borderRadius: borderRadius.lg, backgroundColor: colors.primary},
  primaryText: {color: colors.white, fontWeight: '700'},
});
