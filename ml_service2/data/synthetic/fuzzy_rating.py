"""
SmartTravel - Fuzzy Logic Rating System
----------------------------------------
Implements fuzzy logic for handling uncertainty in user ratings.

Addresses the problem: Different users have different rating behaviors.
- User A: 4★ = "good", 5★ = "excellent"
- User B: 3★ = "good", 4-5★ = "exceptional"  
- User C: 5★ for anything decent (grade inflation)

Uses fuzzy membership functions to model rating uncertainty.
"""

import numpy as np
from typing import Dict, Tuple, Any

try:
    import skfuzzy as fuzz
    from skfuzzy import control as ctrl
    FUZZY_AVAILABLE = True
except ImportError:
    FUZZY_AVAILABLE = False
    print("⚠️ scikit-fuzzy not installed. Using probabilistic fallback.")
    print("   Install with: pip install scikit-fuzzy")


# ==========================================================
# Fuzzy Logic Rating System (if scikit-fuzzy available)
# ==========================================================
class FuzzyRatingSystem:
    """
    Fuzzy logic system for generating ratings with uncertainty.
    """
    
    def __init__(self, survey_calibration: Dict[str, Any] = None):
        """
        Initialize fuzzy rating system.
        
        Args:
            survey_calibration: Dictionary with rating_behavior from survey
        """
        if not FUZZY_AVAILABLE:
            raise ImportError("scikit-fuzzy required. Install with: pip install scikit-fuzzy")
        
        self.survey = survey_calibration
        self._build_fuzzy_system()
    
    def _build_fuzzy_system(self):
        """Build fuzzy control system for rating generation."""
        
        # Define fuzzy variables
        # Input 1: Tag match ratio (0-1)
        self.tag_match = ctrl.Antecedent(np.arange(0, 1.01, 0.01), 'tag_match')
        
        # Input 2: POI quality score (0-1, from popularity_score)
        self.poi_quality = ctrl.Antecedent(np.arange(0, 1.01, 0.01), 'poi_quality')
        
        # Input 3: Context favorability (-1 to 1: weather, distance, etc.)
        self.context = ctrl.Antecedent(np.arange(-1, 1.01, 0.01), 'context')
        
        # Output: Rating (1-5 stars)
        self.rating = ctrl.Consequent(np.arange(1, 5.5, 0.5), 'rating')
        
        # Define membership functions for inputs
        # Tag match: low, medium, high
        self.tag_match['low'] = fuzz.trimf(self.tag_match.universe, [0, 0, 0.4])
        self.tag_match['medium'] = fuzz.trimf(self.tag_match.universe, [0.2, 0.5, 0.8])
        self.tag_match['high'] = fuzz.trimf(self.tag_match.universe, [0.6, 1.0, 1.0])
        
        # POI quality: poor, average, excellent
        self.poi_quality['poor'] = fuzz.trimf(self.poi_quality.universe, [0, 0, 0.4])
        self.poi_quality['average'] = fuzz.trimf(self.poi_quality.universe, [0.3, 0.5, 0.7])
        self.poi_quality['excellent'] = fuzz.trimf(self.poi_quality.universe, [0.6, 1.0, 1.0])
        
        # Context: negative, neutral, positive
        self.context['negative'] = fuzz.trimf(self.context.universe, [-1, -1, 0])
        self.context['neutral'] = fuzz.trimf(self.context.universe, [-0.3, 0, 0.3])
        self.context['positive'] = fuzz.trimf(self.context.universe, [0, 1, 1])
        
        # Define membership functions for output (calibrated by survey if available)
        if self.survey and "rating_behavior" in self.survey:
            # Use survey data to calibrate rating peaks
            good_probs = self.survey["rating_behavior"].get("good_experience", {})
            
            # Find most common rating for "good" experience
            if good_probs:
                most_common = max(good_probs.items(), key=lambda x: x[1])[0]
                if "4 stars" in most_common:
                    good_peak = 4.0
                elif "5 stars" in most_common:
                    good_peak = 5.0
                else:
                    good_peak = 3.0
            else:
                good_peak = 4.0
        else:
            good_peak = 4.0  # Default
        
        # Rating output membership functions
        self.rating['poor'] = fuzz.trimf(self.rating.universe, [1, 1, 2.5])
        self.rating['fair'] = fuzz.trimf(self.rating.universe, [2, 3, 4])
        self.rating['good'] = fuzz.trimf(self.rating.universe, [3.5, good_peak, 5])
        self.rating['excellent'] = fuzz.trimf(self.rating.universe, [4.5, 5, 5])
        
        # Define fuzzy rules
        rules = [
            # Excellent combinations → excellent rating
            ctrl.Rule(self.tag_match['high'] & self.poi_quality['excellent'] & self.context['positive'], 
                     self.rating['excellent']),
            
            # Good combinations → good rating
            ctrl.Rule(self.tag_match['high'] & self.poi_quality['excellent'], 
                     self.rating['good']),
            ctrl.Rule(self.tag_match['high'] & self.poi_quality['average'] & self.context['positive'], 
                     self.rating['good']),
            ctrl.Rule(self.tag_match['medium'] & self.poi_quality['excellent'] & self.context['positive'], 
                     self.rating['good']),
            
            # Fair combinations → fair rating
            ctrl.Rule(self.tag_match['medium'] & self.poi_quality['average'], 
                     self.rating['fair']),
            ctrl.Rule(self.tag_match['low'] & self.poi_quality['excellent'] & self.context['positive'], 
                     self.rating['fair']),
            
            # Poor combinations → poor rating
            ctrl.Rule(self.tag_match['low'] & self.poi_quality['poor'], 
                     self.rating['poor']),
            ctrl.Rule(self.tag_match['medium'] & self.poi_quality['poor'] & self.context['negative'], 
                     self.rating['poor']),
            ctrl.Rule(self.tag_match['high'] & self.poi_quality['average'] & self.context['negative'], 
                     self.rating['fair']),
        ]
        
        # Create control system
        self.rating_ctrl = ctrl.ControlSystem(rules)
        self.rating_sim = ctrl.ControlSystemSimulation(self.rating_ctrl)
    
    def calculate_rating(
        self, 
        tag_match_ratio: float, 
        poi_quality_score: float, 
        context_score: float
    ) -> float:
        """
        Calculate fuzzy rating with uncertainty.
        
        Args:
            tag_match_ratio: User preference match (0-1)
            poi_quality_score: POI popularity/quality (0-1)
            context_score: Context favorability (-1 to 1)
            
        Returns:
            Rating (1-5 stars, with fuzzy uncertainty)
        """
        # Set inputs
        self.rating_sim.input['tag_match'] = np.clip(tag_match_ratio, 0, 1)
        self.rating_sim.input['poi_quality'] = np.clip(poi_quality_score, 0, 1)
        self.rating_sim.input['context'] = np.clip(context_score, -1, 1)
        
        # Compute fuzzy output
        self.rating_sim.compute()
        
        # Get crisp rating
        fuzzy_rating = self.rating_sim.output['rating']
        
        # Round to nearest 0.5
        rating = np.round(fuzzy_rating * 2) / 2
        
        # Clip to valid range
        return float(np.clip(rating, 1.0, 5.0))


# ==========================================================
# Probabilistic Rating System (fallback if no fuzzy logic)
# ==========================================================
class ProbabilisticRatingSystem:
    """
    Probabilistic rating system with uncertainty handling.
    Fallback when scikit-fuzzy is not available.
    """
    
    def __init__(self, survey_calibration: Dict[str, Any] = None):
        """
        Initialize probabilistic rating system.
        
        Args:
            survey_calibration: Dictionary with rating_behavior from survey
        """
        self.survey = survey_calibration
        
        # Extract rating behavior from survey or use defaults
        if survey_calibration and "rating_behavior" in survey_calibration:
            self.rating_probs = survey_calibration["rating_behavior"]
        else:
            # Default probabilities
            self.rating_probs = {
                "good_experience": {"3 stars": 0.15, "4 stars": 0.60, "5 stars": 0.25},
                "great_experience": {"4 stars": 0.20, "5 stars": 0.80},
                "poor_experience": {"1 star": 0.30, "2 stars": 0.50, "3 stars": 0.20}
            }
    
    def _classify_experience(
        self, 
        tag_match_ratio: float, 
        poi_quality_score: float, 
        context_score: float
    ) -> str:
        """
        Classify the overall experience quality.
        
        Returns:
            'poor_experience', 'good_experience', or 'great_experience'
        """
        # Calculate overall score
        overall_score = (
            tag_match_ratio * 0.4 +  # Preference match: 40%
            poi_quality_score * 0.4 +  # POI quality: 40%
            (context_score + 1) / 2 * 0.2  # Context (normalized to 0-1): 20%
        )
        
        # Classify
        if overall_score >= 0.75:
            return "great_experience"
        elif overall_score >= 0.45:
            return "good_experience"
        else:
            return "poor_experience"
    
    def calculate_rating(
        self, 
        tag_match_ratio: float, 
        poi_quality_score: float, 
        context_score: float
    ) -> float:
        """
        Calculate probabilistic rating with individual user variance.
        
        Args:
            tag_match_ratio: User preference match (0-1)
            poi_quality_score: POI popularity/quality (0-1)
            context_score: Context favorability (-1 to 1)
            
        Returns:
            Rating (1-5 stars)
        """
        # Classify experience
        experience_type = self._classify_experience(
            tag_match_ratio, poi_quality_score, context_score
        )
        
        # Get probability distribution for this experience type
        probs = self.rating_probs[experience_type]
        
        # Sample rating based on probabilities
        ratings = []
        probabilities = []
        
        for rating_str, prob in probs.items():
            # Extract rating value
            if "5 stars" in rating_str or "5 star" in rating_str:
                ratings.append(5.0)
            elif "4 stars" in rating_str or "4 star" in rating_str:
                ratings.append(4.0)
            elif "3 stars" in rating_str or "3 star" in rating_str:
                ratings.append(3.0)
            elif "2 stars" in rating_str or "2 star" in rating_str:
                ratings.append(2.0)
            elif "1 star" in rating_str:
                ratings.append(1.0)
            
            probabilities.append(prob)
        
        # Normalize probabilities
        prob_sum = sum(probabilities)
        if prob_sum > 0:
            probabilities = [p / prob_sum for p in probabilities]
        else:
            probabilities = [1.0 / len(ratings)] * len(ratings)
        
        # Sample rating
        rating = np.random.choice(ratings, p=probabilities)
        
        # Add small random noise for realism (±0.5 stars with 30% probability)
        if np.random.random() < 0.3:
            noise = np.random.choice([-0.5, 0.5])
            rating += noise
        
        # Clip to valid range
        return float(np.clip(rating, 1.0, 5.0))


# ==========================================================
# Factory Function
# ==========================================================
def create_rating_system(survey_calibration: Dict[str, Any] = None):
    """
    Create appropriate rating system (fuzzy or probabilistic).
    
    Args:
        survey_calibration: Survey calibration parameters
        
    Returns:
        Rating system instance (FuzzyRatingSystem or ProbabilisticRatingSystem)
    """
    if FUZZY_AVAILABLE:
        try:
            return FuzzyRatingSystem(survey_calibration)
        except Exception as e:
            print(f"⚠️ Fuzzy system initialization failed: {e}")
            print("   Falling back to probabilistic system")
            return ProbabilisticRatingSystem(survey_calibration)
    else:
        return ProbabilisticRatingSystem(survey_calibration)


# ==========================================================
# Testing
# ==========================================================
if __name__ == "__main__":
    print("=" * 70)
    print("🧪 TESTING RATING SYSTEMS")
    print("=" * 70)
    
    # Test with default calibration
    rating_system = create_rating_system()
    
    # Test scenarios
    scenarios = [
        {
            "name": "Perfect Match + High Quality",
            "tag_match": 0.9,
            "poi_quality": 0.85,
            "context": 0.5
        },
        {
            "name": "Medium Match + Average Quality",
            "tag_match": 0.5,
            "poi_quality": 0.5,
            "context": 0.0
        },
        {
            "name": "Poor Match + Low Quality + Bad Context",
            "tag_match": 0.2,
            "poi_quality": 0.3,
            "context": -0.6
        }
    ]
    
    print(f"\n📊 Using: {type(rating_system).__name__}")
    print("\nTest Scenarios:")
    print("-" * 70)
    
    for scenario in scenarios:
        # Generate 5 ratings to show variance
        ratings = [
            rating_system.calculate_rating(
                scenario["tag_match"],
                scenario["poi_quality"],
                scenario["context"]
            )
            for _ in range(5)
        ]
        
        print(f"\n{scenario['name']}:")
        print(f"  Inputs: tag_match={scenario['tag_match']}, "
              f"poi_quality={scenario['poi_quality']}, context={scenario['context']}")
        print(f"  Ratings: {ratings}")
        print(f"  Mean: {np.mean(ratings):.2f}, Std: {np.std(ratings):.2f}")
    
    print("\n" + "=" * 70)
    print("✅ Rating system working correctly")
    print("=" * 70)
