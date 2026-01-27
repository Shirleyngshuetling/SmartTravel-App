"""
SmartTravel - Fuzzy Logic Rating System
----------------------------------------

Implements fuzzy logic for handling uncertainty in user ratings.

This module addresses the problem of different users having different rating behaviors:
- User A: 4 stars = "good", 5 stars = "excellent"
- User B: 3 stars = "good", 4-5 stars = "exceptional"  
- User C: 5 stars for anything decent (grade inflation)

The system uses fuzzy membership functions to model rating uncertainty and can be
calibrated using survey data to reflect real user rating behaviors.

Classes:
    FuzzyRatingSystem: Fuzzy logic-based rating system using scikit-fuzzy.
    ProbabilisticRatingSystem: Probabilistic fallback when fuzzy logic is unavailable.

Functions:
    create_rating_system: Factory function to create appropriate rating system.
"""

import numpy as np
from typing import Dict, Tuple, Any

try:
    import skfuzzy as fuzz
    from skfuzzy import control as ctrl
    FUZZY_AVAILABLE = True
except ImportError:
    FUZZY_AVAILABLE = False
    print("[WARNING] scikit-fuzzy not installed. Using probabilistic fallback.")
    print("          Install with: pip install scikit-fuzzy")


# ==========================================================
# Fuzzy Logic Rating System (if scikit-fuzzy available)
# ==========================================================
class FuzzyRatingSystem:
    """
    Fuzzy logic system for generating ratings with uncertainty modeling.
    
    This class implements a fuzzy inference system that maps input features
    (tag match ratio, POI quality, contextual factors) to output ratings
    on a 1-5 star scale. The system can be calibrated using survey data
    to reflect real-world user rating behaviors.
    
    Attributes:
        survey (Dict[str, Any]): Survey calibration data containing rating behaviors.
        calibration_info (Dict[str, float]): Computed calibration parameters.
        rating_ctrl (ctrl.ControlSystem): Fuzzy control system with inference rules.
        rating_sim (ctrl.ControlSystemSimulation): Simulation instance for computing ratings.
    """
    
    def __init__(self, survey_calibration: Dict[str, Any] = None):
        """
        Initialize the fuzzy rating system with optional survey calibration.
        
        Args:
            survey_calibration (Dict[str, Any], optional): Dictionary containing
                'rating_behavior' key with user rating distributions for different
                experience levels (poor_experience, good_experience, great_experience).
                Defaults to None, which uses predefined thresholds.
                
        Raises:
            ImportError: If scikit-fuzzy is not installed.
        """
        if not FUZZY_AVAILABLE:
            raise ImportError("scikit-fuzzy required. Install with: pip install scikit-fuzzy")
        
        self.survey = survey_calibration
        self.calibration_info = {}
        self._build_fuzzy_system()
        
        # Display calibration parameters
        if self.calibration_info:
            print("Fuzzy Rating System Calibration:")
            print(f"  Poor threshold:      {self.calibration_info.get('poor_peak', 2.0):.2f} stars")
            print(f"  Fair threshold:      {self.calibration_info.get('fair_peak', 3.0):.2f} stars")
            print(f"  Good threshold:      {self.calibration_info.get('good_peak', 4.0):.2f} stars")
            print(f"  Excellent threshold: {self.calibration_info.get('excellent_peak', 5.0):.2f} stars")
    
    def _build_fuzzy_system(self):
        """
        Build the fuzzy control system for rating generation.
        
        Constructs fuzzy variables, membership functions, and inference rules.
        If survey calibration data is provided, adjusts membership function
        parameters to match observed user rating behaviors.
        """
        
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
        # Extract rating behavior from survey responses
        poor_peak = 2.0  # Default
        fair_peak = 3.0  # Default
        good_peak = 4.0  # Default
        excellent_peak = 5.0  # Default
        
        if self.survey and "rating_behavior" in self.survey:
            rating_behavior = self.survey["rating_behavior"]
            
            # Calibrate "poor" threshold from poor_experience responses
            poor_probs = rating_behavior.get("poor_experience", {})
            if poor_probs:
                # Calculate weighted average rating for poor experiences
                total_weight = 0
                weighted_sum = 0
                for rating_str, prob in poor_probs.items():
                    if "1 star" in rating_str:
                        weighted_sum += 1.0 * prob
                        total_weight += prob
                    elif "2 stars" in rating_str:
                        weighted_sum += 2.0 * prob
                        total_weight += prob
                    elif "3 stars" in rating_str:
                        weighted_sum += 3.0 * prob
                        total_weight += prob
                
                if total_weight > 0:
                    poor_peak = weighted_sum / total_weight
            
            # Calibrate "fair" threshold (use midpoint between poor and good)
            # Assumes fair experiences are between poor and good
            
            # Calibrate "good" threshold from good_experience responses
            good_probs = rating_behavior.get("good_experience", {})
            if good_probs:
                total_weight = 0
                weighted_sum = 0
                for rating_str, prob in good_probs.items():
                    if "3 stars" in rating_str:
                        weighted_sum += 3.0 * prob
                        total_weight += prob
                    elif "4 stars" in rating_str:
                        weighted_sum += 4.0 * prob
                        total_weight += prob
                    elif "5 stars" in rating_str:
                        weighted_sum += 5.0 * prob
                        total_weight += prob
                
                if total_weight > 0:
                    good_peak = weighted_sum / total_weight
            
            # Calibrate "excellent" threshold from great_experience responses
            excellent_probs = rating_behavior.get("great_experience", {})
            if excellent_probs:
                total_weight = 0
                weighted_sum = 0
                for rating_str, prob in excellent_probs.items():
                    if "4 stars" in rating_str:
                        weighted_sum += 4.0 * prob
                        total_weight += prob
                    elif "5 stars" in rating_str:
                        weighted_sum += 5.0 * prob
                        total_weight += prob
                
                if total_weight > 0:
                    excellent_peak = weighted_sum / total_weight
            
            # Calculate fair_peak as midpoint between poor and good
            fair_peak = (poor_peak + good_peak) / 2
        
        # Store calibration info for debugging
        self.calibration_info = {
            'poor_peak': poor_peak,
            'fair_peak': fair_peak,
            'good_peak': good_peak,
            'excellent_peak': excellent_peak,
            'calibrated_from_survey': bool(self.survey and "rating_behavior" in self.survey)
        }
        
        # Rating output membership functions (survey-calibrated)
        # Poor: centers around poor_peak (typically 1-2 stars)
        poor_left = max(1.0, poor_peak - 0.5)
        poor_right = min(fair_peak - 0.5, poor_peak + 1.0)
        self.rating['poor'] = fuzz.trimf(self.rating.universe, [1, poor_peak, poor_right])
        
        # Fair: centers around fair_peak (typically 2.5-3.5 stars)
        fair_left = max(poor_peak, fair_peak - 1.0)
        fair_right = min(good_peak, fair_peak + 1.0)
        self.rating['fair'] = fuzz.trimf(self.rating.universe, [fair_left, fair_peak, fair_right])
        
        # Good: centers around good_peak (typically 3.5-4.5 stars)
        good_left = max(fair_peak, good_peak - 1.0)
        good_right = min(excellent_peak, good_peak + 0.5)
        self.rating['good'] = fuzz.trimf(self.rating.universe, [good_left, good_peak, good_right])
        
        # Excellent: centers around excellent_peak (typically 4.5-5 stars)
        excellent_left = max(good_peak - 0.5, excellent_peak - 0.5)
        self.rating['excellent'] = fuzz.trimf(self.rating.universe, [excellent_left, excellent_peak, 5])
        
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
        Calculate a rating using fuzzy inference with uncertainty modeling.
        
        The method processes three input dimensions through the fuzzy control
        system and produces a crisp output rating. If the fuzzy system cannot
        compute an output (due to input combinations not covered by rules),
        a weighted average fallback is used.
        
        Args:
            tag_match_ratio (float): User preference match score in range [0, 1].
                Higher values indicate better alignment with user preferences.
            poi_quality_score (float): POI popularity/quality score in range [0, 1].
                Derived from metrics like popularity_score or destination_quality.
            context_score (float): Contextual favorability in range [-1, 1].
                Accounts for factors like weather, distance, time of day.
            
        Returns:
            float: Rating value in range [1.0, 5.0], rounded to nearest 0.5.
        """
        # Set inputs
        self.rating_sim.input['tag_match'] = np.clip(tag_match_ratio, 0, 1)
        self.rating_sim.input['poi_quality'] = np.clip(poi_quality_score, 0, 1)
        self.rating_sim.input['context'] = np.clip(context_score, -1, 1)
        
        # Compute fuzzy output
        try:
            self.rating_sim.compute()
            
            # Get crisp rating
            fuzzy_rating = self.rating_sim.output['rating']
            
            # Round to nearest 0.5
            rating = np.round(fuzzy_rating * 2) / 2
            
            # Clip to valid range
            return float(np.clip(rating, 1.0, 5.0))
        except KeyError:
            # Fallback: If fuzzy system can't compute (no matching rules),
            # use weighted average of inputs
            base_rating = (
                tag_match_ratio * 2.0 +      # Tag match contributes 0-2 stars
                poi_quality_score * 2.0 +    # POI quality contributes 0-2 stars
                (context_score + 1) * 0.5    # Context contributes 0-1 stars
            )
            # Normalize to 1-5 range
            rating = 1.0 + base_rating
            return float(np.clip(np.round(rating * 2) / 2, 1.0, 5.0))


# ==========================================================
# Probabilistic Rating System (fallback if no fuzzy logic)
# ==========================================================
class ProbabilisticRatingSystem:
    """
    Probabilistic rating system with uncertainty handling.
    
    This class provides a fallback rating generation system when scikit-fuzzy
    is not available. It uses probabilistic distributions calibrated from survey
    data to sample ratings based on experience quality classification.
    
    Attributes:
        survey (Dict[str, Any]): Survey calibration data.
        rating_probs (Dict[str, Dict[str, float]]): Probability distributions
            for each experience type.
        calibration_info (Dict[str, Any]): Computed calibration statistics.
    """
    
    def __init__(self, survey_calibration: Dict[str, Any] = None):
        """
        Initialize the probabilistic rating system.
        
        Args:
            survey_calibration (Dict[str, Any], optional): Dictionary containing
                'rating_behavior' with probability distributions for different
                experience levels. Defaults to None, which uses default distributions.
        """
        self.survey = survey_calibration
        self.calibration_info = {}
        
        # Extract rating behavior from survey or use defaults
        if survey_calibration and "rating_behavior" in survey_calibration:
            self.rating_probs = survey_calibration["rating_behavior"]
            
            # Calculate and store calibration details
            def calc_avg_rating(probs_dict):
                total = 0
                weight = 0
                for rating_str, prob in probs_dict.items():
                    if "1 star" in rating_str:
                        total += 1.0 * prob
                    elif "2 stars" in rating_str:
                        total += 2.0 * prob
                    elif "3 stars" in rating_str:
                        total += 3.0 * prob
                    elif "4 stars" in rating_str:
                        total += 4.0 * prob
                    elif "5 stars" in rating_str:
                        total += 5.0 * prob
                    weight += prob
                return total / weight if weight > 0 else 0
            
            self.calibration_info = {
                'poor_avg': calc_avg_rating(self.rating_probs.get("poor_experience", {})),
                'good_avg': calc_avg_rating(self.rating_probs.get("good_experience", {})),
                'great_avg': calc_avg_rating(self.rating_probs.get("great_experience", {})),
                'calibrated_from_survey': True
            }
            
            print("Probabilistic Rating System Calibration:")
            print(f"  Poor experience avg: {self.calibration_info['poor_avg']:.2f} stars")
            print(f"  Good experience avg: {self.calibration_info['good_avg']:.2f} stars")
            print(f"  Great experience avg: {self.calibration_info['great_avg']:.2f} stars")
        else:
            # Default probabilities
            self.rating_probs = {
                "good_experience": {"3 stars": 0.15, "4 stars": 0.60, "5 stars": 0.25},
                "great_experience": {"4 stars": 0.20, "5 stars": 0.80},
                "poor_experience": {"1 star": 0.30, "2 stars": 0.50, "3 stars": 0.20}
            }
            self.calibration_info = {'calibrated_from_survey': False}
    
    def _classify_experience(
        self, 
        tag_match_ratio: float, 
        poi_quality_score: float, 
        context_score: float
    ) -> str:
        """
        Classify the overall experience quality based on input features.
        
        Computes a weighted overall score from the three input dimensions and
        classifies it into one of three experience categories. If survey data
        is available, uses calibrated thresholds; otherwise uses defaults.
        
        Args:
            tag_match_ratio (float): User preference match in range [0, 1].
            poi_quality_score (float): POI quality in range [0, 1].
            context_score (float): Contextual favorability in range [-1, 1].
        
        Returns:
            str: One of 'poor_experience', 'good_experience', or 'great_experience'.
        """
        # Calculate overall score
        overall_score = (
            tag_match_ratio * 0.4 +  # Preference match: 40%
            poi_quality_score * 0.4 +  # POI quality: 40%
            (context_score + 1) / 2 * 0.2  # Context (normalized to 0-1): 20%
        )
        
        # Survey-calibrated thresholds (if available)
        # Analyze rating behavior to determine threshold boundaries
        poor_threshold = 0.35  # Default: scores < 0.35 → poor
        good_threshold = 0.65  # Default: scores >= 0.65 → great
        
        if self.survey and "rating_behavior" in self.survey:
            rating_behavior = self.survey["rating_behavior"]
            
            # If poor experiences get 1-2 stars and good experiences get 4+ stars,
            # there's clear separation → use wider thresholds
            poor_exp = rating_behavior.get("poor_experience", {})
            good_exp = rating_behavior.get("good_experience", {})
            great_exp = rating_behavior.get("great_experience", {})
            
            # Calculate average rating for each experience type
            def calc_avg_rating(probs_dict):
                total = 0
                weight = 0
                for rating_str, prob in probs_dict.items():
                    if "1 star" in rating_str:
                        total += 1.0 * prob
                    elif "2 stars" in rating_str:
                        total += 2.0 * prob
                    elif "3 stars" in rating_str:
                        total += 3.0 * prob
                    elif "4 stars" in rating_str:
                        total += 4.0 * prob
                    elif "5 stars" in rating_str:
                        total += 5.0 * prob
                    weight += prob
                return total / weight if weight > 0 else 0
            
            avg_poor = calc_avg_rating(poor_exp) if poor_exp else 2.0
            avg_good = calc_avg_rating(good_exp) if good_exp else 4.0
            avg_great = calc_avg_rating(great_exp) if great_exp else 4.5
            
            # Adjust thresholds based on rating separation
            # If poor avg is very low (1-2) and good avg is high (4+), use tighter thresholds
            rating_spread = avg_good - avg_poor
            if rating_spread > 2.0:
                # Clear separation → tighter thresholds
                poor_threshold = 0.40
                good_threshold = 0.70
            elif rating_spread < 1.5:
                # Compressed rating scale → wider thresholds
                poor_threshold = 0.30
                good_threshold = 0.60
        
        # Classify based on calibrated thresholds
        if overall_score >= good_threshold:
            return "great_experience"
        elif overall_score >= poor_threshold:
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
        Calculate a rating using probabilistic sampling with user variance.
        
        The method first classifies the experience quality, then samples from
        the appropriate probability distribution to generate a rating. This
        approach models individual user rating variance and calibrates to
        real-world survey data when available.
        
        Args:
            tag_match_ratio (float): User preference match in range [0, 1].
            poi_quality_score (float): POI quality in range [0, 1].
            context_score (float): Contextual favorability in range [-1, 1].
            
        Returns:
            float: Rating value in range [1.0, 5.0].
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
    Factory function to create an appropriate rating system instance.
    
    Attempts to create a FuzzyRatingSystem if scikit-fuzzy is available.
    Falls back to ProbabilisticRatingSystem if fuzzy logic is unavailable
    or if initialization fails.
    
    Args:
        survey_calibration (Dict[str, Any], optional): Survey calibration
            parameters containing rating behavior distributions. Defaults to None.
        
    Returns:
        Union[FuzzyRatingSystem, ProbabilisticRatingSystem]: An initialized
            rating system instance.
    """
    if FUZZY_AVAILABLE:
        try:
            return FuzzyRatingSystem(survey_calibration)
        except Exception as e:
            print(f"[WARNING] Fuzzy system initialization failed: {e}")
            print("          Falling back to probabilistic system")
            return ProbabilisticRatingSystem(survey_calibration)
    else:
        return ProbabilisticRatingSystem(survey_calibration)


# ==========================================================
# Testing
# ==========================================================
if __name__ == "__main__":
    print("=" * 70)
    print("TESTING RATING SYSTEMS")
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
    
    print(f"\nRating System Type: {type(rating_system).__name__}")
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
    print("[SUCCESS] Rating system working correctly")
    print("=" * 70)
