import React, { useRef, useState } from 'react';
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

    /**
     * This is to validate a username. There should be no spaces, 3-20 characters, should be made of letters, numbers + underscores only.
     */
    const validateUsername = (value) => {
      if (!value.trim()) return 'Username is required';
      if(/\s/.test(value)) return 'Username cannot contain spaces';
      if(value.length < 3) return "Username must be at least three characters";
      if(value.length >20) return 'Username must be twenty chracters or fewer';
      if(!/^[a-zA-Z0-9_]+$/.test(value)) return 'Username can only contain letters, numbers, and underscores';
      return null;
    }

    /**
     * This is to validate a full name. This should be made of letters, spaces and more then 2 characters
     */
    const validateFullName = (value) => {
      if(!value.trim()) return 'Full name is required';
      if(value.trim().length < 2) return 'Full name must be at least 2 characters';
      if(!/^[a-zA-Z\s'-]+$/.test(value.trim())) return 'Full name can only contain letters, spaces, hyphens, and apostrophes';
      return null;
    }

    /**
     * This is to validate an age. They must be between 13 and 130. 
     * @param {} value 
     * @returns 
     */
    const validateAge = (value) => {
      // Handle undefined/null
      if (value === undefined || value === null) {
        return 'Age is required';
      }

      // Convert to string 
      const strValue = String(value).trim();

      if (!strValue) return 'Age is required';
      if (!/^\d+$/.test(strValue)) return 'Age must be a whole number (no letters of symbols)';

      const num = parseInt(strValue, 10);

      if (num < 13) return 'You must be at least 13 years old to sign up';
      if (num > 130) return 'Age is invalid';

      return null;
    }


    /**
     * This vaidates an email address! HSould have no double dots, only valid characters, correct format such as local@domain.com 
     * @param {*} value 
     * @returns 
     */
    const validateEmail = (value) => {
      if(!value.trim()) return 'Email is required';
      if(!value.includes('@')) return 'Email must contain an @ symbol';
      const parts = value.split('@');
      if(parts.length !== 2) return 'Email can only contain one @ symbol';
      const [local, domain] = parts; //split the email up into the local name and the doman (aka where the email is e.g. gmail)
      if(!local) return 'Email must have content before the @ symbol';
      if(!domain) return 'Email must have a domain after the @';
      if(!domain.includes('.')) return 'The email domain must contain a dot (e.g. gmail.com)';
      if(domain.startsWith('.') || domain.endsWith('.')) return 'Email domain cannot start or end with a dot';
      if(/\.\./.test(value)) return 'Email cannot contain consecutive dots';
      const email = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/; //-> FOund on: https://www.geeksforgeeks.org/javascript/how-to-validate-email-address-using-regexp-in-javascript/ (back up for final check)
      if(!email.test(value.trim())) return 'Please enter a valid email address'; 
      return null;
    }

    /**
     * This validates a password! Should contain at least: 8 character, one uppercase letter, one lowercase letter, one digit, one special character
     */
    const validatePassword = (value) => {
      if(!value) return 'Password is required';
      if(value.length < 8) return 'Password must be at least 8 characters';
      if(!/[A-Z]/.test(value)) return 'Password must contain at least one uppercase letter'
      if(!/[a-z]/.test(value)) return 'Password must contain at least one lowercase letter'
      if(!/[0-9]/.test(value)) return 'Password must contain at least one number'
      if(!/[^a-zA-Z0-9]/.test(value)) return 'Password must contain at least one special character e.g. !@#$%'
      return null;
    }


    /**
     * Adding a simple password strength indicator so a user can see how strong their password is
     */
    const getPasswordStrength = (value) => {
      if (!value) return { score: 0, label: '', color: '#ddd' };
      let score = 0;
      if (value.length >= 8) score++;
      if (/[A-Z]/.test(value)) score++;
      if (/[a-z]/.test(value)) score++;
      if (/[0-9]/.test(value)) score++;
      if (/[^a-zA-Z0-9]/.test(value)) score++;
     
      if (score <= 2) return { score, label: 'Weak', color: '#8a1307' };
      if (score === 3) return { score, label: 'Fair', color: '#f39c12' };
      if (score === 4) return { score, label: 'Good', color: '#27ae60' };
      return { score, label: 'Strong', color: '#124f2c' };
    };

    

    const errorStyles = StyleSheet.create({
      container: {
        flexDirection: 'row',
        alignItems: 'center',
        width: '100%',
        marginTop: 6,
        marginBottom: 4,
        paddingHorizontal: 12,
        paddingRight: 16,
        paddingVertical: 6,
        backgroundColor: 'rgba(255, 245, 244, 0.92)',
        borderColor: 'rgba(231, 76, 60, 0.32)',
        borderWidth: 1,
        borderRadius: 10,
      },
      icon: {
        marginRight: 6,
        flexShrink: 0,
      },
      text: {
        fontSize: 12,
        lineHeight: 16,
        color: '#8f1d14',
        fontFamily: 'Inter-Regular',
        flex: 1,
        flexShrink: 1,
      },
    });

    /**
     * This is an inline error component. It will produce an error to the user if they enter an input that is wrong.
     */
    const FieldError = ({ message }) => {
      if (!message) return null;
      return (
        <View style={errorStyles.container}>
          <Ionicons
            name="alert-circle-outline"
            size={13}
            color="#e74c3c"
            style={errorStyles.icon}
          />
          <Text style={errorStyles.text}>{message}</Text>
        </View>
      );
    };


const SignupScreen = ({ navigation }) => {
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [age, setAge] = useState('');
  const [budgetLimit, setBudgetLimit] = useState(''); // Optional
  const [loading, setLoading] = useState(false);
  const [touched, setTouched] = useState({}); //this is to track whcih fields have been touched by the user so errors only show after the user has interacted with a filed - more ui friendly
  const scrollViewRef = useRef(null);
  const formCardYRef = useRef(0);
  const fieldYRef = useRef({});


  const budgetRanges = ['£0-£250', '£250-£500', '£500-£1.5k', '£1.5k-£3k', '£3k+'];
  const SIGNUP_API_URL = `${API_BASE_URL}/api/auth/register`;

  const errors = { //this is so we can have the errors being produced live to the user
    username: validateUsername(username),
    fullName: validateFullName(fullName),
    age: validateAge(age),
    email: validateEmail(email),
    password: validatePassword(password),
  };

  const passwordStrength = getPasswordStrength(password);
 
  const markTouched = (field) => setTouched((prev) => ({ ...prev, [field]: true }));

  const setFieldY = (field, y) => {
    fieldYRef.current[field] = y;
  };

  const scrollFieldIntoView = (field, topPadding = 90) => {
    const fieldY = fieldYRef.current[field];
    if (typeof fieldY !== 'number') return;

    const targetY = Math.max(0, formCardYRef.current + fieldY - topPadding);
    const animateScroll = () => {
      scrollViewRef.current?.scrollTo({ y: targetY, animated: true });
    };

    requestAnimationFrame(animateScroll);
    setTimeout(animateScroll, 180);
  };
 
  const hasAnyError = Object.values(errors).some(Boolean);

  const handleSignupSubmit = async () => {
    // Mark all fields as touched so all errors become visible wehn the user presses submit
    setTouched({ username: true, fullName: true, age: true, email: true, password: true });
 
    if (hasAnyError) {
      Alert.alert('Please fix the errors first', 'Check the highlighted fields before continuing');
      return;
    }
 
    setLoading(true);
 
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
          age: parseInt(age, 10),
          budget_limit: budgetLimitValue || null,
        }),
      });
 
      const data = await response.json();
 
      if (response.ok) {
        Alert.alert('Success', 'Account created!', [
          { text: 'Login Now', onPress: () => navigation.navigate('RealLogin') }
        ]);
      } else {
        Alert.alert('Signup Failed', data.message || 'Something went wrong');
      }
    } catch (error) {
      Alert.alert('Network Error', 'Check your PC IP address and Firewall');
    } finally {
      setLoading(false);
    }
  };
 
  // this is a border colour for a field based on touched + error state
  const fieldBorderColor = (field) => {
    if (!touched[field]) return 'rgba(0,0,0,0.08)'; // untouched — neutral
    return errors[field] ? '#e74c3c' : '#2ecc71';    // error → red, valid → green
  };

  return (
    <ImageBackground
      source={require('../appPhoto/V1_background.png')}
      style={styles.background}
      imageStyle={styles.backgroundImageStyle}
    >
      <SafeAreaView style={styles.container}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
          <ScrollView
            ref={scrollViewRef}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            automaticallyAdjustKeyboardInsets
            showsVerticalScrollIndicator={false}
          >
 
            <View style={styles.topBar}>
              <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
                <Ionicons name="chevron-back" size={28} color="#000" />
              </TouchableOpacity>
            </View>
 
            <View style={styles.headerSection}>
              <Text style={styles.title}>Create Account</Text>
              <Text style={styles.subtitle}>Fill in your details to get started.</Text>
            </View>
 
            {/* Account Details Card  */}
            <View
              style={styles.formCard}
              onLayout={(event) => {
                formCardYRef.current = event.nativeEvent.layout.y;
              }}
            >
 
              {/* Username */}
              <View
                style={[styles.inputRow, { borderLeftWidth: 3, borderLeftColor: fieldBorderColor('username') }]}
                onLayout={(event) => setFieldY('username', event.nativeEvent.layout.y)}
              >
                <Ionicons name="person-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Username"
                  placeholderTextColor="#999"
                  value={username}
                  onChangeText={setUsername}
                  onFocus={() => scrollFieldIntoView('username')}
                  onBlur={() => markTouched('username')}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {touched.username && (
                  errors.username
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
              {touched.username && <FieldError message={errors.username} />}
 
              <View style={styles.divider} />
 
              {/* Full Name */}
              <View
                style={[styles.inputRow, { borderLeftWidth: 3, borderLeftColor: fieldBorderColor('fullName') }]}
                onLayout={(event) => setFieldY('fullName', event.nativeEvent.layout.y)}
              >
                <Ionicons name="card-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Full Name"
                  placeholderTextColor="#999"
                  value={fullName}
                  onChangeText={setFullName}
                  onFocus={() => scrollFieldIntoView('fullName')}
                  onBlur={() => markTouched('fullName')}
                />
                {touched.fullName && (
                  errors.fullName
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
              {touched.fullName && <FieldError message={errors.fullName} />}
 
              <View style={styles.divider} />
 
              {/* Age */}
              <View
                style={[styles.inputRow, { borderLeftWidth: 3, borderLeftColor: fieldBorderColor('age') }]}
                onLayout={(event) => setFieldY('age', event.nativeEvent.layout.y)}
              >
                <Ionicons name="calendar-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Age"
                  placeholderTextColor="#999"
                  value={age}
                  onChangeText={(text) => setAge(text.replace(/[^0-9]/g, ''))} // strips non-digits live
                  onFocus={() => scrollFieldIntoView('age')}
                  onBlur={() => markTouched('age')}
                  keyboardType="numeric"
                  maxLength={3}
                />
                {touched.age && (
                  errors.age
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
              {touched.age && <FieldError message={errors.age} />}
 
              <View style={styles.divider} />
 
              {/* Email */}
              <View
                style={[styles.inputRow, { borderLeftWidth: 3, borderLeftColor: fieldBorderColor('email') }]}
                onLayout={(event) => setFieldY('email', event.nativeEvent.layout.y)}
              >
                <Ionicons name="mail-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Email"
                  placeholderTextColor="#999"
                  value={email}
                  onChangeText={setEmail}
                  onFocus={() => scrollFieldIntoView('email')}
                  onBlur={() => markTouched('email')}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                {touched.email && (
                  errors.email
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
              {touched.email && <FieldError message={errors.email} />}
 
              <View style={styles.divider} />
 
              {/* Password */}
              <View
                style={[styles.inputRow, { borderLeftWidth: 3, borderLeftColor: fieldBorderColor('password') }]}
                onLayout={(event) => setFieldY('password', event.nativeEvent.layout.y)}
              >
                <Ionicons name="lock-closed-outline" size={20} color="#666" style={styles.inputIcon} />
                <TextInput
                  style={styles.input}
                  placeholder="Password"
                  placeholderTextColor="#999"
                  value={showPassword ? password : '•'.repeat(password.length)}
                  onChangeText={(text) => {
                    if (showPassword) {
                      setPassword(text);
                      return;
                    }
                    const masked = '•'.repeat(password.length);
                    if (text.length >= masked.length) {
                      // Characters appended after the existing bullets
                      const added = text.slice(masked.length);
                      setPassword(password + added);
                    } else {
                      // Characters deleted from the end
                      const removed = masked.length - text.length;
                      setPassword(password.slice(0, -removed));
                    }
                  }}
                  onFocus={() => scrollFieldIntoView('password', 130)}
                  onBlur={() => markTouched('password')}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  importantForAutofill="no"
                  textContentType="none"
                  spellCheck={false}
                />
                <TouchableOpacity
                  onPress={() => setShowPassword((prev) => !prev)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  style={styles.passwordToggle}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color="#666"
                  />
                </TouchableOpacity>
                {touched.password && (
                  errors.password
                    ? <Ionicons name="close-circle" size={18} color="#e74c3c" />
                    : <Ionicons name="checkmark-circle" size={18} color="#2ecc71" />
                )}
              </View>
 
              {/* Password strength bar — shows as soon as user starts typing */}
              {password.length > 0 && (
                <View style={styles.strengthContainer}>
                  <View style={styles.strengthBarRow}>
                    {[1, 2, 3, 4, 5].map((i) => (
                      <View
                        key={i}
                        style={[
                          styles.strengthSegment,
                          { backgroundColor: i <= passwordStrength.score ? passwordStrength.color : '#e0e0e0' }
                        ]}
                      />
                    ))}
                  </View>
                  <Text style={[styles.strengthLabel, { color: passwordStrength.color }]}>
                    {passwordStrength.label}
                  </Text>
                </View>
              )}
 
              {touched.password && <FieldError message={errors.password} />}
 
              {/* Password requirements checklist */}
              {(touched.password || password.length > 0) && (
                <View style={styles.requirementsBox}>
                  {[
                    { label: 'At least 8 characters', met: password.length >= 8 },
                    { label: 'One uppercase letter (A–Z)', met: /[A-Z]/.test(password) },
                    { label: 'One lowercase letter (a–z)', met: /[a-z]/.test(password) },
                    { label: 'One number (0–9)', met: /[0-9]/.test(password) },
                    { label: 'One special character (!@#$%…)', met: /[^a-zA-Z0-9]/.test(password) },
                  ].map(({ label, met }) => (
                    <View key={label} style={styles.requirementRow}>
                      <Ionicons
                        name={met ? 'checkmark-circle' : 'ellipse-outline'}
                        size={14}
                        color={met ? '#2ecc71' : '#bbb'}
                      />
                      <Text style={[styles.requirementText, met && styles.requirementMet]}>
                        {label}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
 
            </View>
 
            {/* ── Budget Card ── */}
            <View style={styles.budgetCard}>
              <View style={styles.budgetHeader}>
                <Ionicons name="wallet-outline" size={18} color="#666" />
                <Text style={styles.budgetLabel}>Monthly Travel Budget</Text>
                <Text style={styles.budgetOptional}>Optional</Text>
              </View>
              <View style={styles.budgetGrid}>
                {budgetRanges.map((range) => (
                  <TouchableOpacity
                    key={range}
                    style={[styles.budgetChip, budgetLimit === range && styles.budgetChipSelected]}
                    onPress={() => setBudgetLimit(budgetLimit === range ? '' : range)}
                  >
                    <Text style={[styles.budgetChipText, budgetLimit === range && styles.budgetChipTextSelected]}>
                      {range}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
 
            {/* ── Submit ── */}
            <View style={styles.actionSection}>
              <TouchableOpacity
                style={[styles.signupButton, loading && { opacity: 0.7 }]}
                onPress={handleSignupSubmit}
                disabled={loading}
              >
                {loading
                  ? <ActivityIndicator color="#fff" />
                  : <Text style={styles.signupButtonText}>Sign Up</Text>}
              </TouchableOpacity>
 
              <View style={styles.footerRow}>
                <Text style={styles.footerText}>Already have an account? </Text>
                <TouchableOpacity onPress={() => navigation.navigate('RealLogin')}>
                  <Text style={styles.loginLink}>Log in</Text>
                </TouchableOpacity>
              </View>
            </View>
 
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ImageBackground>
  );
};
 

 
const styles = StyleSheet.create({
  background: { flex: 1, width: '100%', height: '100%' },
  backgroundImageStyle: {
    resizeMode: 'cover',
    transform: [{ scale: 1.2 }, { translateY: 15 }, { translateX: 6 }],
  },
  container: { flex: 1, paddingHorizontal: 24 },
  scrollContent: { flexGrow: 1, paddingBottom: 96 },
  topBar: { height: 50, justifyContent: 'center', marginTop: 10 },
  backButton: {
    width: 40, height: 40, justifyContent: 'center', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)', borderRadius: 20,
  },
  headerSection: { marginTop: 20, marginBottom: 24 },
  title: { fontFamily: 'Poppins-Bold', fontSize: 32, color: '#000' },
  subtitle: { fontFamily: 'Inter-Regular', fontSize: 16, color: '#444', marginTop: 5 },
 
  formCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
    paddingBottom: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: 18,
    paddingVertical: 4,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0, 0, 0, 0.1)' },
  inputIcon: { marginRight: 12 },
  input: { flex: 1, height: 44, fontFamily: 'Inter-Medium', fontSize: 16, color: '#000' },
  passwordToggle: { padding: 4, marginRight: 4 },
 
  // Password strength
  strengthContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 6,
    gap: 8,
  },
  strengthBarRow: { flex: 1, flexDirection: 'row', gap: 4 },
  strengthSegment: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontFamily: 'Inter-SemiBold', fontSize: 12, minWidth: 44, textAlign: 'right' },
 
  // Requirements checklist
  requirementsBox: {
    marginHorizontal: 12,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    gap: 4,
  },
  requirementRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  requirementText: { fontFamily: 'Inter-Regular', fontSize: 12, color: '#aaa' },
  requirementMet: { color: '#555' },
 
  // Budget Card
  budgetCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.95)',
    padding: 18,
    marginTop: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 12,
    elevation: 4,
  },
  budgetHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 14, gap: 8 },
  budgetLabel: { fontFamily: 'Inter-SemiBold', fontSize: 14, color: '#333', flex: 1 },
  budgetOptional: { fontFamily: 'Inter-Regular', fontSize: 12, color: '#999' },
  budgetGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  budgetChip: {
    paddingVertical: 10, paddingHorizontal: 16, borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    borderWidth: 1.5, borderColor: 'rgba(0, 0, 0, 0.08)',
  },
  budgetChipSelected: { backgroundColor: '#000', borderColor: '#000' },
  budgetChipText: { fontFamily: 'Inter-Medium', fontSize: 13, color: '#333' },
  budgetChipTextSelected: { color: '#fff', fontFamily: 'Inter-SemiBold' },
 
  actionSection: { marginTop: 'auto', alignItems: 'center', gap: 20, paddingTop: 30, paddingBottom: 20 },
  signupButton: {
    backgroundColor: '#000', borderRadius: 12,
    width: '100%', height: 56,
    justifyContent: 'center', alignItems: 'center', elevation: 8,
  },
  signupButtonText: { fontFamily: 'Poppins-Bold', fontSize: 16, color: '#fff' },
  footerRow: { flexDirection: 'row', alignItems: 'center' },
  footerText: {
    fontFamily: 'Inter-Medium', fontSize: 14, color: '#333',
    textShadowColor: 'rgba(255, 255, 255, 0.9)',
    textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2,
  },
  loginLink: {
    fontFamily: 'Poppins-SemiBold', fontSize: 15, color: '#000',
    textDecorationLine: 'underline',
    textShadowColor: 'rgba(255, 255, 255, 0.9)',
    textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3,
    letterSpacing: 0.5,
  },
});
 
export default SignupScreen;