import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Switch,
} from "react-native";
import { Colors, Spacing, FontSize, FontWeight, Radius, Shadow } from "../theme";
import { caregiverApi, currentUserId } from "../api/client";
import type { LinkageToken } from "../api/client";

export function LinkageSetupScreen() {
  const [activeTab, setActiveTab] = useState<"dependent" | "caregiver">("dependent");
  const [token, setToken] = useState<LinkageToken | null>(null);
  const [loadingToken, setLoadingToken] = useState(false);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [pendingRequests, setPendingRequests] = useState<any[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);

  // Caregiver fields
  const [inputToken, setInputToken] = useState("");
  const [permMeds, setPermMeds] = useState(true);
  const [permHydration, setPermHydration] = useState(true);
  const [permAlerts, setPermAlerts] = useState(true);
  const [permClinical, setPermClinical] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Fetch pending requests for dependents
  const fetchPendingRequests = useCallback(async () => {
    if (activeTab !== "dependent") return;
    setLoadingRequests(true);
    try {
      const requests = await caregiverApi.listPendingLinks();
      setPendingRequests(requests);
    } catch (_) {
      // ignore
    } finally {
      setLoadingRequests(false);
    }
  }, [activeTab]);

  useEffect(() => {
    fetchPendingRequests();
  }, [fetchPendingRequests]);

  // Token Countdown Timer
  useEffect(() => {
    if (!token || timeLeft <= 0) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setToken(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [token, timeLeft]);

  const handleGenerateToken = async () => {
    setLoadingToken(true);
    try {
      const res = await caregiverApi.generateToken();
      setToken(res);
      // Calc remaining seconds
      const expiry = new Date(res.expiresAtUtc).getTime();
      const diff = Math.max(0, Math.floor((expiry - Date.now()) / 1000));
      setTimeLeft(diff);
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to generate token.");
    } finally {
      setLoadingToken(false);
    }
  };

  const handleLinkAction = async (linkId: string, action: "approve" | "decline") => {
    try {
      if (action === "approve") {
        await caregiverApi.approveLinkage(linkId);
        Alert.alert("Success", "Caregiver linkage approved!");
      } else {
        await caregiverApi.declineLinkage(linkId);
        Alert.alert("Declined", "Caregiver linkage request declined.");
      }
      fetchPendingRequests();
    } catch (err: any) {
      Alert.alert("Error", err.message || "Action failed.");
    }
  };

  const handleSubmitRequest = async () => {
    if (!inputToken || inputToken.length !== 6) {
      Alert.alert("Invalid Code", "Please enter a valid 6-digit code.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await caregiverApi.requestLinkage(inputToken, {
        viewMedications: permMeds,
        viewHydration: permHydration,
        receiveMissAlerts: permAlerts,
        viewClinicalNotes: permClinical,
      });
      Alert.alert(
        "Request Sent",
        `Requested linkage with ${res.dependentName}. Linkage status is currently: ${res.status}. Please wait for approval on their device.`
      );
      setInputToken("");
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to submit request.");
    } finally {
      setSubmitting(false);
    }
  };

  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const s = secs % 60;
    return `${mins}:${s.toString().padStart(2, "0")}`;
  };

  return (
    <View style={styles.container}>
      {/* Tabs */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "dependent" && styles.tabButtonActive]}
          onPress={() => setActiveTab("dependent")}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, activeTab === "dependent" && styles.tabTextActive]}>
            👴 Senior / Dependent
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabButton, activeTab === "caregiver" && styles.tabButtonActive]}
          onPress={() => setActiveTab("caregiver")}
          activeOpacity={0.8}
        >
          <Text style={[styles.tabText, activeTab === "caregiver" && styles.tabTextActive]}>
            🩺 Caregiver / Helper
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        {activeTab === "dependent" ? (
          <View>
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Connect with a Helper</Text>
              <Text style={styles.infoDesc}>
                Generate a temporary security code on this device. Give this code to your caregiver so they can request connection to your health logs.
              </Text>
            </View>

            {/* Code Generation Section */}
            <View style={styles.glassCard}>
              {token ? (
                <View style={{ alignItems: "center" }}>
                  <Text style={styles.tokenLabel}>SHARE THIS 6-DIGIT CODE</Text>
                  <Text style={styles.tokenText}>{token.token}</Text>
                  <Text style={styles.timerText}>
                    Expires in: <Text style={{ color: Colors.warning, fontWeight: FontWeight.semibold }}>{formatTime(timeLeft)}</Text>
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.generateBtn}
                  onPress={handleGenerateToken}
                  disabled={loadingToken}
                  activeOpacity={0.8}
                >
                  {loadingToken ? (
                    <ActivityIndicator color={Colors.white} />
                  ) : (
                    <Text style={styles.generateBtnText}>Generate Helper Code 🔑</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>

            {/* Pending Requests Section */}
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>📥 Pending Connection Requests</Text>
              <TouchableOpacity onPress={fetchPendingRequests} style={styles.refreshBtn}>
                <Text style={styles.refreshBtnText}>🔄 Refresh</Text>
              </TouchableOpacity>
            </View>

            {loadingRequests && <ActivityIndicator color={Colors.accent} style={{ margin: Spacing.md }} />}

            {!loadingRequests && pendingRequests.length === 0 && (
              <View style={styles.emptyRequests}>
                <Text style={styles.emptyText}>No pending helper requests.</Text>
              </View>
            )}

            {!loadingRequests &&
              pendingRequests.map((req) => (
                <View key={req.id} style={styles.requestCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.caregiverName}>{req.caregiverName}</Text>
                    <Text style={styles.permissionsText}>
                      wants to view:
                      {req.permissions.viewMedications ? " 💊 Medications" : ""}
                      {req.permissions.viewHydration ? " 💧 Hydration" : ""}
                    </Text>
                    <Text style={[styles.permissionsText, { fontSize: FontSize.xs, marginTop: 2 }]}>
                      Receive Miss Alerts: {req.permissions.receiveMissAlerts ? "✅ Yes" : "❌ No"}
                    </Text>
                  </View>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.declineBtn]}
                      onPress={() => handleLinkAction(req.id, "decline")}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.declineText}>Decline</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.approveBtn]}
                      onPress={() => handleLinkAction(req.id, "approve")}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.approveText}>Approve</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
          </View>
        ) : (
          <View>
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Link to a Dependent</Text>
              <Text style={styles.infoDesc}>
                Enter the active 6-digit code shown on the dependent's device to request access, then configure your data privileges.
              </Text>
            </View>

            {/* Caregiver form */}
            <View style={styles.glassCard}>
              <Text style={styles.label}>ENTER 6-DIGIT CODE</Text>
              <TextInput
                style={styles.input}
                placeholder="e.g. 123456"
                placeholderTextColor={Colors.textMuted}
                keyboardType="number-pad"
                maxLength={6}
                value={inputToken}
                onChangeText={setInputToken}
              />

              <Text style={[styles.label, { marginTop: Spacing.base, marginBottom: Spacing.sm }]}>
                REQUESTED PERMISSIONS
              </Text>

              {/* Permission Switchers */}
              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>💊 View Medication logs</Text>
                  <Text style={styles.switchDesc}>Track active stocks and confirmation logs</Text>
                </View>
                <Switch
                  value={permMeds}
                  onValueChange={setPermMeds}
                  trackColor={{ false: Colors.border, true: Colors.accent }}
                  thumbColor={Colors.white}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>💧 View Hydration details</Text>
                  <Text style={styles.switchDesc}>Monitor total fluids logged vs goal targets</Text>
                </View>
                <Switch
                  value={permHydration}
                  onValueChange={setPermHydration}
                  trackColor={{ false: Colors.border, true: Colors.accent }}
                  thumbColor={Colors.white}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>🚨 Receive Missed Dose Alerts</Text>
                  <Text style={styles.switchDesc}>Get push, SMS & WhatsApp on miss events</Text>
                </View>
                <Switch
                  value={permAlerts}
                  onValueChange={setPermAlerts}
                  trackColor={{ false: Colors.border, true: Colors.accent }}
                  thumbColor={Colors.white}
                />
              </View>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>🔒 View Sensitive Clinical Notes</Text>
                  <Text style={styles.switchDesc}>See direct medical instructions (unmasked)</Text>
                </View>
                <Switch
                  value={permClinical}
                  onValueChange={setPermClinical}
                  trackColor={{ false: Colors.border, true: Colors.accent }}
                  thumbColor={Colors.white}
                />
              </View>

              <TouchableOpacity
                style={styles.submitBtn}
                onPress={handleSubmitRequest}
                disabled={submitting}
                activeOpacity={0.8}
              >
                {submitting ? (
                  <ActivityIndicator color={Colors.white} />
                ) : (
                  <Text style={styles.submitBtnText}>Submit Connection Request 🚀</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bg,
  },
  tabBar: {
    flexDirection: "row",
    backgroundColor: Colors.bgCard,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    padding: Spacing.sm,
  },
  tabButton: {
    flex: 1,
    paddingVertical: 12,
    alignItems: "center",
    borderRadius: Radius.sm,
  },
  tabButtonActive: {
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
  scroll: {
    padding: Spacing.base,
    paddingBottom: Spacing.xxxl,
  },
  infoCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.md,
    padding: Spacing.base,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    marginBottom: Spacing.base,
  },
  infoTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
    marginBottom: Spacing.xs,
  },
  infoDesc: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    lineHeight: 20,
  },
  glassCard: {
    backgroundColor: Colors.bgElevated,
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadow.md,
    marginBottom: Spacing.xl,
  },
  generateBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.md,
    paddingVertical: Spacing.base,
    alignItems: "center",
  },
  generateBtnText: {
    color: Colors.white,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
  tokenLabel: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    letterSpacing: 1.2,
    marginBottom: Spacing.xs,
  },
  tokenText: {
    color: Colors.teal,
    fontSize: 48,
    fontWeight: FontWeight.extrabold,
    letterSpacing: 4,
    marginVertical: Spacing.sm,
  },
  timerText: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
    marginTop: Spacing.sm,
  },
  sectionTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
  },
  refreshBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  refreshBtnText: {
    color: Colors.info,
    fontSize: FontSize.sm,
  },
  emptyRequests: {
    backgroundColor: Colors.bgCard,
    paddingVertical: Spacing.xl,
    borderRadius: Radius.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: FontSize.base,
  },
  requestCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    marginBottom: Spacing.base,
    flexDirection: "row",
    alignItems: "center",
  },
  caregiverName: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
    marginBottom: 4,
  },
  permissionsText: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
  },
  actionRow: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  actionBtn: {
    paddingVertical: 10,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
  },
  declineBtn: {
    backgroundColor: Colors.dangerLight,
  },
  approveBtn: {
    backgroundColor: Colors.successLight,
  },
  declineText: {
    color: Colors.danger,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  approveText: {
    color: Colors.success,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  label: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    letterSpacing: 0.8,
    marginBottom: Spacing.sm,
  },
  input: {
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.textPrimary,
    fontSize: 20,
    fontWeight: FontWeight.semibold,
    padding: Spacing.md,
    textAlign: "center",
    letterSpacing: 2,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: Spacing.base,
    marginBottom: Spacing.base,
  },
  switchLabel: {
    color: Colors.textPrimary,
    fontSize: FontSize.base,
    fontWeight: FontWeight.semibold,
  },
  switchDesc: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
    marginTop: 2,
  },
  submitBtn: {
    backgroundColor: Colors.teal,
    borderRadius: Radius.md,
    paddingVertical: Spacing.base,
    alignItems: "center",
    marginTop: Spacing.sm,
  },
  submitBtnText: {
    color: Colors.bg,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
});
