import React, {useEffect, useMemo, useState} from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {borderRadius, colors, fontSizes, spacing} from '../../constants/theme';
import {FULFILMENT_LABELS, ShoppingListItem} from '../../types/pantry';
import {useListActions, useListItems, useSavedProducts, useShoppingLists} from '../../hooks/usePantry';
import {ApprovalBadge} from '../../components/ApprovalBadge';
import {ListOptionsSheet, ListOptionsTarget} from '../../components/ListOptionsSheet';
import {AdvisorCard} from '../../components/AdvisorCard';
import {VoiceAddSheet} from '../../components/VoiceAddSheet';
import {ListStoreSheet} from '../../components/ListStoreSheet';
import {SendToCartSheet} from '../../components/SendToCartSheet';
import {InstacartSheet} from '../../components/InstacartSheet';
import {useInstacartEnabled} from '../../services/instacart';
import {useStoreActions, useStoreInfo, useStores} from '../../hooks/useStores';
import {describeStoreInfo, StoreItemInfo} from '../../services/krogerStores';
import {displayProductName, productListLabel} from '../../utils/productRecord';
import {ListStackScreenProps, RootNavigationProp} from '../../navigation/navigationTypes';

type Nav = ListStackScreenProps<'ShoppingList'>['navigation'];

function ItemRow({item, info, onOpen}: {item: ShoppingListItem; info?: StoreItemInfo; onOpen?: () => void}) {
  const {check, quantity} = useListActions();
  const store = info ? describeStoreInfo(info) : null;
  return (
    <View style={[styles.item, item.checked && styles.itemChecked]}>
      <TouchableOpacity
        onPress={() => check.mutate([item.id, !item.checked])}
        style={[styles.checkbox, item.checked && styles.checkboxOn]}
        accessibilityRole="checkbox"
        accessibilityState={{checked: item.checked}}
        accessibilityLabel={item.label}>
        {item.checked ? <Text style={styles.checkmark}>✓</Text> : null}
      </TouchableOpacity>
      <TouchableOpacity style={styles.itemBody} onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : 'text'}>
        <Text style={[styles.itemLabel, item.checked && styles.itemLabelChecked]} numberOfLines={2}>{item.label}</Text>
        {item.gtin ? <ApprovalBadge status={item.approvalStatus} recheck={item.recheckNeeded} /> : null}
        {store?.text ? (
          <Text style={[styles.storeInfo, store.onSale && styles.sale, store.out && styles.outOfStock]} numberOfLines={1}>
            {store.onSale ? '🏷 ' : ''}
            {store.text}
          </Text>
        ) : null}
        {item.recall ? (
          <Text style={styles.recall} numberOfLines={3}>
            ⚠ FDA recall {item.recall.id} ({item.recall.classification}, {item.recall.status}
            {item.recall.reportDate ? ` ${item.recall.reportDate}` : ''}): {item.recall.reason}
          </Text>
        ) : null}
      </TouchableOpacity>
      <View style={styles.qty}>
        <TouchableOpacity onPress={() => quantity.mutate([item.id, item.quantity - 1])} style={styles.qtyButton} accessibilityLabel={`Decrease ${item.label}`}>
          <Text style={styles.qtyButtonText}>−</Text>
        </TouchableOpacity>
        <Text style={styles.qtyText}>{item.quantity}</Text>
        <TouchableOpacity onPress={() => quantity.mutate([item.id, item.quantity + 1])} style={styles.qtyButton} accessibilityLabel={`Increase ${item.label}`}>
          <Text style={styles.qtyButtonText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/**
 * My Healthy Shopping list: reusable lists built from approved products
 * (plus free-text items). Ticking items is for the trip; "Finish trip"
 * clears or resets them.
 */
export function ShoppingListScreen() {
  const navigation = useNavigation<Nav>();
  const {data: lists = []} = useShoppingLists();
  const [listId, setListId] = useState<string | null>(null);
  const activeId = listId ?? lists[0]?.id ?? null;
  const {data: items = []} = useListItems(activeId);
  const {data: approved = []} = useSavedProducts({status: 'approved'});
  const actions = useListActions();
  const [text, setText] = useState('');
  const [newListName, setNewListName] = useState<string | null>(null);
  const [optionsFor, setOptionsFor] = useState<ListOptionsTarget | null>(null);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [storeSheet, setStoreSheet] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [instacartOpen, setInstacartOpen] = useState(false);
  const instacartEnabled = useInstacartEnabled();
  const rootNav = useNavigation<RootNavigationProp>();
  const {data: stores = []} = useStores();
  const storeActions = useStoreActions();
  const activeList = lists.find(l => l.id === activeId) ?? null;
  const store = stores.find(s => s.id === activeList?.storeId) ?? null;
  const {data: storeInfo = {}} = useStoreInfo(
    store,
    items.filter(i => i.gtin).map(i => i.gtin!),
  );
  const saleCount = items.filter(i => !i.checked && i.gtin && storeInfo[i.gtin] && describeStoreInfo(storeInfo[i.gtin]).onSale).length;

  // If the selected list was deleted, fall back to the first one.
  useEffect(() => {
    if (listId && lists.length && !lists.some(l => l.id === listId)) {
      setListId(null);
    }
  }, [lists, listId]);

  const onListGtins = useMemo(() => new Set(items.filter(i => !i.checked && i.gtin).map(i => i.gtin)), [items]);
  const quickAdd = approved.filter(p => !onListGtins.has(p.gtin)).slice(0, 12);
  const unchecked = items.filter(i => !i.checked);
  const checked = items.filter(i => i.checked);
  const recheckCount = unchecked.filter(i => i.recheckNeeded).length;
  const recallCount = items.filter(i => i.recall).length;

  const addText = () => {
    const label = text.trim();
    if (label && activeId) {
      actions.addFreeText.mutate([activeId, label]);
      setText('');
    }
  };

  const createList = async () => {
    const name = (newListName ?? '').trim();
    if (!name) {
      setNewListName(null);
      return;
    }
    const id = await actions.create.mutateAsync([name]);
    setNewListName(null);
    setListId(id);
  };

  const confirmDelete = (id: string, name: string) =>
    Alert.alert(`Delete "${name}"?`, 'Its items will be removed. Saved products stay in My Products.', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Delete', style: 'destructive', onPress: () => actions.remove.mutate([id])},
    ]);

  const finishTrip = () =>
    Alert.alert('Finish shopping trip', 'Ticked items are saved to your purchase history (on this phone) to help with restock suggestions. What should happen to them on this list?', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Keep for next time', onPress: () => activeId && actions.finish.mutate([activeId, 'reset'])},
      {text: 'Remove them', style: 'destructive', onPress: () => activeId && actions.finish.mutate([activeId, 'remove'])},
    ]);

  const openProduct = (gtin: string) => navigation.navigate('ProductsTab', {screen: 'SavedProduct', params: {gtin}});

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.listsScroll} contentContainerStyle={styles.lists}>
          {lists.map(l => (
            <TouchableOpacity
              key={l.id}
              onPress={() => setListId(l.id)}
              onLongPress={() => setOptionsFor({id: l.id, name: l.name, index: lists.indexOf(l), count: lists.length})}
              style={[styles.listChip, l.id === activeId && styles.listChipOn]}
              accessibilityRole="button"
              accessibilityState={{selected: l.id === activeId}}
              accessibilityHint="Long press for list options">
              <Text style={[styles.listChipText, l.id === activeId && styles.listChipTextOn]}>
                {l.name} {l.uncheckedCount ? `(${l.uncheckedCount})` : ''}
              </Text>
            </TouchableOpacity>
          ))}
          {newListName === null ? (
            <TouchableOpacity onPress={() => setNewListName('')} style={styles.listChip} accessibilityRole="button">
              <Text style={styles.listChipText}>+ New list</Text>
            </TouchableOpacity>
          ) : (
            <TextInput
              autoFocus
              value={newListName}
              onChangeText={setNewListName}
              onSubmitEditing={createList}
              onBlur={createList}
              placeholder="List name"
              style={styles.newListInput}
              returnKeyType="done"
              maxLength={40}
            />
          )}
        </ScrollView>

        {activeList ? (
          <TouchableOpacity style={styles.storeRow} onPress={() => setStoreSheet(true)} accessibilityRole="button" accessibilityHint="Choose this list's store and how you'll shop">
            <Text style={styles.storeRowText} numberOfLines={1}>
              {store ? `🏬 ${store.name} · ${FULFILMENT_LABELS[activeList.fulfilment]}` : '🏬 Choose a store for prices, sales and aisles'}
            </Text>
            <Text style={styles.storeRowLink}>{store ? 'Change ›' : '›'}</Text>
          </TouchableOpacity>
        ) : null}
        {store && saleCount ? (
          <Text style={styles.saleSummary}>🏷 {saleCount} item{saleCount === 1 ? ' is' : 's are'} on sale at {store.name}</Text>
        ) : null}

        {recallCount ? (
          <View style={[styles.banner, styles.recallBanner]} accessibilityRole="alert">
            <Text style={styles.bannerText}>
              {recallCount} item{recallCount === 1 ? ' on this list matches' : 's on this list match'} an FDA recall by exact
              barcode. Check the lot or date codes on the package, and don't use it if it's affected. Search the recall
              number at FDA.gov for details.
            </Text>
          </View>
        ) : null}

        {recheckCount ? (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              {recheckCount} item{recheckCount === 1 ? ' has' : 's have'} changed ingredients since you approved
              {recheckCount === 1 ? ' it' : ' them'}. Tap to review before you buy.
            </Text>
          </View>
        ) : null}

        {activeId ? <AdvisorCard listId={activeId} /> : null}

        {activeId ? (
          <TouchableOpacity
            style={styles.scanToList}
            onPress={() => navigation.navigate('ScanToList', {listId: activeId, listName: lists.find(l => l.id === activeId)?.name ?? 'List'})}
            accessibilityRole="button"
            accessibilityHint="Scan barcodes to add products to this list">
            <Text style={styles.scanToListText}>📷  Scan items to this list</Text>
          </TouchableOpacity>
        ) : null}

        {activeId ? (
          <TouchableOpacity
            style={styles.scanToList}
            onPress={() => setVoiceOpen(true)}
            accessibilityRole="button"
            accessibilityHint="Say or type several items at once">
            <Text style={styles.scanToListText}>🎤  Say several items</Text>
          </TouchableOpacity>
        ) : null}

        {store && store.retailer === 'kroger' && unchecked.some(i => i.gtin) ? (
          <TouchableOpacity
            style={styles.scanToList}
            onPress={() => setCartOpen(true)}
            accessibilityRole="button"
            accessibilityHint="Review and add this list's products to your Kroger cart">
            <Text style={styles.scanToListText}>🛒  Send to Kroger cart</Text>
          </TouchableOpacity>
        ) : null}

        {instacartEnabled && activeId && unchecked.length ? (
          <TouchableOpacity
            style={styles.scanToList}
            onPress={() => setInstacartOpen(true)}
            accessibilityRole="button"
            accessibilityHint="Review this list, then shop it at a store of your choice on Instacart">
            <Text style={styles.scanToListText}>🥕  Shop with Instacart</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.addRow}>
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={addText}
            placeholder="Add an item (e.g. bananas)"
            style={styles.addInput}
            returnKeyType="done"
            maxLength={80}
          />
          <TouchableOpacity onPress={addText} style={styles.addButton} accessibilityRole="button" accessibilityLabel="Add item">
            <Text style={styles.addButtonText}>Add</Text>
          </TouchableOpacity>
        </View>

        {unchecked.length === 0 && checked.length === 0 ? (
          <Text style={styles.empty}>
            Your list is empty. Add approved products below, or from any product's Insights screen.
          </Text>
        ) : null}
        {unchecked.map(i => (
          <ItemRow key={i.id} item={i} info={i.gtin ? storeInfo[i.gtin] : undefined} onOpen={i.gtin ? () => openProduct(i.gtin!) : undefined} />
        ))}
        {checked.length ? (
          <>
            <Text style={styles.sectionLabel}>In the cart ({checked.length})</Text>
            {checked.map(i => (
              <ItemRow key={i.id} item={i} info={i.gtin ? storeInfo[i.gtin] : undefined} onOpen={i.gtin ? () => openProduct(i.gtin!) : undefined} />
            ))}
            <TouchableOpacity onPress={finishTrip} style={styles.finish} accessibilityRole="button">
              <Text style={styles.finishText}>Finish shopping trip</Text>
            </TouchableOpacity>
          </>
        ) : null}

        {quickAdd.length && activeId ? (
          <>
            <Text style={styles.sectionLabel}>Add from your approved products</Text>
            {quickAdd.map(p => (
              <TouchableOpacity
                key={p.gtin}
                style={styles.quick}
                onPress={() => actions.addProduct.mutate([activeId, p.gtin, productListLabel(p.name, p.brand)])}
                accessibilityRole="button"
                accessibilityLabel={`Add ${p.name}`}>
                <Text style={styles.quickPlus}>+</Text>
                <View style={styles.itemBody}>
                  <Text style={styles.itemLabel} numberOfLines={1}>{displayProductName(p.name, p.brand)}</Text>
                  {p.recheckNeeded ? <ApprovalBadge status={null} recheck /> : null}
                </View>
              </TouchableOpacity>
            ))}
          </>
        ) : null}

        <Text style={styles.note}>
          Approval reflects your own choice, not a safety certification. Retailer substitutions may differ
          from your approved products.
        </Text>
      </ScrollView>
      <ListOptionsSheet
        target={optionsFor}
        onClose={() => setOptionsFor(null)}
        onRename={(id, name) => actions.rename.mutate([id, name])}
        onDuplicate={async (id, name) => setListId(await actions.duplicate.mutateAsync([id, name]))}
        onMove={(id, dir) => actions.move.mutate([id, dir])}
        onDelete={confirmDelete}
      />
      {store && activeList ? (
        <SendToCartSheet
          visible={cartOpen}
          storeName={store.name}
          fulfilment={activeList.fulfilment}
          items={items}
          info={storeInfo}
          onNeedConnect={() => {
            setCartOpen(false);
            rootNav.navigate('MyStores');
          }}
          onClose={() => setCartOpen(false)}
        />
      ) : null}
      {activeList ? (
        <InstacartSheet
          visible={instacartOpen}
          listName={activeList.name}
          items={items}
          onClose={() => setInstacartOpen(false)}
        />
      ) : null}
      <ListStoreSheet
        list={storeSheet ? activeList : null}
        stores={stores}
        onSave={(storeId, fulfilment) => activeId && storeActions.setForList.mutate([activeId, storeId, fulfilment])}
        onFindStores={() => {
          setStoreSheet(false);
          rootNav.navigate('MyStores');
        }}
        onClose={() => setStoreSheet(false)}
      />
      <VoiceAddSheet
        listId={voiceOpen ? activeId : null}
        listName={lists.find(l => l.id === activeId)?.name ?? 'List'}
        onClose={() => setVoiceOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.background},
  content: {padding: spacing.md, paddingBottom: spacing.xl},
  listsScroll: {flexGrow: 0},
  lists: {paddingBottom: spacing.sm, alignItems: 'center'},
  listChip: {borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: borderRadius.full, paddingVertical: spacing.xs, paddingHorizontal: spacing.md, marginRight: spacing.xs},
  listChipOn: {backgroundColor: colors.primary, borderColor: colors.primary},
  listChipText: {fontSize: fontSizes.sm, fontWeight: '600', color: colors.textPrimary},
  listChipTextOn: {color: colors.white},
  newListInput: {borderWidth: 1, borderColor: colors.primary, borderRadius: borderRadius.full, paddingVertical: spacing.xs, paddingHorizontal: spacing.md, minWidth: 140, fontSize: fontSizes.sm, backgroundColor: colors.surface},
  banner: {backgroundColor: colors.warningLight, borderRadius: borderRadius.md, padding: spacing.sm, marginBottom: spacing.sm},
  bannerText: {fontSize: fontSizes.sm, color: colors.textPrimary},
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    marginBottom: spacing.sm,
  },
  storeRowText: {flex: 1, fontSize: fontSizes.sm, color: colors.textPrimary},
  storeRowLink: {fontSize: fontSizes.sm, color: colors.primary, fontWeight: '700', marginLeft: spacing.sm},
  saleSummary: {fontSize: fontSizes.sm, color: colors.primary, fontWeight: '600', marginBottom: spacing.sm},
  storeInfo: {fontSize: fontSizes.xs, color: colors.textSecondary, marginTop: 2},
  sale: {color: colors.primary, fontWeight: '700'},
  outOfStock: {color: colors.danger},
  recallBanner: {backgroundColor: colors.dangerLight},
  recall: {fontSize: fontSizes.xs, color: colors.danger, fontWeight: '600', marginTop: 2},
  scanToList: {borderWidth: 1, borderColor: colors.primary, borderRadius: borderRadius.lg, paddingVertical: spacing.sm, alignItems: 'center', marginBottom: spacing.sm, backgroundColor: colors.surface},
  scanToListText: {color: colors.primary, fontWeight: '700', fontSize: fontSizes.md},
  addRow: {flexDirection: 'row', marginBottom: spacing.sm},
  addInput: {flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: borderRadius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSizes.md},
  addButton: {backgroundColor: colors.primary, borderRadius: borderRadius.lg, paddingHorizontal: spacing.md, justifyContent: 'center', marginLeft: spacing.xs},
  addButtonText: {color: colors.white, fontWeight: '700'},
  empty: {fontSize: fontSizes.sm, color: colors.textSecondary, textAlign: 'center', marginVertical: spacing.lg, lineHeight: 20},
  item: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: borderRadius.lg, padding: spacing.sm, marginBottom: spacing.xs},
  itemChecked: {opacity: 0.6},
  checkbox: {width: 28, height: 28, borderRadius: borderRadius.sm, borderWidth: 2, borderColor: colors.textDisabled, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm},
  checkboxOn: {backgroundColor: colors.primary, borderColor: colors.primary},
  checkmark: {color: colors.white, fontWeight: '800'},
  itemBody: {flex: 1},
  itemLabel: {fontSize: fontSizes.md, color: colors.textPrimary, fontWeight: '600'},
  itemLabelChecked: {textDecorationLine: 'line-through'},
  qty: {flexDirection: 'row', alignItems: 'center', marginLeft: spacing.sm},
  qtyButton: {width: 30, height: 30, borderRadius: 15, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center'},
  qtyButtonText: {fontSize: fontSizes.lg, color: colors.textPrimary, lineHeight: 22},
  qtyText: {minWidth: 24, textAlign: 'center', fontWeight: '700', color: colors.textPrimary},
  sectionLabel: {fontSize: fontSizes.xs, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', marginTop: spacing.md, marginBottom: spacing.xs},
  finish: {alignSelf: 'center', marginTop: spacing.sm, borderWidth: 1, borderColor: colors.primary, borderRadius: borderRadius.lg, paddingVertical: spacing.xs, paddingHorizontal: spacing.md},
  finishText: {color: colors.primary, fontWeight: '700'},
  quick: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: borderRadius.lg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, padding: spacing.sm, marginBottom: spacing.xs},
  quickPlus: {fontSize: fontSizes.xl, color: colors.primary, fontWeight: '800', width: 28, textAlign: 'center', marginRight: spacing.sm},
  note: {fontSize: fontSizes.xs, color: colors.textSecondary, fontStyle: 'italic', textAlign: 'center', marginTop: spacing.lg},
});
