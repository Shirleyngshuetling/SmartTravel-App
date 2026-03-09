import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';

const SecuritySettings = ({ navigation }) => {
  const securityItems = [
    { title: 'Change Password', icon: 'key-outline' },
    { title: 'Two-Factor Authentication', icon: 'phone-portrait-outline' },
    { title: 'Face ID / Biometrics', icon: 'scan-outline' },
  ];

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} colors={['#ae3cff', Color.colorPlum]}>
        <SafeAreaView edges={['top']} style={styles.headerContainer}>
          <TouchableOpacity onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={24} color={Color.colorWhite} /></TouchableOpacity>
          <Text style={styles.headerTitle}>Security</Text>
          <View style={{ width: 32 }} />
        </SafeAreaView>
      </LinearGradient>

      <View style={styles.content}>
        {securityItems.map((item, index) => (
          <TouchableOpacity key={index} style={styles.securityItem}>
            <View style={styles.row}>
              <Ionicons name={item.icon} size={22} color="#6b4c9a" style={{ marginRight: 15 }} />
              <Text style={styles.securityText}>{item.title}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#999" />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, color: Color.colorWhite, fontFamily: FontFamily.interSemiBold },
  content: { padding: 20 },
  securityItem: { flexDirection: 'row', justifyContent: 'space-between', padding: 18, backgroundColor: '#f8f8f8', borderRadius: 12, marginBottom: 12 },
  row: { flexDirection: 'row', alignItems: 'center' },
  securityText: { fontSize: 16, fontFamily: FontFamily.interMedium }
});

export default SecuritySettings;