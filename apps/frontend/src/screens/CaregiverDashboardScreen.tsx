import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Colors, Spacing, FontSize, FontWeight, Radius, Shadow } from "../theme";
import { caregiverApi } from "../api/client";
import type { DependentSummary, TimelineItem, DependentEmergency, WeeklySummary } from "../api/client";

export function CaregiverDashboardScreen() {
  const navigation = useNavigation<any>();
  const [dependents, setDependents] = useState<DependentSummary[]>([]);
  const [selectedDepId, setSelectedDepId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [emergencies, setEmergencies] = useState<DependentEmergency[]>([]);
  const [weeklyReports, setWeeklyReports] = useState<WeeklySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchDashboardData = useCallback(async () => {
    try {
      const [depList, activeEmergencies] = await Promise.all([
        caregiverApi.listDependents().catch(() => []),
        caregiverApi.listEmergencies().catch(() => []),
      ]);

      setDependents(depList);
      setEmergencies(activeEmergencies);

      if (depList.length > 0 && !selectedDepId) {
        setSelectedDepId(depList[0].dependentId);
      }
    } catch (_) {
      // Keep existing
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedDepId]);

  const fetchDependentDetails = useCallback(async (depId: string) => {
    setLoadingTimeline(true);
    try {
      const [timelineRes, reportsRes] = await Promise.all([
        caregiverApi.getTimeline(depId).catch(() => ({ timeline: [] })),
        caregiverApi.getWeeklyReports(depId).catch(() => []),
      ]);
      setTimeline(timelineRes.timeline);
      setWeeklyReports(reportsRes);
    } catch (_) {
      // keep
    } finally {
      setLoadingTimeline(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      setLoading(true);
      fetchDashboardData();
    }, [fetchDashboardData])
  );

  useEffect(() => {
    if (selectedDepId) {
      fetchDependentDetails(selectedDepId);
    }
  }, [selectedDepId, fetchDependentDetails]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
    if (selectedDepId) {
      fetchDependentDetails(selectedDepId);
    }
  };

  const handleResolveEmergency = async (emId: string) => {
    setActionLoading(true);
    try {
      await caregiverApi.resolveEmergency(emId);
      Alert.alert("Success", "Emergency resolved and acknowledged.");
      fetchDashboardData();
    } catch (err: any) {
      Alert.alert("Error", err.message || "Failed to resolve emergency.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleTriggerCompilation = async () => {
    setActionLoading(true);
    try {
      // Simulate weekly compilation relative to current time
      const res = await caregiverApi.compileWeekly();
      Alert.alert("Weekly Compiler Triggered", `Successfully compiled weekly compliance metrics for ${res.compiledCount} links!`);
      if (selectedDepId) {
        fetchDependentDetails(selectedDepId);
      }
    } catch (err: any) {
      Alert.alert("Error", err.message || "Compilation trigger failed.");
    } finally {
      setActionLoading(false);
    }
  };

  const getAdherenceColor = (rate: number | null) => {
    if (rate === null) return Colors.textMuted;
    if (rate >= 80) return Colors.success;
    if (rate >= 50) return Colors.warning;
    return Colors.danger;
  };

  const getAdherenceBg = (rate: number | null) => {
    if (rate === null) return Colors.bgCard;
    if (rate >= 80) return Colors.successLight;
    if (rate >= 50) return Colors.warningLight;
    return Colors.dangerLight;
  };

  const getPositiveReinforcement = (report: WeeklySummary, name: string) => {
    const medRate = report.medicationsSummary?.rate ?? 0;
    const daysMet = report.hydrationSummary?.targetDaysMet ?? 0;
    return `${name} completed ${medRate}% of medications and hit hydration targets ${daysMet}/7 days! 🎉`;
  };

  const selectedDep = dependents.find((d) => d.dependentId === selectedDepId);

  return (
    <View style={styles.container}>
      {/* Active Emergencies Banner Section */}
      {emergencies.map((em) => (
        <View key={em.emergencyId} style={styles.emergencyBanner}>
          <View style={{ flex: 1, marginRight: Spacing.sm }}>
            <Text style={styles.emergencyTitle}>🚨 CRITICAL ESCALATION</Text>
            <Text style={styles.emergencyDesc}>
              {em.dependentName} missed two consecutive doses of critical medication:{" "}
              <Text style={{ fontWeight: FontWeight.bold }}>{em.medicationName}</Text>.
            </Text>
            <Text style={styles.emergencyTime}>
              Missed times: {em.missedDoseTimes.map((t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })).join(", ")}
            </Text>
          </View>
          <View style={styles.emergencyActions}>
            <TouchableOpacity
              style={styles.callButton}
              onPress={() => Alert.alert("Simulating Phone Call", `Calling dependent's device...`)}
              activeOpacity={0.8}
            >
              <Text style={styles.callButtonText}>📞 Call Now</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.resolveButton}
              onPress={() => handleResolveEmergency(em.emergencyId)}
              disabled={actionLoading}
              activeOpacity={0.8}
            >
              <Text style={styles.resolveButtonText}>Acknowledge</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.accent} />}
      >
        {/* Dependents list */}
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: Spacing.md }}>
          <Text style={[styles.sectionHeader, { marginVertical: 0 }]}>👪 LINKED DEPENDENTS</Text>
          <TouchableOpacity onPress={() => navigation.navigate("LinkageSetup")} activeOpacity={0.8}>
            <Text style={{ color: Colors.info, fontSize: FontSize.sm, fontWeight: FontWeight.bold }}>🔑 Setup Link</Text>
          </TouchableOpacity>
        </View>
        {loading && <ActivityIndicator color={Colors.accent} />}

        {!loading && dependents.length === 0 && (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No linked dependents found.</Text>
            <Text style={[styles.emptyText, { fontSize: FontSize.sm, marginTop: 4, color: Colors.textSecondary }]}>
              Go to Linkage Setup to add a dependent helper link.
            </Text>
            <TouchableOpacity
              style={{ marginTop: Spacing.base, backgroundColor: Colors.accent, paddingVertical: 10, paddingHorizontal: Spacing.md, borderRadius: Radius.sm }}
              onPress={() => navigation.navigate("LinkageSetup")}
              activeOpacity={0.8}
            >
              <Text style={{ color: Colors.white, fontWeight: FontWeight.bold }}>Setup Linkage 🔑</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.depGrid}>
          {dependents.map((dep) => {
            const isSelected = dep.dependentId === selectedDepId;
            const rateColor = getAdherenceColor(dep.medicationAdherenceRate);
            const rateBg = getAdherenceBg(dep.medicationAdherenceRate);

            return (
              <TouchableOpacity
                key={dep.dependentId}
                style={[styles.depCard, isSelected && styles.depCardSelected]}
                onPress={() => setSelectedDepId(dep.dependentId)}
                activeOpacity={0.8}
              >
                <View style={styles.depCardHeader}>
                  <Text style={styles.depName}>{dep.name}</Text>
                  {dep.hasActiveEmergencies && <Text style={styles.emergencyTag}>🚨 Urgent</Text>}
                </View>

                {dep.medicationAdherenceRate !== null && (
                  <View style={[styles.metricRow, { backgroundColor: rateBg }]}>
                    <Text style={styles.metricLabel}>💊 7-Day Pill Compliance:</Text>
                    <Text style={[styles.metricValue, { color: rateColor }]}>{dep.medicationAdherenceRate}%</Text>
                  </View>
                )}

                {dep.hydrationProgressMl !== null && (
                  <View style={styles.metricRow}>
                    <Text style={styles.metricLabel}>💧 Today's Water Intake:</Text>
                    <Text style={[styles.metricValue, { color: Colors.teal }]}>
                      {dep.hydrationProgressMl} / {dep.hydrationTargetMl} ml
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {selectedDepId && selectedDep && (
          <View style={{ marginTop: Spacing.lg }}>
            {/* Timeline */}
            <Text style={styles.sectionHeader}>⏰ CHRONOLOGICAL ACTIVITY TIMELINE</Text>

            {loadingTimeline ? (
              <ActivityIndicator color={Colors.accent} />
            ) : timeline.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>No activity logs recorded for this week.</Text>
              </View>
            ) : (
              <View style={styles.timelineContainer}>
                {timeline.map((item, index) => {
                  const isMed = item.type === "MEDICATION";
                  let statusColor: string = Colors.textPrimary;
                  if (item.action === "TAKEN") statusColor = Colors.success;
                  else if (item.action === "MISSED") statusColor = Colors.danger;
                  else if (item.action === "SKIPPED") statusColor = Colors.warning;

                  return (
                    <View key={item.eventId || index} style={styles.timelineItem}>
                      <View style={styles.timelineIconContainer}>
                        <Text style={styles.timelineIcon}>{isMed ? "💊" : "💧"}</Text>
                        {index < timeline.length - 1 && <View style={styles.timelineLine} />}
                      </View>

                      <View style={styles.timelineContent}>
                        <View style={styles.timelineHeaderRow}>
                          <Text style={styles.timelineTitle}>{item.title}</Text>
                          <Text style={styles.timelineTime}>
                            {new Date(item.timestamp).toLocaleDateString([], { month: "short", day: "numeric" })}{" "}
                            {new Date(item.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                          </Text>
                        </View>

                        {isMed ? (
                          <View>
                            <Text style={styles.timelineDesc}>
                              Action:{" "}
                              <Text style={{ color: statusColor, fontWeight: FontWeight.semibold }}>
                                {item.action}
                              </Text>
                            </Text>
                            {item.instructions && (
                              <Text style={styles.instructionsText}>📝 Notes: {item.instructions}</Text>
                            )}
                          </View>
                        ) : (
                          <Text style={styles.timelineDesc}>Logged Fluid Intake: {item.amountMl} ml</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Weekly summaries */}
            <View style={styles.weeklyHeaderRow}>
              <Text style={styles.sectionHeader}>📊 HISTORIC WEEKLY COMPLIANCE</Text>
              <TouchableOpacity
                style={styles.cronBtn}
                onPress={handleTriggerCompilation}
                disabled={actionLoading}
                activeOpacity={0.8}
              >
                <Text style={styles.cronBtnText}>⚡ Cron Compile</Text>
              </TouchableOpacity>
            </View>

            {loadingTimeline ? (
              <ActivityIndicator color={Colors.accent} />
            ) : weeklyReports.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>No weekly summaries compiled yet.</Text>
                <Text style={[styles.emptyText, { fontSize: FontSize.xs, color: Colors.textMuted, marginTop: 4 }]}>
                  Press Cron Compile to simulate Sunday compilation.
                </Text>
              </View>
            ) : (
              <View>
                {/* positive reinforcement highlight */}
                <View style={styles.reinforcementCard}>
                  <Text style={styles.reinforcementText}>
                    {getPositiveReinforcement(weeklyReports[0], selectedDep.name)}
                  </Text>
                </View>

                {/* historical grids */}
                {weeklyReports.map((report) => (
                  <View key={report.summaryId} style={styles.reportCard}>
                    <Text style={styles.reportWeek}>
                      🗓️ Week: {report.weekStartDate} to {report.weekEndDate}
                    </Text>

                    <View style={styles.reportRow}>
                      <View style={styles.reportCol}>
                        <Text style={styles.reportColLabel}>💊 Medication Score</Text>
                        <Text
                          style={[
                            styles.reportColVal,
                            { color: getAdherenceColor(report.medicationsSummary?.rate ?? null) },
                          ]}
                        >
                          {report.medicationsSummary ? `${report.medicationsSummary.rate}%` : "N/A"}
                        </Text>
                        <Text style={styles.reportColDesc}>
                          {report.medicationsSummary
                            ? `${report.medicationsSummary.takenCount}/${report.medicationsSummary.dueCount} taken`
                            : ""}
                        </Text>
                      </View>

                      <View style={[styles.reportCol, styles.reportColDivider]}>
                        <Text style={styles.reportColLabel}>💧 Hydration Met</Text>
                        <Text
                          style={[
                            styles.reportColVal,
                            { color: (report.hydrationSummary?.rate ?? 0) >= 80 ? Colors.teal : Colors.warning },
                          ]}
                        >
                          {report.hydrationSummary ? `${report.hydrationSummary.targetDaysMet}/7 Days` : "N/A"}
                        </Text>
                        <Text style={styles.reportColDesc}>
                          {report.hydrationSummary
                            ? `${(report.hydrationSummary.totalVolumeMl / 1000).toFixed(1)} Liters consumed`
                            : ""}
                        </Text>
                      </View>
                    </View>
                  </View>
                ))}
              </View>
            )}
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
  emergencyBanner: {
    backgroundColor: Colors.danger,
    padding: Spacing.md,
    flexDirection: "row",
    alignItems: "center",
    ...Shadow.lg,
  },
  emergencyTitle: {
    color: Colors.white,
    fontWeight: FontWeight.extrabold,
    fontSize: FontSize.base,
    letterSpacing: 1.2,
    marginBottom: 2,
  },
  emergencyDesc: {
    color: Colors.white,
    fontSize: FontSize.sm,
    lineHeight: 18,
  },
  emergencyTime: {
    color: "rgba(255, 255, 255, 0.7)",
    fontSize: FontSize.xs,
    marginTop: 4,
  },
  emergencyActions: {
    gap: Spacing.xs,
  },
  callButton: {
    backgroundColor: Colors.teal,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    alignItems: "center",
  },
  callButtonText: {
    color: Colors.bg,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
  },
  resolveButton: {
    backgroundColor: Colors.bgElevated,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.sm,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.border,
  },
  resolveButtonText: {
    color: Colors.textPrimary,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.medium,
  },
  scroll: {
    padding: Spacing.base,
    paddingBottom: Spacing.xxxl,
  },
  sectionHeader: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
    marginVertical: Spacing.md,
    letterSpacing: 0.8,
  },
  depGrid: {
    gap: Spacing.base,
  },
  depCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    ...Shadow.sm,
  },
  depCardSelected: {
    borderColor: Colors.accent,
    borderWidth: 2,
  },
  depCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.sm,
  },
  depName: {
    color: Colors.textPrimary,
    fontSize: FontSize.md,
    fontWeight: FontWeight.bold,
  },
  emergencyTag: {
    backgroundColor: Colors.dangerLight,
    color: Colors.danger,
    fontSize: FontSize.xs,
    fontWeight: FontWeight.bold,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.sm,
  },
  metricRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    marginTop: Spacing.xs,
  },
  metricLabel: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
  },
  metricValue: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
  },
  emptyCard: {
    backgroundColor: Colors.bgCard,
    padding: Spacing.xl,
    borderRadius: Radius.md,
    alignItems: "center",
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  emptyText: {
    color: Colors.textMuted,
    fontSize: FontSize.base,
    textAlign: "center",
  },
  timelineContainer: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
  },
  timelineItem: {
    flexDirection: "row",
    marginBottom: Spacing.base,
  },
  timelineIconContainer: {
    alignItems: "center",
    marginRight: Spacing.base,
    width: 32,
  },
  timelineIcon: {
    fontSize: 22,
    zIndex: 2,
  },
  timelineLine: {
    width: 2,
    flex: 1,
    backgroundColor: Colors.border,
    marginVertical: 4,
  },
  timelineContent: {
    flex: 1,
    backgroundColor: Colors.bgElevated,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: Spacing.md,
  },
  timelineHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 4,
  },
  timelineTitle: {
    color: Colors.textPrimary,
    fontSize: FontSize.base,
    fontWeight: FontWeight.bold,
    flex: 1,
    marginRight: Spacing.xs,
  },
  timelineTime: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
  },
  timelineDesc: {
    color: Colors.textSecondary,
    fontSize: FontSize.sm,
  },
  instructionsText: {
    color: Colors.warning,
    fontSize: FontSize.xs,
    marginTop: 4,
    fontStyle: "italic",
  },
  weeklyHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cronBtn: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  cronBtnText: {
    color: Colors.teal,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
  },
  reinforcementCard: {
    backgroundColor: Colors.tealLight,
    borderColor: Colors.teal,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.base,
    marginBottom: Spacing.base,
  },
  reinforcementText: {
    color: Colors.teal,
    fontSize: FontSize.base,
    fontWeight: FontWeight.medium,
    lineHeight: 22,
  },
  reportCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.base,
    marginBottom: Spacing.base,
  },
  reportWeek: {
    color: Colors.textPrimary,
    fontSize: FontSize.sm,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    paddingBottom: 6,
  },
  reportRow: {
    flexDirection: "row",
  },
  reportCol: {
    flex: 1,
    alignItems: "center",
  },
  reportColDivider: {
    borderLeftWidth: 1,
    borderLeftColor: Colors.borderSubtle,
  },
  reportColLabel: {
    color: Colors.textSecondary,
    fontSize: FontSize.xs,
    marginBottom: 4,
  },
  reportColVal: {
    fontSize: FontSize.xl,
    fontWeight: FontWeight.extrabold,
    marginVertical: 2,
  },
  reportColDesc: {
    color: Colors.textMuted,
    fontSize: FontSize.xs,
  },
});
