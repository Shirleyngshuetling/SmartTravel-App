#!/bin/bash
set -e

# Start Ollama in the background
/bin/ollama serve &

# Wait for Ollama to be ready
echo "Waiting for Ollama service to start..."
sleep 5

echo "Ollama service is ready!"

# Check if model already exists
if curl -s http://localhost:11434/api/tags | grep -q "llama3.2:1b"; then
  echo "Model llama3.2 already exists, skipping pull"
else
  echo "Pulling llama3.2 model (this may take a few minutes)..."
  if ollama pull llama3.2:1b; then
    echo "[SUCCESS] Model llama3.2 pulled successfully"
  else
    echo "[ERROR] Failed to pull llama3.2 model"
    exit 1
  fi
fi

# Keep the container running
wait
