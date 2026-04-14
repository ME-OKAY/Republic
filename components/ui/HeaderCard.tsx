import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { MaterialCommunityIcons } from '@expo/vector-icons';

interface Props {
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  title: string;
  subtitle?: string | React.ReactNode;
  rightAction?: React.ReactNode;
}

export function HeaderCard({ icon, title, subtitle, rightAction }: Props) {
  const { theme } = useTheme();
  
  return (
    <View style={[styles.headerCard, { 
        backgroundColor: theme.glassBackground,
        borderColor: theme.border,
        shadowColor: theme.shadow, 
    }]}>
        <View style={styles.headerTop}>
            <View style={styles.titleContainer}>
              <View style={[styles.brandLogo, { backgroundColor: theme.primary + '15' }]}>
                <MaterialCommunityIcons name="pillar" size={14} color={theme.primary} />
              </View>
              <MaterialCommunityIcons name={icon} size={22} color={theme.text} />
              <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
            </View>
           {rightAction && <View>{rightAction}</View>}
        </View>

        {(subtitle) && (
          <>
            <View style={styles.divider} />
            {typeof subtitle === 'string' ? (
                <Text style={[styles.subtitle, { color: theme.textMuted }]}>{subtitle}</Text>
            ) : (
                subtitle
            )}
          </>
        )}
    </View>
  );
}

const styles = StyleSheet.create({
  headerCard: { 
      margin: 16, 
      marginTop: 36, 
      padding: 16, 
      borderRadius: 16, 
      borderWidth: 1,
      elevation: 4,
      shadowOpacity: 0.1, 
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 4 }
  },
  headerTop: { 
      flexDirection: 'row', 
      justifyContent: 'space-between', 
      alignItems: 'center',
      marginBottom: 5
  },
  titleContainer: { 
      flexDirection: 'row', 
      alignItems: 'center', 
      gap: 8 
  },
  title: { 
      fontSize: 18, 
      fontWeight: '900', 
      letterSpacing: 1 
  },
  brandLogo: {
      width: 24,
      height: 24,
      borderRadius: 6,
      justifyContent: 'center',
      alignItems: 'center',
      marginRight: 4
  },
  divider: { 
      height: 1, 
      backgroundColor: 'rgba(0,0,0,0.05)', 
      marginVertical: 10 
  },
  subtitle: {
      fontSize: 13,
      fontWeight: '600'
  }
});
