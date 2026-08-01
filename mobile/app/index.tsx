import { Redirect } from "expo-router";

// Entry point. The root layout's navigator handles the real redirect once
// auth state resolves; this just avoids a blank route at "/".
export default function Index() {
  return <Redirect href="/(auth)/login" />;
}
