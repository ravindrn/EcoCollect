import { ActivityIndicator, View } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { useAuth } from "../contexts/AuthContext";
import { AuthStack } from "./AuthStack";
import { AppTabs } from "./AppTabs";
import { colors } from "../theme/colors";
import { useEffect } from "react";
import { registerForPushNotifications } from "../services/pushNotifications";

export function RootNavigator() {
  const { user, initializing } = useAuth();

  useEffect(() => {
    if (!initializing && user?.role === "CITIZEN") {
      void registerForPushNotifications();
    }
  }, [user?.id, user?.role, initializing]);

  if (initializing) {
    return (
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: colors.background }}
      >
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {user ? <AppTabs /> : <AuthStack />}
    </NavigationContainer>
  );
}
