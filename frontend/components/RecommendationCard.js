import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FontFamily } from '../GlobalStyles';


export default function RecommendationCard({
  title,
  location,
  rating,
  price,
  image,
  isFavorite,
  onToggleFavorite,
  style,
}) {
  return (

      <TouchableOpacity style={styles.favoriteButton} onPress={onToggleFavorite}>
        <Ionicons
          name={isFavorite ? 'heart' : 'heart-outline'}
          size={20}
          color={isFavorite ? '#ff6b6b' : '#fff'}
        />
      </TouchableOpacity>

        <View style={styles.locationRow}>
          <Text style={styles.location} numberOfLines={1}>
            {location}
          </Text>
          <View style={styles.ratingContainer}>
            <Text style={styles.rating}>{rating}</Text>
          </View>
        </View>
        <Text style={styles.title} numberOfLines={1}>
          {title}
        </Text>
        </View>

        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  image: {
    width: '100%',
  },
  favoriteButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    borderRadius: 20,
    zIndex: 10,
  },
  },
  locationRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  location: {
    fontFamily: FontFamily.interRegular,
    flex: 1,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  rating: {
    marginLeft: 2,
    color: '#000',
    fontFamily: FontFamily.interMedium,
  },
  title: {
    color: '#333',
    fontFamily: FontFamily.interMedium,
  },
  },
    fontSize: 11,
    color: '#666',
    fontFamily: FontFamily.interRegular,
  },
  },
    color: '#333',
    fontSize: 11,
  },
});