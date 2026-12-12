import notifee, {
  AlarmType,
  AndroidImportance,
  AuthorizationStatus,
  RepeatFrequency,
  TriggerType,
} from '@notifee/react-native';
import {Platform} from 'react-native';
import type {RecallMatch} from '../storage/recallStore';

const CHANNEL_ID = 'allergybuster_reminders';

/** Android status-bar icon (white heart silhouette in res/drawable-xxxhdpi etc., ic_notification.png) and tint. */
const ANDROID_ICON = {smallIcon: 'ic_notification', color: '#2E7D32'};

// 0 = Sunday, 1 = Monday, … 6 = Saturday. IDs are kept from 1.x so the new
// text replaces the old reminders on phones that already scheduled them.
const REMINDERS = [
  {
    id: 'reminder_wednesday',
    title: 'More than flavor in the spice rack? 🧂',
    body: "Seasoning blends and spice mixes often hide MSG, sugar and salt. Scan the label with YourHealthIQ to see what's really in the jar.",
    dayOfWeek: 3,
    hour: 10,
    minute: 0,
  },
  {
    id: 'reminder_friday',
    title: 'Going out tonight? 🍽️',
    body: 'YourHealthIQ finds restaurants near you and shows their menu items with allergens, so you can ask the right questions before you order.',
    dayOfWeek: 5,
    hour: 16,
    minute: 0,
  },
  {
    id: 'reminder_saturday',
    title: 'How processed is your cart? 🛒',
    body: 'Many packaged foods are ultra-processed. Scan before you buy: YourHealthIQ shows how processed a product is and suggests simpler alternatives.',
    dayOfWeek: 6,
    hour: 9,
    minute: 0,
  },
];

function nextOccurrence(dayOfWeek: number, hour: number, minute: number): Date {
  const now = new Date();
  const target = new Date();
  target.setHours(hour, minute, 0, 0);

  const daysUntil = (dayOfWeek - now.getDay() + 7) % 7;
  if (daysUntil === 0 && target.getTime() <= now.getTime()) {
    // Same day but the time has already passed — push to next week.
    target.setDate(target.getDate() + 7);
  } else {
    target.setDate(target.getDate() + daysUntil);
  }

  return target;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const settings = await notifee.requestPermission();
  return (
    settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
    settings.authorizationStatus === AuthorizationStatus.PROVISIONAL
  );
}

async function notificationsAllowed(): Promise<boolean> {
  const settings = await notifee.getNotificationSettings();
  return (
    settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
    settings.authorizationStatus === AuthorizationStatus.PROVISIONAL
  );
}

const RECALL_CHANNEL_ID = 'allergybuster_recalls';

/**
 * Tells the user that items on their shopping lists have been recalled.
 * Returns false (so they're retried later) if notifications are off.
 */
export async function notifyRecalls(matches: RecallMatch[]): Promise<boolean> {
  if (matches.length === 0 || !(await notificationsAllowed())) {
    return false;
  }
  if (Platform.OS === 'android') {
    await notifee.createChannel({id: RECALL_CHANNEL_ID, name: 'Recall alerts', importance: AndroidImportance.HIGH});
  }
  const first = matches[0];
  const title = matches.length === 1 ? `Recall: ${first.label}` : `${matches.length} items on your lists were recalled`;
  const body =
    matches.length === 1
      ? `On "${first.listName}". FDA ${first.recall.classification}: ${first.recall.reason}`
      : matches.map(m => m.label).slice(0, 4).join(', ');
  await notifee.displayNotification({
    id: `recall_${first.recall.id}`,
    title,
    body,
    android: {channelId: RECALL_CHANNEL_ID, pressAction: {id: 'default'}, ...ANDROID_ICON},
  });
  return true;
}

/** Weekly recheck: saved products whose ingredients changed since the user decided. */
export async function notifyIngredientChanges(changed: {gtin: string; name: string}[]): Promise<boolean> {
  if (changed.length === 0 || !(await notificationsAllowed())) {
    return false;
  }
  if (Platform.OS === 'android') {
    await notifee.createChannel({id: CHANNEL_ID, name: 'Weekly Reminders', importance: AndroidImportance.DEFAULT});
  }
  await notifee.displayNotification({
    id: 'saved_recheck',
    title: changed.length === 1 ? `Ingredients changed: ${changed[0].name}` : `${changed.length} saved products changed ingredients`,
    body:
      changed.length === 1
        ? 'It changed since you reviewed it. Open My Products to check it again before you buy.'
        : `${changed.map(c => c.name).slice(0, 3).join(', ')}. Open My Products to check them again before you buy.`,
    android: {channelId: CHANNEL_ID, pressAction: {id: 'default'}, ...ANDROID_ICON},
  });
  return true;
}

export async function scheduleWeeklyReminders(): Promise<void> {
  if (!(await notificationsAllowed())) {
    return;
  }

  if (Platform.OS === 'android') {
    await notifee.createChannel({
      id: CHANNEL_ID,
      name: 'Weekly Reminders',
      importance: AndroidImportance.DEFAULT,
    });
  }

  for (const r of REMINDERS) {
    await notifee.createTriggerNotification(
      {
        id: r.id,
        title: r.title,
        body: r.body,
        android: {
          channelId: CHANNEL_ID,
          ...ANDROID_ICON,
          pressAction: {id: 'default'},
        },
      },
      {
        type: TriggerType.TIMESTAMP,
        timestamp: nextOccurrence(r.dayOfWeek, r.hour, r.minute).getTime(),
        repeatFrequency: RepeatFrequency.WEEKLY,
        alarmManager: {
          // Inexact alarm — no special permission required.
          // Weekly reminders don't need precision beyond ~30 minutes.
          type: AlarmType.SET_AND_ALLOW_WHILE_IDLE,
        },
      },
    );
  }
}
