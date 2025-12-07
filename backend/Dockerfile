# Use slim variant to reduce image size
FROM node:18-slim

WORKDIR /app

# Copy only dependency files first for better caching
COPY package*.json ./

# Install dependencies in a separate layer
RUN npm ci --only=production

# Copy source code last (changes most frequently)
COPY src ./src

EXPOSE 5000

# Define the command to run the application
CMD [ "node", "src/index.js" ]