@echo off
setlocal EnableExtensions

REM ==========================================================
REM SmartTravel ML Pipeline (v3) - MAIN ENTRY POINT (Windows)
REM ==========================================================
REM Full pipeline: data fetching -> synthetic data -> merging -> training -> evaluation
REM
REM Usage:
REM   main_pipeline.bat                   Run all steps
REM   main_pipeline.bat --skip-fetch      Skip data fetching
REM   main_pipeline.bat --skip-training   Skip training
REM ==========================================================

cd /d "%~dp0"

REM Parse arguments
set "SKIP_FETCH=false"
set "SKIP_TRAINING=false"

:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--skip-fetch" (
    set "SKIP_FETCH=true"
    shift
    goto parse_args
)
if /I "%~1"=="--skip-training" (
    set "SKIP_TRAINING=true"
    shift
    goto parse_args
)
echo Unknown option: %~1
exit /b 1

:args_done
echo =========================================================
echo SmartTravel ML Pipeline (v3)
echo =========================================================
echo Skip Fetch: %SKIP_FETCH%
echo Skip Training: %SKIP_TRAINING%
echo.

REM Resolve Python interpreter (Windows-friendly and venv-aware)
set "PYTHON_BIN="
if defined VIRTUAL_ENV (
    if exist "%VIRTUAL_ENV%\Scripts\python.exe" set "PYTHON_BIN=%VIRTUAL_ENV%\Scripts\python.exe"
)
if not defined PYTHON_BIN (
    if exist "..\.venv\Scripts\python.exe" set "PYTHON_BIN=..\.venv\Scripts\python.exe"
)
if not defined PYTHON_BIN (
    where py >nul 2>&1
    if %ERRORLEVEL%==0 set "PYTHON_BIN=py -3"
)
if not defined PYTHON_BIN (
    where python >nul 2>&1
    if %ERRORLEVEL%==0 set "PYTHON_BIN=python"
)
if not defined PYTHON_BIN (
    echo Error: No Python interpreter found. Install Python or create ..\.venv.
    exit /b 1
)

echo Using Python: %PYTHON_BIN%
echo.

REM ----------------------------------------------------------
REM STEP 1: Fetch training data from OSM and Wikidata
REM ----------------------------------------------------------
if /I "%SKIP_FETCH%"=="false" (
    echo [1/13] Fetching POI data from OpenStreetMap...
    call %PYTHON_BIN% data/data_fetch/training/fetch_overpass.py
    if errorlevel 1 goto error

    echo [2/13] Fetching POI data from Wikidata...
    call %PYTHON_BIN% data/data_fetch/training/fetch_wikidata.py
    if errorlevel 1 goto error

    echo [3/13] Merging OpenStreetMap and Wikidata...
    call %PYTHON_BIN% data/data_fetch/training/merge_overpass_wikidata.py
    if errorlevel 1 goto error

    echo [4/13] Adding Google Place IDs...
    call %PYTHON_BIN% data/data_fetch/training/add_google_place_id.py
    if errorlevel 1 goto error
) else (
    echo [1/13] Skipping data fetching (--skip-fetch enabled)
)

REM ----------------------------------------------------------
REM STEP 2: Calibrate synthetic data to real distributions
REM ----------------------------------------------------------
echo [5/13] Calibrating POI statistics...
call %PYTHON_BIN% data/synthetic/calibration/calibrate_poi_statistics.py
if errorlevel 1 goto error

echo [6/13] Loading survey reference data...
call %PYTHON_BIN% data/synthetic/calibration/load_survey.py
if errorlevel 1 goto error

echo [7/13] Processing survey data...
call %PYTHON_BIN% data/synthetic/calibration/survey_processor.py
if errorlevel 1 goto error

REM ----------------------------------------------------------
REM STEP 3: Generate synthetic users and travel plans
REM ----------------------------------------------------------
echo [8/13] Generating synthetic users and travel plans...
call %PYTHON_BIN% -m data.synthetic.generate_users_with_swipes --seed 42
if errorlevel 1 goto error

REM ----------------------------------------------------------
REM STEP 4: Generate user-POI interactions (feedback)
REM ----------------------------------------------------------
echo [9/13] Generating user-POI interactions...
call %PYTHON_BIN% -m data.synthetic.generate_realistic_behavior --seed 42
if errorlevel 1 goto error

REM ----------------------------------------------------------
REM STEP 5: Merge users + feedback + POIs -> DeepFM training data
REM ----------------------------------------------------------
echo [10/13] Merging user, feedback, and POI data...
call %PYTHON_BIN% data/merge_user_place_context.py
if errorlevel 1 goto error

REM ----------------------------------------------------------
REM STEP 6: Train DeepFM model
REM ----------------------------------------------------------
if /I "%SKIP_TRAINING%"=="false" (
    echo [11/13] Training DeepFM model...
    call %PYTHON_BIN% model/deepfm_train.py
    if errorlevel 1 goto error
) else (
    echo [11/13] Skipping training (--skip-training enabled)
)

REM ----------------------------------------------------------
REM STEP 7: Evaluate model
REM ----------------------------------------------------------
if /I "%SKIP_TRAINING%"=="false" (
    echo [12/13] Evaluating trained model...
    call %PYTHON_BIN% model/deepfm_evaluate.py
    if errorlevel 1 goto error
)

REM ----------------------------------------------------------
REM STEP 8: Generate runtime context (weather & events)
REM ----------------------------------------------------------
echo [13/13] Fetching runtime context (weather ^& events)...
echo   Note: This step requires runtime API keys
call %PYTHON_BIN% data/data_fetch/runtime/fetch_weather_forecast.py
if errorlevel 1 goto error
call %PYTHON_BIN% data/data_fetch/runtime/fetch_events.py
if errorlevel 1 goto error

REM ----------------------------------------------------------
REM Pipeline complete
REM ----------------------------------------------------------
echo.
echo =========================================================
echo ^| SmartTravel ML pipeline completed successfully!
echo =========================================================
echo.
echo Output files generated:
echo   - data/processed/users.csv
echo   - data/processed/travel_plans.csv
echo   - data/processed/feedback.csv
echo   - data/processed/user_feedback_place.csv
if /I "%SKIP_TRAINING%"=="false" (
    echo   - model/saved_models/deepfm_smarttravel_multilabel.pth
    echo   - model/saved_models/label_encoders_multilabel.pkl
    echo   - model/saved_models/dense_scaler_multilabel.pkl
)
echo.
exit /b 0

:error
echo.
echo Pipeline failed at the previous step.
exit /b 1
