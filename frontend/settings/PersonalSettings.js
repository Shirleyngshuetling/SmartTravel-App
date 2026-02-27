import React, { useState } from 'react';
import { View, Text, StyleSheet, TextInput, TouchableOpacity, ScrollView } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily, Color } from '../GlobalStyles';

const PersonalSettings = ({ navigation }) => {
  const [name, setName] = useState('user1');
  const [email, setEmail] = useState('user1@travel.com');

  return (
    <View style={styles.container}>
      <LinearGradient style={styles.topBar} colors={['#ae3cff', Color.colorPlum]}>
        <SafeAreaView edges={['top']} style={styles.headerContainer}>
          <TouchableOpacity onPress={() => navigation.goBack()}><Ionicons name="arrow-back" size={24} color={Color.colorWhite} /></TouchableOpacity>
          <Text style={styles.headerTitle}>Personal Details</Text>
          <TouchableOpacity><Text style={styles.saveBtn}>Save</Text></TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.inputWrapper}>
          <Text style={styles.label}>Full Name</Text>
          <TextInput style={styles.input} value={name} onChangeText={setName} />
        </View>
        <View style={styles.inputWrapper}>
          <Text style={styles.label}>Email Address</Text>
          <TextInput style={styles.input} value={email} keyboardType="email-address" onChangeText={setEmail} />
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  topBar: { width: '100%', paddingBottom: 12 },
  headerContainer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  headerTitle: { fontSize: 20, color: Color.colorWhite, fontFamily: FontFamily.interSemiBold },
  saveBtn: { color: Color.colorWhite, fontWeight: '700' },
  scrollContent: { padding: 20 },
  inputWrapper: { marginBottom: 24 },
  label: { fontSize: 14, color: '#666', marginBottom: 8, fontFamily: FontFamily.interMedium },
  input: { backgroundColor: '#f8f8f8', padding: 16, borderRadius: 12, fontSize: 16, borderBottomWidth: 1, borderBottomColor: '#ae3cff' }
});

export default PersonalSettings;