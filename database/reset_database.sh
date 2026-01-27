#!/bin/bash

# Script to reset and populate the PostgreSQL database in Docker
# This script works with the docker-compose.yml setup

echo "🚀 SmartTravel Database Reset & Population Script"
echo "=================================================="
echo ""

# Check if Docker is running
if ! docker info > /dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

# Check if postgres container is running
POSTGRES_CONTAINER=$(docker ps --filter "name=postgres" --format "{{.Names}}" | head -n 1)

if [ -z "$POSTGRES_CONTAINER" ]; then
    echo "❌ PostgreSQL container is not running."
    echo "   Please start it with: docker-compose up -d postgres"
    exit 1
fi

echo "✅ Found PostgreSQL container: $POSTGRES_CONTAINER"
echo ""

# Check if we're in the database directory
if [ ! -f "package.json" ]; then
    echo "⚠️  package.json not found. Installing dependencies..."
    cd "$(dirname "$0")"
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo "📦 Installing Node.js dependencies..."
    npm install
    echo ""
fi

# Set environment variables for Docker connection
export PG_HOST=localhost
export PG_PORT=5432
export PG_DATABASE=smarttravel
export PG_USER=admin
export PG_PASSWORD=admin

echo "🔄 Starting database reset and population..."
echo ""

# Run the Node.js script
node reset_and_populate.js

# Check exit code
if [ $? -eq 0 ]; then
    echo ""
    echo "✅ Database reset and population completed successfully!"
    echo ""
    echo "📊 You can verify the data with:"
    echo "   docker exec -it $POSTGRES_CONTAINER psql -U admin -d smarttravel -c 'SELECT COUNT(*) FROM users;'"
else
    echo ""
    echo "❌ Database reset and population failed!"
    exit 1
fi
