#!/bin/bash

set -euo pipefail

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

COMPOSE_FILE="docker-compose.test.yml"

cleanup() {
    echo -e "\n${YELLOW}Cleaning up test environment...${NC}"
    docker compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
}

trap cleanup EXIT

echo -e "${YELLOW}Starting test environment...${NC}"
docker compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true

echo -e "${YELLOW}Running integration tests (backend-test + deps)...${NC}\n"
set +e
docker compose -f "$COMPOSE_FILE" up --build --abort-on-container-exit --exit-code-from backend-test backend-test
TEST_EXIT_CODE=$?
set -e

echo ""
if [ $TEST_EXIT_CODE -eq 0 ]; then
    echo -e "${GREEN}✓ Tests passed successfully!${NC}"
else
    echo -e "${RED}✗ Tests failed with exit code $TEST_EXIT_CODE${NC}"
fi

exit $TEST_EXIT_CODE
