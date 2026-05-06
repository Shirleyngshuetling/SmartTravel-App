#!/bin/bash
# Test Runner Script for ML Service
# ==================================
# Run pytest tests with various configurations

set -e

# Colors for output
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

echo -e "${GREEN}=== SmartTravel ML Service Test Runner ===${NC}\n"

# Default values
TEST_TYPE="all"
COVERAGE=false
VERBOSE=false
PARALLEL=false

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        --unit)
            TEST_TYPE="unit"
            shift
            ;;
        --integration)
            TEST_TYPE="integration"
            shift
            ;;
        --api)
            TEST_TYPE="api"
            shift
            ;;
        --coverage)
            COVERAGE=true
            shift
            ;;
        --verbose|-v)
            VERBOSE=true
            shift
            ;;
        --parallel|-p)
            PARALLEL=true
            shift
            ;;
        --help|-h)
            echo "Usage: ./run_tests.sh [OPTIONS]"
            echo ""
            echo "Options:"
            echo "  --unit          Run only unit tests"
            echo "  --integration   Run only integration tests"
            echo "  --api           Run only API tests"
            echo "  --coverage      Generate coverage report"
            echo "  --verbose, -v   Verbose output"
            echo "  --parallel, -p  Run tests in parallel"
            echo "  --help, -h      Show this help message"
            echo ""
            echo "Examples:"
            echo "  ./run_tests.sh --unit --coverage"
            echo "  ./run_tests.sh --integration -v"
            echo "  ./run_tests.sh --parallel"
            exit 0
            ;;
        *)
            echo -e "${RED}Unknown option: $1${NC}"
            echo "Use --help for usage information"
            exit 1
            ;;
    esac
done

# Build pytest command
PYTEST_CMD="pytest tests/"

# Add test type filter
if [ "$TEST_TYPE" = "unit" ]; then
    PYTEST_CMD="$PYTEST_CMD -m unit"
    echo -e "${YELLOW}Running unit tests only${NC}"
elif [ "$TEST_TYPE" = "integration" ]; then
    PYTEST_CMD="$PYTEST_CMD -m integration"
    echo -e "${YELLOW}Running integration tests only${NC}"
elif [ "$TEST_TYPE" = "api" ]; then
    PYTEST_CMD="$PYTEST_CMD -m api"
    echo -e "${YELLOW}Running API tests only${NC}"
else
    echo -e "${YELLOW}Running all tests${NC}"
fi

# Add coverage
if [ "$COVERAGE" = true ]; then
    PYTEST_CMD="$PYTEST_CMD --cov=app --cov=model --cov=data --cov-report=html --cov-report=term"
    echo -e "${YELLOW}Coverage enabled${NC}"
fi

# Add verbosity
if [ "$VERBOSE" = true ]; then
    PYTEST_CMD="$PYTEST_CMD -vv"
else
    PYTEST_CMD="$PYTEST_CMD -v"
fi

# Add parallel execution
if [ "$PARALLEL" = true ]; then
    PYTEST_CMD="$PYTEST_CMD -n auto"
    echo -e "${YELLOW}Parallel execution enabled${NC}"
fi

# Add common options
PYTEST_CMD="$PYTEST_CMD --tb=short --color=yes"

echo -e "\n${GREEN}Executing:${NC} $PYTEST_CMD\n"

# Run tests
eval $PYTEST_CMD
EXIT_CODE=$?

# Report results
echo ""
if [ $EXIT_CODE -eq 0 ]; then
    echo -e "${GREEN}✓ All tests passed!${NC}"
    if [ "$COVERAGE" = true ]; then
        echo -e "${GREEN}Coverage report generated in htmlcov/index.html${NC}"
    fi
else
    echo -e "${RED}✗ Some tests failed${NC}"
    exit $EXIT_CODE
fi

exit 0
