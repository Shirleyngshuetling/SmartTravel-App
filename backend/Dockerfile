FROM node:18
WORKDIR /app

# Install nodemon globally for development
RUN npm install -g nodemon

COPY package*.json ./
RUN npm install

# Copy the rest of the application code
COPY src ./src


EXPOSE 5000
# Define the command to run the application
CMD [ "node", "src/index.js" ]