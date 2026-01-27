#!/bin/bash
# Script to run tests locally in CI mode
# This matches what GitLab CI will run

set -e

echo " Running backend unit tests in CI mode..."
echo ""

cd "$(dirname "$0")"

# Run tests with CI flags
npm test -- --ci --coverage --maxWorkers=2

echo ""
echo "Tests completed!"
echo ""
echo "Coverage report available at: ./coverage/lcov-report/index.html"
echo "JUnit report available at: ./junit.xml"
