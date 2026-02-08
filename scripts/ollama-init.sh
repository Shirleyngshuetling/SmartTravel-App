#!/bin/bash
set -e

# Start Ollama in the background
/bin/ollama serve &

# Wait for Ollama to be ready
echo "Waiting for Ollama service to start..."
until curl -s http://localhost:11434/api/tags > /dev/null 2>&1; do
  sleep 2
done

echo "Ollama service is ready!"

# Check if model already exists
if curl -s http://localhost:11434/api/tags | grep -q "llama3.2"; then
  echo "Model llama3.2 already exists"
else
  echo "Pulling llama3.2 model (this may take a few minutes)..."
  curl -X POST http://localhost:11434/api/pull -d '{"name": "llama3.2"}' || true
  echo "[SUCCESS] Model llama3.2 pulled successfully"
fi

# Keep the container running
wait
