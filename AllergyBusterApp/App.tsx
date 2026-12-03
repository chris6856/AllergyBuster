import React, {useEffect, useRef} from 'react';
import {AppState} from 'react-native';
import {NavigationContainer, useNavigationContainerRef} from '@react-navigation/native';
import {QueryClientProvider} from '@tanstack/react-query';
import {GestureHandlerRootView} from 'react-native-gesture-handler';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {queryClient} from './src/store/queryClient';
import {RootNavigator} from './src/navigation/RootNavigator';
import {ErrorBoundary} from './src/components/ErrorBoundary';
import {PurchaseProvider} from './src/providers/PurchaseProvider';
import {ScanCountProvider} from './src/providers/ScanCountProvider';
import {AllergyProfileProvider} from './src/providers/AllergyProfileProvider';
import {PreferencesProvider} from './src/providers/PreferencesProvider';
import {notifyIngredientChanges, notifyRecalls, scheduleWeeklyReminders} from './src/services/notificationService';
import {syncRecalls} from './src/services/recallSync';
import {runWeeklyRecheck} from './src/services/savedRecheck';
import {consumeSkipHomeReset} from './src/navigation/resetGuard';

/**
 * Background monitoring: the daily recall check, then the weekly recheck of
 * saved products. Each is a no-op until it's due; failures retry next time.
 */
let monitoring = false;
function runMonitoring() {
  if (monitoring) {
    return;
  }
  monitoring = true;
  syncRecalls(notifyRecalls)
    .catch(() => {})
    .then(() => runWeeklyRecheck(notifyIngredientChanges))
    .catch(() => {})
    .then(() => {
      queryClient.invalidateQueries({queryKey: ['lists']});
      queryClient.invalidateQueries({queryKey: ['pantry']});
      monitoring = false;
    });
}

export default function App() {
  const navigationRef = useNavigationContainerRef();
  // Track whether the app reached 'background' since the last foreground.
  // We cannot use a simple prev→next comparison because on iOS returning from
  // background fires background → inactive → active, so by the time 'active'
  // fires the previous state is 'inactive', not 'background', and the check
  // silently fails. A separate boolean survives that intermediate step.
  const wasInBackground = useRef(false);

  useEffect(() => {
    // Reschedule silently on every launch — no-op if permission not granted.
    // Keeps reminders alive after reinstalls or OS notification resets.
    scheduleWeeklyReminders().catch(() => {});
    runMonitoring();
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'background') {
        wasInBackground.current = true;
      } else if (nextAppState === 'active' && wasInBackground.current) {
        wasInBackground.current = false;
        runMonitoring();
        if (consumeSkipHomeReset()) {
          return; // e.g. back from Kroger sign-in: stay where the user was
        }
        navigationRef.current?.resetRoot({
          index: 0,
          routes: [
            {
              name: 'MainTabs',
              state: {
                index: 0,
                routes: [{name: 'Home'}],
              },
            },
          ],
        });
      }
    });
    return () => subscription.remove();
  }, [navigationRef]);

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{flex: 1}}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <ScanCountProvider>
              <PurchaseProvider>
                <AllergyProfileProvider>
                  <PreferencesProvider>
                    <NavigationContainer ref={navigationRef}>
                      <RootNavigator />
                    </NavigationContainer>
                  </PreferencesProvider>
                </AllergyProfileProvider>
              </PurchaseProvider>
            </ScanCountProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
