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
import {notifyRecalls, scheduleWeeklyReminders} from './src/services/notificationService';
import {syncRecalls} from './src/services/recallSync';

/** Daily recall check (no-op if done in the last 24 h); failures retry next time. */
function checkRecalls() {
  syncRecalls(notifyRecalls)
    .then(() => queryClient.invalidateQueries({queryKey: ['lists']}))
    .catch(() => {});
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
    checkRecalls();
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'background') {
        wasInBackground.current = true;
      } else if (nextAppState === 'active' && wasInBackground.current) {
        wasInBackground.current = false;
        checkRecalls();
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
