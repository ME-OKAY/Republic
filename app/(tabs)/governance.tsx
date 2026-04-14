import LegislatureTab from '@/components/governance/LegislatureTab';
import ExecutiveTab from '@/components/governance/ExecutiveTab';
import JudiciaryTab from '@/components/governance/JudiciaryTab';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, KeyboardAvoidingView, Platform } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { useAuth } from '@/contexts/AuthContext';
import { useRouter } from 'expo-router';
import { HeaderCard } from '@/components/ui/HeaderCard';

type GovernanceBranch = 'LEGISLATURE' | 'JUDICIARY' | 'EXECUTIVE';

export default function GovernanceScreen() {
  const { theme } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [activeBranch, setActiveBranch] = useState<GovernanceBranch>('LEGISLATURE');

  return (
    <View style={[styles.container, { backgroundColor: theme.background, paddingTop: insets.top }]}>
      <HeaderCard 
         icon="bank" 
         title="COMMUNITY" 
         subtitle="Participate in Republic Governance" 
      />

      <KeyboardAvoidingView 
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        {/* Branch Switcher */}
        <View style={[styles.branchSwitcher, { backgroundColor: theme.card, borderColor: theme.border }]}>
            <TouchableOpacity 
                onPress={() => setActiveBranch('LEGISLATURE')}
                style={[styles.branchTab, activeBranch === 'LEGISLATURE' && { backgroundColor: theme.primary }]}>
                <MaterialCommunityIcons name="fountain-pen-tip" size={20} color={activeBranch === 'LEGISLATURE' ? theme.primaryText : theme.textMuted} />
                <Text style={[styles.branchTabText, { color: activeBranch === 'LEGISLATURE' ? theme.primaryText : theme.textMuted }]}>LEGISLATURE</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                onPress={() => setActiveBranch('JUDICIARY')}
                style={[styles.branchTab, activeBranch === 'JUDICIARY' && { backgroundColor: theme.primary }]}>
                <MaterialCommunityIcons name="gavel" size={20} color={activeBranch === 'JUDICIARY' ? theme.primaryText : theme.textMuted} />
                <Text style={[styles.branchTabText, { color: activeBranch === 'JUDICIARY' ? theme.primaryText : theme.textMuted }]}>JUDICIARY</Text>
            </TouchableOpacity>
            <TouchableOpacity 
                onPress={() => setActiveBranch('EXECUTIVE')}
                style={[styles.branchTab, activeBranch === 'EXECUTIVE' && { backgroundColor: theme.primary }]}>
                <MaterialCommunityIcons name="clipboard-check-outline" size={20} color={activeBranch === 'EXECUTIVE' ? theme.primaryText : theme.textMuted} />
                <Text style={[styles.branchTabText, { color: activeBranch === 'EXECUTIVE' ? theme.primaryText : theme.textMuted }]}>EXECUTIVE</Text>
            </TouchableOpacity>
        </View>

        <View style={styles.content}>
            <LegislatureTab isVisible={activeBranch === 'LEGISLATURE'} />
            <JudiciaryTab isVisible={activeBranch === 'JUDICIARY'} />
            <ExecutiveTab isVisible={activeBranch === 'EXECUTIVE'} />
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}



const styles = StyleSheet.create({
  container: { flex: 1 },
  branchSwitcher: { flexDirection: 'row', borderRadius: 20, padding: 4, borderWidth: 1, marginHorizontal: 20, marginBottom: 5 },
  branchTab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 16 },
  branchTabText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  content: { flex: 1, paddingHorizontal: 20 },
});
