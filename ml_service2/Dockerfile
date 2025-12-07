# Base image
FROM python:3.11-slim

# Install system dependencies for building Python packages
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    cmake \
    && rm -rf /var/lib/apt/lists/*
    
# Set working directory in container
WORKDIR /app/ml_service2

# Copy dependency file first for better layer caching
COPY requirements.txt .

# Install dependencies in a separate layer
RUN pip install --no-cache-dir --timeout 600 -r requirements.txt

# Copy application code, data, and models
COPY app/ ./app/
COPY data/ ./data/
COPY Data_czx/ ./Data_czx/
COPY models/ ./models/
COPY run_pipeline.sh ./

EXPOSE 8000

# Command to run the app
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]
