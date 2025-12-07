#!/bin/bash

# Colors for output
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

echo -e "${YELLOW}Starting test environment...${NC}"

# Clean up any existing test containers
docker-compose -f docker-compose.test.yml down -v 2>/dev/null

# Build and start services in background
echo -e "${YELLOW}Building and starting services...${NC}"
docker-compose -f docker-compose.test.yml up --build -d

# Get the container ID
CONTAINER_ID=$(docker-compose -f docker-compose.test.yml ps -q backend-test)

# Follow only the backend-test container logs
echo -e "${YELLOW}Running tests...${NC}\n"
docker logs -f "$CONTAINER_ID" 2>&1

# Wait for backend-test to finish and capture exit code
docker wait "$CONTAINER_ID" > /dev/null 2>&1
TEST_EXIT_CODE=$(docker inspect "$CONTAINER_ID" --format='{{.State.ExitCode}}')

# Clean up
echo -e "\n${YELLOW}Cleaning up test environment...${NC}"
docker-compose -f docker-compose.test.yml down -v

# Report results
echo ""
if [ $TEST_EXIT_CODE -eq 0 ]; then
    echo -e "${GREEN}✓ Tests passed successfully!${NC}"
else
    echo -e "${RED}✗ Tests failed with exit code $TEST_EXIT_CODE${NC}"
fi

exit $TEST_EXIT_CODE
