import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Alert,
} from "react-native";
import {
  collection,
  getDocs,
  query,
  where,
  updateDoc,
  doc,
} from "firebase/firestore";
import { firebaseAuth, db } from "@/firebase/firebaseClient";
import CardContainer from "@/components/general/CardContainer";
import { archiveReportApi } from "@/lib/api";
import AsyncStorage from "@react-native-async-storage/async-storage";

type Report = {
  id: string;
  submittedBy: string;
  submittedAt: string;
  status: string;
  type: "manual" | "emergency";
};

export default function SummaryOfReportScreen() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const user = firebaseAuth.currentUser;
        if (!user || !user.email) {
          setError("User not authenticated. Please log in.");
          setLoading(false);
          return;
        }

        const contactNumber = await AsyncStorage.getItem("contactNumber");
        if (!contactNumber) {
          setError("No contact number found for police.");
          setLoading(false);
          return;
        }

        // Fetch manual reports
        const manualQuery = query(
          collection(db, "reports"),
          where("toEmail", "==", user.email),
          where("archived", "==", false)
        );
        const manualSnapshot = await getDocs(manualQuery);

        const manualReports: Report[] = manualSnapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          const submittedAt =
            data.timestamp?.toDate?.() instanceof Date
              ? data.timestamp.toDate().toLocaleString()
              : "Unknown Date";

          return {
            id: docSnap.id,
            submittedBy: data.owner || "Unknown",
            submittedAt,
            status: data.status || "unread",
            type: "manual",
          };
        });

        // Fetch emergency reports
        const emergencyQuery = query(
          collection(db, "auto_reports"),
          where("contact_number", "==", contactNumber)
        );
        const emergencySnapshot = await getDocs(emergencyQuery);

        const emergencyReports: Report[] = emergencySnapshot.docs.map(
          (docSnap) => {
            const data = docSnap.data();
            const submittedAt =
              data.timestamp?.toDate?.() instanceof Date
                ? data.timestamp.toDate().toLocaleString()
                : "Unknown Date";

            return {
              id: docSnap.id,
              submittedBy: "MotoGuard Device",
              submittedAt,
              status: data.status || "emergency",
              type: "emergency",
            };
          }
        );

        setReports([...emergencyReports, ...manualReports]);
      } catch (err) {
        console.error(err);
        setError("Failed to load reports");
      } finally {
        setLoading(false);
      }
    };

    fetchReports();
  }, []);

  const handleUpdateStatus = async (
    id: string,
    newStatus: string,
    type: "manual" | "emergency"
  ) => {
    try {
      const collectionName = type === "manual" ? "reports" : "auto_reports";
      await updateDoc(doc(db, collectionName, id), { status: newStatus });

      setReports((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status: newStatus } : r))
      );
      setOpenDropdown(null);
    } catch (err) {
      console.error("Error updating status:", err);
      Alert.alert("Error", "Failed to update report status.");
    }
  };

  const handleArchiveReport = async (
    id: string,
    type: "manual" | "emergency"
  ) => {
    try {
      if (type === "manual") {
        // Use your existing API for manual reports
        await archiveReportApi(id);
      } else {
        // Directly mark emergency reports as archived
        await updateDoc(doc(db, "auto_reports", id), { archived: true });
      }

      setReports((prev) => prev.filter((r) => r.id !== id));
      Alert.alert("Success", "Report moved to archive.");
    } catch (err) {
      console.error("Error archiving report:", err);
      Alert.alert("Error", "Failed to archive report.");
    }
  };

  if (loading) {
    return (
      <View className="flex-1 justify-center items-center bg-white">
        <ActivityIndicator size="large" color="#000" />
      </View>
    );
  }

  if (error) {
    return (
      <View className="flex-1 justify-center items-center bg-white p-4">
        <Text className="text-red-600 text-center">{error}</Text>
      </View>
    );
  }

  if (reports.length === 0) {
    return (
      <View className="flex-1 justify-center items-center bg-white p-4">
        <Text className="text-gray-600">No reports available.</Text>
      </View>
    );
  }

  return (
    <View className="flex-1 bg-white">
      <ScrollView>
        {reports.map((report) => {
          const isOpen = openDropdown === report.id;

          return (
            <CardContainer key={report.id} className="mb-4">
              <Text className="text-sm text-black mb-1">
                Report ID: #{report.id}
              </Text>
              <Text className="text-sm text-black mb-1">
                Submitted By: {report.submittedBy}
              </Text>
              <Text className="text-sm text-black mb-1">
                Date/Time Submitted: {report.submittedAt}
              </Text>

              <View className="flex-row justify-between items-start mt-2">
                <View>
                  <View className="flex-row items-center">
                    <Text className="text-sm italic text-gray-600 mr-2">
                      Status:
                    </Text>

                    <Pressable
                      onPress={() => setOpenDropdown(isOpen ? null : report.id)}
                      className="flex-row items-center"
                    >
                      <View
                        className={`w-3 h-3 rounded-full mr-2 ${
                          report.status === "emergency"
                            ? "bg-red-600"
                            : report.status === "on progress"
                            ? "bg-yellow-500"
                            : report.status === "resolved"
                            ? "bg-green-500"
                            : "bg-gray-400"
                        }`}
                      />
                      <Text className="italic font-semibold text-black mr-1">
                        {report.status === "emergency"
                          ? "Emergency"
                          : report.status}
                      </Text>
                      <Text className="text-black">▼</Text>
                    </Pressable>
                  </View>

                  {isOpen && (
                    <View className="mt-2 bg-white p-3 rounded-xl shadow-md border w-40">
                      {(report.type === "manual" ||
                        report.type === "emergency") && (
                        <>
                          {report.status !== "on progress" && (
                            <Pressable
                              onPress={() =>
                                handleUpdateStatus(
                                  report.id,
                                  "on progress",
                                  report.type
                                )
                              }
                              className="flex-row items-center mb-3"
                            >
                              <View className="w-3 h-3 rounded-full bg-yellow-500 mr-2" />
                              <Text className="text-black">On Progress</Text>
                            </Pressable>
                          )}

                          {report.status !== "resolved" && (
                            <Pressable
                              onPress={() =>
                                handleUpdateStatus(
                                  report.id,
                                  "resolved",
                                  report.type
                                )
                              }
                              className="flex-row items-center"
                            >
                              <View className="w-3 h-3 rounded-full bg-green-500 mr-2" />
                              <Text className="text-black">Resolved</Text>
                            </Pressable>
                          )}
                        </>
                      )}
                    </View>
                  )}
                </View>

                {report.status === "resolved" && (
                  <Pressable
                    onPress={() => handleArchiveReport(report.id, report.type)}
                  >
                    <Text className="text-sm font-semibold text-black">
                      Move to archive
                    </Text>
                  </Pressable>
                )}
              </View>
            </CardContainer>
          );
        })}
      </ScrollView>
    </View>
  );
}
