#!/bin/bash
# ==========================================================
# SmartTravel Training CSV Generation Script
# ==========================================================
# This script generates all training CSVs for Git LFS storage
# Run this manually when you need to regenerate training data
# 
# Usage: bash generate_training_csvs.sh
# ==========================================================

set -e  # Stop on any error
cd "$(dirname "$0")"  # Navigate to ml_service2/

echo "======================================"
echo "CSV Generation Pipeline for Git LFS"
echo "======================================"
echo ""

# ----------------------------------------------------------
# STEP 1: Fetch Overpass data
# ----------------------------------------------------------
echo "[1/10] Fetching OSM data from Overpass API..."
python -m data.data_fetch.training.fetch_overpass || {
    echo "WARNING: fetch_overpass failed or was skipped"
}

# ----------------------------------------------------------
# STEP 2: Fetch Wikidata
# ----------------------------------------------------------
echo ""
echo "[2/10] Fetching Wikidata..."
python -m data.data_fetch.training.fetch_wikidata || {
    echo "WARNING: fetch_wikidata failed or was skipped"
}

# ----------------------------------------------------------
# STEP 3: Merge Overpass & Wikidata
# ----------------------------------------------------------
echo ""
echo "[3/10] Merging Overpass and Wikidata..."
python -m data.data_fetch.merge_overpass_wikidata

# ----------------------------------------------------------
# STEP 4: Add Google Place IDs
# ----------------------------------------------------------
echo ""
echo "[4/10] Adding Google Place IDs..."
python -m data.data_fetch.add_google_place_id

# ----------------------------------------------------------
# STEP 5: Calibrate POI statistics
# ----------------------------------------------------------
echo ""
echo "[5/10] Calibrating POI statistics..."
python -m data.synthetic.calibration.calibrate_poi_statistics

# ----------------------------------------------------------
# STEP 6: Load survey data
# ----------------------------------------------------------
echo ""
echo "[6/10] Loading survey data..."
python -m data.synthetic.calibration.load_survey

# ----------------------------------------------------------
# STEP 7: Process survey data
# ----------------------------------------------------------
echo ""
echo "[7/10] Processing survey data..."
python -m data.synthetic.calibration.survey_processor

# ----------------------------------------------------------
# STEP 8: Generate synthetic users with swipes
# ----------------------------------------------------------
echo ""
echo "[8/10] Generating synthetic users with swipes..."
python -m data.synthetic.generate_users_with_swipes

# ----------------------------------------------------------
# STEP 9: Generate realistic behavior
# ----------------------------------------------------------
echo ""
echo "[9/10] Generating realistic behavior..."
python -m data.synthetic.generate_realistic_behavior

# ----------------------------------------------------------
# STEP 10: Merge user-place context
# ----------------------------------------------------------
echo ""
echo "[10/10] Merging user-place context for training..."
python -m data.merge_user_place_context

# ----------------------------------------------------------
# Done!
# ----------------------------------------------------------
echo ""
echo "======================================"
echo "CSV Generation Complete!"
echo "======================================"
echo ""
echo "Generated CSVs are ready for Git LFS:"
echo "  - data/processed/"
echo "  - data/synthetic/"
echo "  - data/data_fetch/"
echo ""

# ----------------------------------------------------------
# STEP 11: Push to Git LFS
# ----------------------------------------------------------
echo "Do you want to commit and push the generated CSVs to Git LFS? (y/n)"
read -r response

if [[ "$response" =~ ^[Yy]$ ]]; then
    echo ""
    echo "Committing CSVs to Git LFS..."
    
    # Navigate back to project root
    cd ..
    
    # Add all CSV, PTH, and PKL files (Git LFS will track them automatically via .gitattributes)
    git add ml_service2/data/**/*.csv
    git add ml_service2/model/**/*.pth
    git add ml_service2/model/**/*.pkl
    git add .gitattributes
    
    # Show what will be committed
    echo ""
    echo "Files staged for commit:"
    git status --short | grep -E "\.(csv|pth|pkl)$"
    
    # Commit the changes
    echo ""
    echo "Enter commit message (or press Enter for default):"
    read -r commit_msg
    
    if [ -z "$commit_msg" ]; then
        commit_msg="chore: update training data CSVs"
    fi
    
    git commit -m "$commit_msg"
    
    # Push to remote (Git LFS will handle large files)
    echo ""
    echo "Pushing to remote repository..."
    git push
    
    echo ""
    echo "======================================"
    echo "Successfully pushed CSVs to Git LFS!"
    echo "======================================"
else
    echo ""
    echo "Skipping Git LFS push."
    echo ""
    echo "To manually commit later, run:"
    echo "  git add ml_service2/data/**/*.csv"
    echo "  git add ml_service2/model/**/*.pth"
    echo "  git add ml_service2/model/**/*.pkl"
    echo "  git commit -m 'chore: update training data'"
    echo "  git push"
fi
echo ""
