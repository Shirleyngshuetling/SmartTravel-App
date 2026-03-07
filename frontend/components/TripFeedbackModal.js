/**
 * @fileoverview TripFeedbackModal - This file has been made to collect user feedback once a trip has been completed. 
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import analyticsService from '../utils/AnalyticsService';
import Constants from 'expo-constants';

const API_BASE_URL = Constants.expoConfig?.extra?.backendUrl || 'http://10.132.193.150:5000';


const token = await AsyncStorage.getItem("token");
if (!token) {
    console.warn("No token found, cannot submit feedback");
    setSubmitting(false);
    return;
}

//Fill the user's screen, depnding on their window length
const { width: SCREEN_WIDTH } = Dimensions.get('window');

//Star rating - shows the avliable ratings -> 1,2,3,4 or 5
const StarRating = ({ rating, onRate }) => {
    return (
        <View style={styles.starsRow}>
        {[1, 2, 3, 4, 5].map((star) => (
          <TouchableOpacity key={star} onPress={() => onRate(star)}>
            <Ionicons
              name={star <= rating ? 'star' : 'star-outline'}
              size={30}
              color={star <= rating ? '#FFD700' : '#d4d4d8'}
            />
          </TouchableOpacity>
        ))}
      </View>
    );
};

const TripFeedbackModal = ({visible, onClose, tripId}) => {
    const[rating, setRating] = useState(0);
    const[submitting, setSubmitting] =useState(false);

    

    const submitTripFeedback = async() => {

        
        //no rating, close as the user will not be able to rate
        if(!rating) {
            onClose();
            return;
        }

        setSubmitting(true);

        try {
            await fetch(`${API_BASE_URL}/api/trips/${tripId}/feedback`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${token}`
                }, 
                body: JSON.stringify({
                    rating: rating
                })
        });

        await AsyncStorage.setItem(`trip_feedback_${tripId}`, "true");

        const tripEntity = {
            id: tripId,
            name: "Trip Plan",
            category: "trip"
          };
          
          analyticsService.trackFeedbackSubmitted(
            tripEntity,
            rating,
            "trip_rating",
            []
          );

    } catch (err) {
        console.error("Trip feedback error: ", err);
    }

    setSubmitting(false);
    onClose();
    };

    return (
        <Modal visible ={visible} transparent animationType="fade">
        
        <View style = {styles.overlay}>
            <View style = {styles.backdrop}/>
            <View style = {styles.container}>
                <Text style={styles.title}>Trip Completed!</Text>    

                <Text style={styles.subtitle}>How was your trip itinerary?</Text> 

                <StarRating rating={rating} onRate={setRating} />

                <TouchableOpacity style ={styles.submitButton} onPress={submitTripFeedback} disabled={submitting} >
                    {submitting
                        ? <ActivityIndicator color="#fff" />
                        : <Text style={styles.submitText}>Submit</Text>
                    }
                </TouchableOpacity>

                <TouchableOpacity onPress={onClose}>
                    <Text style={styles.skip}>Skip</Text>
                </TouchableOpacity>

            </View>
        </View>
        </Modal>
    );
};

const styles = StyleSheet.create({
    overlay: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
      },
      backdrop: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0, 0, 0, 0.45)',
      },
      container: {
        width: SCREEN_WIDTH * 0.88,
        backgroundColor: '#fff',
        borderRadius: 18,
        padding: 24,
        alignItems: "center"
      },
      title: {
        fontSize: 20,
        fontWeight: "700",
        marginBottom: 10
      },
      subtitle: {
        fontSize: 14,
        color: '#666',
        marginBottom: 20
      },
      closeBtn: {
        padding: 4,
      },
      starsRow: {
        flexDirection: 'row',
        marginBottom: 30,
        gap: 8,
      },
      star: {
        marginHorizontal: 1,
      },
      submitButton: {
        backgroundColor: '#ae3cff',
        paddingVertical: 12,
        borderRadius: 24,
        alignItems: 'center',
        marginTop: 4,
      },
      submitText: {
        fontSize: 15,
        fontWeight: '600',
        color: '#fff',
        borderRadius: 24,
      },
      skip: {
        marginTop: 12,
        color:"#666"
      }
    
});

export default TripFeedbackModal;


  

  