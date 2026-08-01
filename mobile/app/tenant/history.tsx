import { View, Text, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { api, type MyTenancy, type Statement } from "../../src/lib/api";
import { StatementView } from "../../src/components/Statement";
import { Loading, ErrorState, Empty, pullToRefresh } from "../../src/components/ui";
import { s } from "../../src/theme";

export default function TenantHistory() {
  const mine = useQuery({
    queryKey: ["my-tenancies"],
    queryFn: () => api.get<MyTenancy[]>("/me/tenancies"),
  });
  const tenancyId = mine.data?.[0]?.tenancy.id;

  const statement = useQuery({
    queryKey: ["statement", tenancyId],
    queryFn: () => api.get<Statement>(`/tenants/${tenancyId}/statement`),
    enabled: !!tenancyId,
  });

  return (
    <SafeAreaView style={s.screen} edges={["top"]}>
      <View style={s.ab}>
        <View style={{ flex: 1 }}>
          <Text style={s.abTitle}>History</Text>
          <Text style={s.abSub}>What you were billed and what you paid</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={s.scroll}
        refreshControl={pullToRefresh(mine, statement)}
      >
        {(mine.isLoading || statement.isLoading) && <Loading />}
        {mine.error && <ErrorState message={(mine.error as Error).message} onRetry={() => void mine.refetch()} />}
        {statement.error && (
          <ErrorState message={(statement.error as Error).message} onRetry={() => void statement.refetch()} />
        )}

        {mine.data && mine.data.length === 0 && (
          <Empty icon="hist" title="No tenancy yet" body="Your rent history will appear here once you're added to a unit." />
        )}

        {statement.data && <StatementView data={statement.data} />}
      </ScrollView>
    </SafeAreaView>
  );
}
