import { Stack } from 'expo-router';

export default function GovernanceLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="constitution" />
      <Stack.Screen name="case/[id]" />
      <Stack.Screen name="case/new" />
      <Stack.Screen name="proposal/[id]" />
      <Stack.Screen name="proposal/new" />
      <Stack.Screen name="project/[id]" />
      <Stack.Screen name="project/new" />
    </Stack>
  );
}
