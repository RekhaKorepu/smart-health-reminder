import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Colors, Spacing, FontSize, FontWeight, Radius, Shadow } from "../theme";
import { authApi, setAuthToken, setCurrentUserId } from "../api/client";

interface AuthScreenProps {
  onSuccess: (token: string, user: { id: string; name: string; phoneNumber: string; role: string }) => void;
}

export function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [activeTab, setActiveTab] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"DEPENDENT" | "CAREGIVER">("DEPENDENT");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    // Basic validations
    if (!phoneNumber || !phoneNumber.trim()) {
      Alert.alert("Input Error", "Phone number is required.");
      return;
    }

    const e164Regex = /^\+[1-9]\d{1,14}$/;
    if (!e164Regex.test(phoneNumber.trim())) {
      Alert.alert("Format Error", "Phone number must be in E.164 format (e.g. +15551112222).");
      return;
    }

    if (!password || password.length < 8) {
      Alert.alert("Validation Error", "Password must be at least 8 characters long.");
      return;
    }

    if (activeTab === "register" && (!name || name.trim().length < 2)) {
      Alert.alert("Validation Error", "Please enter a valid name (at least 2 characters).");
      return;
    }

    setLoading(true);
    try {
      if (activeTab === "login") {
        const res = await authApi.login({
          phoneNumber: phoneNumber.trim(),
          password,
        });

        // Set auth state
        setAuthToken(res.token);
        setCurrentUserId(res.user.id);

        Alert.alert("Welcome Back!", `Signed in successfully as ${res.user.name}.`);
        onSuccess(res.token, res.user);
      } else {
        const res = await authApi.register({
          name: name.trim(),
          phoneNumber: phoneNumber.trim(),
          password,
          role,
        });

        // Set auth state
        setAuthToken(res.token);
        setCurrentUserId(res.user.id);

        Alert.alert("Registration Complete!", `Welcome to Smart Health Reminder, ${res.user.name}!`);
        onSuccess(res.token, res.user);
      }
    } catch (err: any) {
      const msg = err.body?.message ?? err.message ?? "An unexpected error occurred.";
      Alert.alert("Authentication Failed", msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={styles.container}
    >
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.headerArea}>
          <Text style={styles.brandTitle}>Smart Health Reminder 🩺</Text>
          <Text style={styles.brandSub}>Secure Medication & Caregiver Linkage</Text>
        </View>

        {/* Tabs */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === "login" && styles.tabActive]}
            onPress={() => {
              setActiveTab("login");
              setName("");
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeTab === "login" && styles.tabTextActive]}>
              Sign In
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabButton, activeTab === "register" && styles.tabActive]}
            onPress={() => {
              setActiveTab("register");
            }}
            activeOpacity={0.8}
          >
            <Text style={[styles.tabText, activeTab === "register" && styles.tabTextActive]}>
              Create Account
            </Text>
          </TouchableOpacity>
        </View>

        {/* Form Card */}
        <View style={styles.formCard}>
          {activeTab === "register" && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>FULL NAME</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. John Doe"
                placeholderTextColor={Colors.textMuted}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
              />
            </View>
          )}

          <View style={styles.inputGroup}>
            <Text style={styles.label}>PHONE NUMBER (E.164 FORMAT)</Text>
            <TextInput
              style={styles.input}
              placeholder="e.g. +15551112222"
              placeholderTextColor={Colors.textMuted}
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              keyboardType="phone-pad"
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>PASSWORD (MIN 8 CHARACTERS)</Text>
            <TextInput
              style={styles.input}
              placeholder="••••••••"
              placeholderTextColor={Colors.textMuted}
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>

          {activeTab === "register" && (
            <View style={styles.inputGroup}>
              <Text style={styles.label}>SELECT YOUR ACCOUNT ROLE</Text>
              <View style={styles.roleContainer}>
                <TouchableOpacity
                  style={[styles.roleBtn, role === "DEPENDENT" && styles.roleBtnActive]}
                  onPress={() => setRole("DEPENDENT")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.roleText, role === "DEPENDENT" && styles.roleTextActive]}>
                    👴 Dependent
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.roleBtn, role === "CAREGIVER" && styles.roleBtnActive]}
                  onPress={() => setRole("CAREGIVER")}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.roleText, role === "CAREGIVER" && styles.roleTextActive]}>
                    🩺 Caregiver
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <TouchableOpacity
            style={styles.submitBtn}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.8}
          >
            {loading ? (
              <ActivityIndicator color={Colors.white} />
            ) : (
              <Text style={styles.submitBtnText}>
                {activeTab === "login" ? "Sign In Securely 🚀" : "Register Profile 🔑"}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  scroll: {
    padding: Spacing.xl,
    justifyContent: "center",
    flexGrow: 1,
  },
  headerArea: {
    alignItems: "center",
    marginBottom: Spacing.xxl,
    marginTop: Spacing.xl,
  },
  brandTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.xl,
    fontWeight: FontWeight.extrabold,
    marginBottom: Spacing.sm,
  },
  brandSub: {
    color: Colors.textSecondary,
    fontSize: FontSize.base,
    textAlign: "center",
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.md,
    padding: Spacing.xs,
    marginBottom: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderRadius: Radius.sm,
  },
  tabActive: {
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabText: {
    color: Colors.textSecondary,
    fontSize: FontSize.base,
    fontWeight: FontWeight.medium,
  },
  tabTextActive: {
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },
  formCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.md,
  },
  inputGroup: {
    marginBottom: Spacing.base,
  },
  label: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
  },
  input: {
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.textPrimary,
    fontSize: FontSize.base,
    padding: Spacing.md,
  },
  roleContainer: {
    flexDirection: "row",
    gap: Spacing.md,
    marginTop: 2,
  },
  roleBtn: {
    flex: 1,
    backgroundColor: Colors.bgElevated,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingVertical: 12,
    alignItems: "center",
  },
  roleBtnActive: {
    borderColor: Colors.accent,
    borderWidth: 2,
    backgroundColor: Colors.accentLight,
  },
  roleText: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  roleTextActive: {
    color: Colors.textPrimary,
    fontWeight: FontWeight.bold,
  },
  submitBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.base,
    alignItems: "center",
    marginTop: Spacing.base,
    height: 52,
    justifyContent: "center",
  },
  submitBtnText: {
    color: Colors.white,
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
  },
});
