FROM node:20-slim

WORKDIR /app

# Installer git + ca-certificates (pour les appels HTTPS)
RUN apt-get update && apt-get install -y --no-install-recommends \
  git \
  ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Forcer git à utiliser HTTPS (éviter les échecs d'authentification SSH)
RUN git config --global url."https://github.com/".insteadOf "ssh://git@github.com/"

COPY package*.json ./
RUN npm install --omit=dev

COPY bot.js ./

ENV NODE_ENV=production
ENV DATA_DIR=/app/data
RUN mkdir -p /app/data

VOLUME ["/app/data"]
EXPOSE 3000

CMD ["node", "bot.js"]
