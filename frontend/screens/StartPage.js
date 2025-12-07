import React from 'react';
import { View, Text, StyleSheet, ImageBackground, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons'; // 引入图标库

const StartPage = ({ navigation }) => {

  const handleStart = () => {
    navigation.navigate('WherePage');
  };

  const handleSkip = () => {
    navigation.replace('Explore');
  };

  const handleBack = () => {
    navigation.goBack(); // 返回上一页 (Login)
  };

  return (
    <ImageBackground 
      // 记得检查路径
      source={require('../appPhoto/V1_background.png')} 
      style={styles.background}
      // 【关键修改】放大背景图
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
        
        {/* 顶部栏：返回按钮 */}
        <View style={styles.topBar}>
          <TouchableOpacity onPress={handleBack} style={styles.backButton}>
            <Ionicons name="chevron-back" size={28} color="#000" />
          </TouchableOpacity>
        </View>

        {/* 欢迎语区域 */}
        <View style={styles.promptSection}>
          <Text style={styles.welcomeTitle}>Hi Ocean,</Text>
          <Text style={styles.subTitle}>it’s time for your next explore!</Text>
        </View>

        {/* 底部操作区域 */}
        <View style={styles.actionSection}>
          
          {/* 【核心修改】美化后的 Start 按钮 */}
          <TouchableOpacity 
            style={styles.startButton} 
            onPress={handleStart} 
            activeOpacity={0.8}
          >
            <View style={styles.startButtonContent}>
              <Text style={styles.startButtonText}>Start my new journey</Text>
              <Ionicons name="arrow-forward" size={24} color="#fff" style={styles.iconStyle} />
            </View>
          </TouchableOpacity>

          {/* Skip 按钮 */}
          <TouchableOpacity style={styles.skipButton} onPress={handleSkip}>
            <Text style={styles.skipText}>Skip</Text>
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
  },
  container: {
    flex: 1,
    paddingHorizontal: 24,
  },
  topBar: {
    height: 50,
    justifyContent: 'center',
    alignItems: 'flex-start', // 靠左对齐
    marginTop: 10,
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.5)', // 给返回键加个淡淡的背景，防背景太花看不清
    borderRadius: 20,
  },
  promptSection: {
    marginTop: 20,
  },
  welcomeTitle: {
    fontFamily: 'Poppins-SemiBold',
    fontSize: 30,
    color: '#000',
    marginBottom: 8,
  },
  subTitle: {
    fontFamily: 'Inter-Regular',
    fontSize: 18,
    color: '#333',
  },
  actionSection: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingBottom: 80,
    gap: 20,
  },
  startButton: {
    backgroundColor: '#000',
    borderRadius: 12,
    width: '100%',
    height: 56,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 8,
  },
  startButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  startButtonText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 18, // 字体调大
    color: '#fff',
    marginRight: 10,
  },
  iconStyle: {
    opacity: 0.9,
  },
  skipButton: {
    paddingVertical: 10,
    paddingHorizontal: 30,
  },
  skipText: {
    fontFamily: 'Inter-Medium',
    fontSize: 16,
    color: '#1e1e1eff', 
    textDecorationLine: 'underline', // 给 Skip 加个下划线，表示它是次要操作
  },
});

export default StartPage;