FROM node:22-alpine

WORKDIR /app

# Instalar iproute2 para que Expo pueda detectar la IP local si es necesario
RUN apk add --no-cache iproute2

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 8081 19000 19001 19002

CMD ["npx", "expo", "start"]
