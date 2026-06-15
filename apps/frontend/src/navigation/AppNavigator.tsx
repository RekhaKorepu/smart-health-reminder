import React, { useState } from "react";
import { View, Text, TouchableOpacity, SafeAreaView } from "react-native";
import { NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { Colors, FontSize, FontWeight, Spacing, Radius } from "../theme";

import { HomeScreen } from "../screens/HomeScreen";
import { MedicationsScreen } from "../screens/MedicationsScreen";
import { MedicationDetailScreen } from "../screens/MedicationDetailScreen";
import { AddMedicationScreen } from "../screens/AddMedicationScreen";
import { AdherenceScreen } from "../screens/AdherenceScreen";
import { HydrationScreen } from "../screens/HydrationScreen";
import { HydrationSetupScreen } from "../screens/HydrationSetupScreen";
import { LinkageSetupScreen } from "../screens/LinkageSetupScreen";
import { CaregiverDashboardScreen } from "../screens/CaregiverDashboardScreen";
import { AuthScreen } from "../screens/AuthScreen";
import { currentUserId, setCurrentUserId, setAuthToken } from "../api/client";

// ─── Stack param types ────────────────────────────────────────────────────────

export type MedicationStackParamList = {
  MedicationsList: undefined;
  MedicationDetail: { medicationId: string };
  AddMedication: undefined;
};

export type HydrationStackParamList = {
  HydrationMain: undefined;
  HydrationSetup: undefined;
};

export type CaregiverStackParamList = {
  CaregiverDashboard: undefined;
  LinkageSetup: undefined;
};

const Tab = createBottomTabNavigator();
const MedStack = createNativeStackNavigator<MedicationStackParamList>();
const HydStack = createNativeStackNavigator<HydrationStackParamList>();
const CaregiverStackNav = createNativeStackNavigator<CaregiverStackParamList>();

// ─── Tab icon component ───────────────────────────────────────────────────────

function TabIcon({ emoji }: { emoji: string; label: string; focused: boolean }) {
  return (
    <View style={{ alignItems: "center", gap: 2 }}>
      <Text style={{ fontSize: 22 }}>{emoji}</Text>
    </View>
  );
}

// ─── Medication stack ─────────────────────────────────────────────────────────

function MedicationStack() {
  return (
    <MedStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: Colors.bg },
        headerTintColor: Colors.textPrimary,
        headerTitleStyle: { fontWeight: FontWeight.semibold, fontSize: FontSize.md },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.bg },
      }}
    >
      <MedStack.Screen
        name="MedicationsList"
        component={MedicationsScreen}
        options={{ title: "Medications", headerShown: false }}
      />
      <MedStack.Screen
        name="MedicationDetail"
        component={MedicationDetailScreen}
        options={{ title: "Medication Details" }}
      />
      <MedStack.Screen
        name="AddMedication"
        component={AddMedicationScreen}
        options={{ title: "Add Medication", presentation: "modal" }}
      />
    </MedStack.Navigator>
  );
}

// ─── Hydration stack ──────────────────────────────────────────────────────────

function HydrationStack() {
  return (
    <HydStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: Colors.bg },
        headerTintColor: Colors.textPrimary,
        headerTitleStyle: { fontWeight: FontWeight.semibold, fontSize: FontSize.md },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.bg },
      }}
    >
      <HydStack.Screen
        name="HydrationMain"
        component={HydrationScreen}
        options={{ headerShown: false }}
      />
      <HydStack.Screen
        name="HydrationSetup"
        component={HydrationSetupScreen}
        options={{ title: "Hydration Setup", presentation: "modal" }}
      />
    </HydStack.Navigator>
  );
}

// ─── Caregiver stack ──────────────────────────────────────────────────────────

function CaregiverStack() {
  return (
    <CaregiverStackNav.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: Colors.bg },
        headerTintColor: Colors.textPrimary,
        headerTitleStyle: { fontWeight: FontWeight.semibold, fontSize: FontSize.md },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: Colors.bg },
      }}
    >
      <CaregiverStackNav.Screen
        name="CaregiverDashboard"
        component={CaregiverDashboardScreen}
        options={{ title: "Caregiver Dashboard", headerShown: false }}
      />
      <CaregiverStackNav.Screen
        name="LinkageSetup"
        component={LinkageSetupScreen}
        options={{ title: "Linkage Setup" }}
      />
    </CaregiverStackNav.Navigator>
  );
}

// ─── Simulation Switcher component ────────────────────────────────────────────

interface SimulationSwitcherProps {
  currentId: string;
  onSwitch: (id: string) => void;
  onLogout: () => void;
}

function SimulationSwitcher({ currentId, onSwitch, onLogout }: SimulationSwitcherProps) {
  return (
    <View
      style={{
        backgroundColor: Colors.bgCard,
        borderBottomWidth: 1,
        borderBottomColor: Colors.border,
        paddingHorizontal: Spacing.base,
        paddingVertical: Spacing.sm,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: Spacing.sm }}>
        <Text style={{ color: Colors.textSecondary, fontSize: FontSize.xs, fontWeight: FontWeight.semibold, letterSpacing: 0.8 }}>
          🧪 SIMULATOR
        </Text>
        <TouchableOpacity onPress={onLogout} activeOpacity={0.8} style={{ paddingHorizontal: Spacing.xs }}>
          <Text style={{ color: Colors.danger, fontSize: FontSize.xs, fontWeight: FontWeight.bold }}>🚪 Logout</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: "row", gap: Spacing.sm }}>
        <TouchableOpacity
          style={{
            backgroundColor: currentId === "user-demo-001" ? Colors.accent : Colors.bgElevated,
            paddingVertical: 6,
            paddingHorizontal: 12,
            borderRadius: Radius.sm,
            borderWidth: 1,
            borderColor: currentId === "user-demo-001" ? Colors.accent : Colors.border,
          }}
          onPress={() => onSwitch("user-demo-001")}
          activeOpacity={0.8}
        >
          <Text style={{ color: currentId === "user-demo-001" ? Colors.white : Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold }}>
            👴 Dependent
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={{
            backgroundColor: currentId === "caregiver-demo-001" ? Colors.accent : Colors.bgElevated,
            paddingVertical: 6,
            paddingHorizontal: 12,
            borderRadius: Radius.sm,
            borderWidth: 1,
            borderColor: currentId === "caregiver-demo-001" ? Colors.accent : Colors.border,
          }}
          onPress={() => onSwitch("caregiver-demo-001")}
          activeOpacity={0.8}
        >
          <Text style={{ color: currentId === "caregiver-demo-001" ? Colors.white : Colors.textPrimary, fontSize: FontSize.sm, fontWeight: FontWeight.bold }}>
            🩺 Caregiver
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── Root navigator ───────────────────────────────────────────────────────────

export function AppNavigator() {
  const [token, setToken] = useState<string>("");
  const [simUserId, setSimUserId] = useState(currentUserId);

  const handleSwitchUser = (newId: string) => {
    setCurrentUserId(newId);
    setSimUserId(newId);
  };

  const handleAuthSuccess = (newToken: string, user: { id: string }) => {
    setAuthToken(newToken);
    setCurrentUserId(user.id);
    setToken(newToken);
    setSimUserId(user.id);
  };

  const handleLogout = () => {
    setAuthToken("");
    setCurrentUserId("user-demo-001");
    setToken("");
    setSimUserId("user-demo-001");
  };

  return (
    <NavigationContainer>
      <View style={{ flex: 1, backgroundColor: Colors.bg }}>
        {!token ? (
          <AuthScreen onSuccess={handleAuthSuccess} />
        ) : (
          <>
            <SafeAreaView style={{ backgroundColor: Colors.bgCard }}>
              <SimulationSwitcher currentId={simUserId} onSwitch={handleSwitchUser} onLogout={handleLogout} />
            </SafeAreaView>
            <Tab.Navigator
              key={simUserId}
              screenOptions={{
                headerStyle: { backgroundColor: Colors.bg },
                headerTintColor: Colors.textPrimary,
                headerTitleStyle: { fontWeight: FontWeight.bold, fontSize: FontSize.lg },
                headerShadowVisible: false,
                tabBarStyle: {
                  backgroundColor: Colors.bgCard,
                  borderTopColor: Colors.border,
                  borderTopWidth: 1,
                  height: 80,
                  paddingBottom: 16,
                  paddingTop: 8,
                },
                tabBarActiveTintColor: Colors.accent,
                tabBarInactiveTintColor: Colors.textMuted,
                tabBarLabelStyle: {
                  fontSize: FontSize.xs,
                  fontWeight: FontWeight.medium,
                  marginTop: 2,
                },
              }}
            >
              <Tab.Screen
                name="Home"
                component={HomeScreen}
                options={{
                  title: "Today",
                  headerShown: false,
                  tabBarIcon: ({ focused }) => <TabIcon emoji="🏠" label="Home" focused={focused} />,
                }}
              />
              <Tab.Screen
                name="Medications"
                component={MedicationStack}
                options={{
                  title: "Medications",
                  headerShown: false,
                  tabBarIcon: ({ focused }) => <TabIcon emoji="💊" label="Medications" focused={focused} />,
                }}
              />
              <Tab.Screen
                name="Hydration"
                component={HydrationStack}
                options={{
                  title: "Hydration",
                  headerShown: false,
                  tabBarActiveTintColor: Colors.teal,
                  tabBarIcon: ({ focused }) => <TabIcon emoji="💧" label="Hydration" focused={focused} />,
                }}
              />
              <Tab.Screen
                name="Adherence"
                component={AdherenceScreen}
                options={{
                  title: "Adherence",
                  tabBarIcon: ({ focused }) => <TabIcon emoji="📊" label="Adherence" focused={focused} />,
                  headerStyle: { backgroundColor: Colors.bg },
                  headerShadowVisible: false,
                }}
              />
              <Tab.Screen
                name="Caregiver"
                component={CaregiverStack}
                options={{
                  title: "Caregiver",
                  headerShown: false,
                  tabBarIcon: ({ focused }) => <TabIcon emoji="🩺" label="Caregiver" focused={focused} />,
                }}
              />
            </Tab.Navigator>
          </>
        )}
      </View>
    </NavigationContainer>
  );
}
