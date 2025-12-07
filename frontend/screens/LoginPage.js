import React from 'react';
import { View, Text, StyleSheet, ImageBackground, Image, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

const LoginPage = ({ navigation }) => {
  
  const handleLogin = () => {
    navigation.navigate('StartPage');
  };

  return (
    <ImageBackground 
      source={require('../appPhoto/V1_background.png')} 
      style={styles.background}
      imageStyle={{ 
        resizeMode: 'cover', 
        transform: [
          { scale: 1.2 }, 
          { translateY: 15 }, 
          { translateX: 6 }
        ] 
      }}
    >
      <SafeAreaView style={styles.container}>
        
        {/* 头部区域 */}
        <View style={styles.headerSectionRow}>
          <Image 
            source={require('../appPhoto/V1_logo.png')} 
            style={styles.logo}
            resizeMode="contain"
          />
          
          <View style={styles.headerTextContainer}>
            <Text style={styles.appName}>SmartTravel</Text>
            <Text style={styles.tagline}>Unburden your journey!</Text>
          </View>
        </View>

        {/* 按钮区域 */}
        <View style={styles.buttonSection}>
          <TouchableOpacity style={styles.loginButton} onPress={handleLogin}>
            <Text style={styles.loginText}>Login</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.signupButton} onPress={handleLogin}>
            <Text style={styles.signupText}>Sign up</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </ImageBackground>
  );
};

const styles = StyleSheet.create({
  background: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: '#D1CBED', 
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 10,
  },
  headerSectionRow: {
    flexDirection: 'row', 
    alignItems: 'flex-start', 
    marginTop: 80, 
    paddingLeft: 10, 
  },
  logo: {
    width: 155, 
    height: 155,
    marginTop: -40, 
  },
  headerTextContainer: {
    flex: 1,
    marginLeft: 0, 
    marginTop: -15, 
    paddingTop: -40, // 视觉上对齐 Logo 的顶部实体部分
  },
  appName: {
    fontFamily: 'Poppins-Bold', 
    fontSize: 33, 
    color: '#b467d1ff', 
    marginBottom: 0, 
    lineHeight: 38, 
    
    // 【需求 2】模拟描边效果 (Stroke)
    // iOS 上，这种硬阴影可以模拟出立体描边感，让文字从背景中“跳”出来
    textShadowColor: 'rgba(255, 255, 255, 1.0)', // 白色硬边，增加对比度
    textShadowOffset: { width: 1.5, height: 1.5 }, // 向右下偏移一点点
    textShadowRadius: 0, // 关键：0 半径意味着没有模糊，就是硬边
  },
  tagline: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: '#ffffff', 
    letterSpacing: 0.5,
    // 给副标题也加一点点阴影，保证可读性
    textShadowColor: 'rgba(0,0,0,0.3)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  buttonSection: {
    marginBottom: 60,
    width: '100%',
    gap: 30, // 按钮之间的间距稍微减小
    alignItems: 'center', // 【需求 1】让按钮居中
  },
  loginButton: {
    // 【需求 1】Instagram 风格：不撑满全屏，左右留白
    width: '85%', 
    height: 48, // 高度稍微减小，看起来更精致
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12, // Instagram 风格通常圆角较小 (6-10px)，而不是完全圆形的 25px
    justifyContent: 'center',
    alignItems: 'center',
    // 阴影
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  loginText: {
    fontFamily: 'Inter-SemiBold', // 或者 Inter-SemiBold
    fontSize: 16, // 字号配合按钮高度微调
    color: '#000',
  },
  signupButton: {
    width: '85%',
    height: 48,
    // 透明背景，或者极淡的黑色背景
    backgroundColor: 'rgba(0, 0, 0, 0.9)', 
    borderRadius: 12, // 保持圆角一致
    justifyContent: 'center',
    alignItems: 'center',
  },
  signupText: {
    fontFamily: 'Inter-SemiBold',
    fontSize: 16,
    color: '#fff',
  },
});

export default LoginPage;