import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ImageBackground,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://localhost:5000';

const RealSignupPage = ({ navigation }) => {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [age, setAge] = useState('');
  const [budgetLimit, setBudgetLimit] = useState(''); // Optional
  const [loading, setLoading] = useState(false);

  const budgetRanges = ['£0-£250', '£250-£500', '£500-£1.5k', '£1.5k-£3k', '£3k+'];
  const SIGNUP_API_URL = `${API_BASE_URL}/api/auth/register`;

  const handleSignupSubmit = async () => {
    // Validation: Budget is NOT in this list, making it optional
    if (!username.trim() || !fullName.trim() || !email.trim() || !password.trim() || !age.trim()) {
      Alert.alert('Error', 'Please fill in all required fields (Username, Name, Age, Email, Password)');
      return;
    }

    setLoading(true);

    // Convert budget range to integer (1-5) based on position
    let budgetLimitValue = null;
    if (budgetLimit) {
      budgetLimitValue = budgetRanges.indexOf(budgetLimit) + 1;
    }

    try {
      const response = await fetch(SIGNUP_API_URL, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: username.trim(),
          full_name: fullName.trim(),
          email: email.trim().toLowerCase(),
          password: password,
          age: parseInt(age),
          budget_limit: budgetLimitValue || null, // Sends null if nothing is selected
        }),
      });

      const data = await response.json();

      if (response.ok) {
        Alert.alert('Success', 'Account created!', [
          { text: 'Login Now', onPress: () => navigation.navigate('RealLogin') }
        ]);
      } else {
        // Correctly handle error message from backend
        Alert.alert('Signup Failed', data.message || 'Something went wrong');
      }
    } catch (error) {
      Alert.alert('Network Error', 'Check your PC IP address and Firewall');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ImageBackground source={require('../appPhoto/V1_background.png')} style={styles.background}>
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">

            <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
              <Ionicons name="chevron-back" size={28} color="#000" />
            </TouchableOpacity>

            <View style={styles.headerSection}>
              <Text style={styles.title}>Create Account</Text>
            </View>

            <View style={styles.formSection}>
              <View style={styles.inputContainer}>
                <Ionicons name="person-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput style={styles.input} placeholder="Username" value={username} onChangeText={setUsername} autoCapitalize="none" />
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="card-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput style={styles.input} placeholder="Full Name" value={fullName} onChangeText={setFullName} />
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="calendar-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput style={styles.input} placeholder="Age" value={age} onChangeText={setAge} keyboardType="numeric" />
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="mail-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
              </View>

              <View style={styles.inputContainer}>
                <Ionicons name="lock-closed-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
              </View>
            </View>

            {/* Optional Budget Section */}
            <View style={styles.budgetSection}>
              <Text style={styles.sectionLabel}>Monthly Travel Budget (Optional)</Text>
              <View style={styles.budgetGrid}>
                {budgetRanges.map((range) => (
                  <TouchableOpacity
                    key={range}
                    style={[styles.budgetBtn, budgetLimit === range && styles.budgetBtnSelected]}
                    onPress={() => setBudgetLimit(budgetLimit === range ? '' : range)} // Toggle selection
                  >
                    <Text style={[styles.budgetBtnText, budgetLimit === range && styles.budgetBtnTextSelected]}>{range}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <TouchableOpacity style={styles.signupButton} onPress={handleSignupSubmit} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.signupButtonText}>Sign Up</Text>}
            </TouchableOpacity>

          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 20 },
  scrollContent: { paddingBottom: 40 },
  backButton: { marginTop: 10, width: 40 },
  headerSection: { marginVertical: 20 },
  title: { fontSize: 28, fontWeight: 'bold' },
  formSection: { gap: 15 },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 10,
    paddingHorizontal: 15,
    height: 55,
    borderWidth: 1,
    borderColor: '#ddd'
  },
  inputIcon: { marginRight: 10 },
  input: { flex: 1, fontSize: 16 },

  // Added missing Budget Styles
  budgetSection: { marginTop: 25 },
  sectionLabel: { fontSize: 14, fontWeight: '600', color: '#555', marginBottom: 10 },
  budgetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  budgetBtn: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd'
  },
  budgetBtnSelected: { backgroundColor: '#000', borderColor: '#000' },
  budgetBtnText: { fontSize: 13, color: '#333' },
  budgetBtnTextSelected: { color: '#fff', fontWeight: 'bold' },

  signupButton: {
    backgroundColor: '#000',
    height: 55,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 30
  },
  signupButtonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' }
});

export default RealSignupPage;